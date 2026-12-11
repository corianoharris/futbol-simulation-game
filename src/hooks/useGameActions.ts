import { useCallback } from 'react';
import { GameState, GameAction, GameDispatchAction, AltercationCard } from '../types/game';

/** Chance that a foul boils over into an altercation (about one a match). */
const ALTERCATION_CHANCE = 0.35;
/** Chance a goal goes to a VAR review, and that a reviewed goal is ruled out. */
const VAR_CHANCE = 0.3;
const VAR_OVERTURN = 0.35;
const newId = () => Math.random().toString(36).substr(2, 9);
import { DISSENT_REASONS, OUT_OF_BOX_REASONS, RED_REASONS, YELLOW_REASONS, rosterFor } from '../utils/gameUtils';
import { buildLineup } from '../utils/lineup';
import { buildMoods, moodKey, subReaction, pickOutburst, tacticalChange, weightedPick } from '../utils/emotions';
import { Position, formationOf, isForward, positionOf, roleOf } from '../utils/formations';
import { GOOD_FIT, pickSub, takerFor } from '../utils/squads';
import { cornerSide, planSetPiece } from '../utils/setPieces';
import { OWN_GOAL_CHANCE, planOwnGoal, planShot } from '../utils/shooting';
import { SOLO_RUN_WEIGHT, inTheBox, isStar, planSoloRun } from '../utils/soloRuns';
import { freeKickHasWall } from '../components/Pitch';

/** Keeper rushing out of the box: chance they're booked for it (and that it's a red), or beaten to the ball. */
const RUSH_BOOKED = 0.14, RUSH_RED = 0.25, RUSH_BEATEN = 0.13;
/** From this minute, a losing side may send its keeper up for a corner. */
const KEEPER_UP_FROM = 85, KEEPER_UP_CHANCE = 0.6;

export const useGameActions = (
    state: GameState,
    dispatch: React.Dispatch<GameDispatchAction>
) => {
    const generateGameAction = useCallback(() => {
        if (state.players.length === 0) return;

        // Corners aren't rolled on their own: they only come from shots deflected or tipped behind
        const actionTypes = [
            'goal', 'yellow_card', 'red_card', 'penalty', 'foul',
            'substitution', 'injury', 'offside', 'save', 'possession_change',
            'shot_on_target', 'shot_off_target', 'throw_in', 'bench_card', 'coach_clash', 'outburst', 'sweep', 'solo_run'
        ] as const;

        const team = Math.random() > state.possessionHome / 100 ? 'away' : 'home';
        const lineup = buildLineup(state.players, state.actions, team);

        // Now and then a coach changes the shape: chasing the game, or protecting a lead
        const change = tacticalChange(state.players, state.actions, state.gameTime, team);
        if (change) {
            dispatch({ type: 'ADD_ACTION', payload: change });
            dispatch({ type: 'SET_RECENT_ACTION', payload: change });
            setTimeout(() => dispatch({ type: 'SET_RECENT_ACTION', payload: null }), 3000);
            return;
        }

        // How the side on the ball is feeling shapes what happens next: frustrated sides foul and get
        // booked, tired sides pick up knocks, confident sides score, cocky players snatch at shots
        const moods = buildMoods(state.players, state.actions, state.gameTime);
        const feel = (name: string) => moods.players[moodKey(team, name)];
        const xi = lineup.onPitch.map(feel).filter(Boolean);
        const avg = (f: (m: (typeof xi)[number]['mood']) => number) => xi.length ? xi.reduce((t, p) => t + f(p.mood), 0) / xi.length : 50;
        const frus = avg(m => m.frustration) / 100, energy = avg(m => m.energy) / 100, conf = avg(m => m.confidence) / 100;
        const count = (e: string) => xi.filter(p => p.emotion === e).length;
        // Star players on the pitch, who can take on the defence on their own (see the Solo runs setting)
        const stars = lineup.onPitch.filter(p => p !== lineup.goalkeeper && isStar(p));

        const weights = [
            5 * (0.75 + conf * 0.5) * (0.85 + energy * 0.3), // goal
            8 * (0.7 + frus * 1.2),                          // yellow
            2 * (0.7 + frus * 1.5),                          // red
            3, 15 * (0.8 + frus),                            // penalty, foul
            8 * (1 + count('tired') * 0.15),                 // substitution: tired legs get taken off
            5 * (0.7 + (1 - energy) * 1.2),                  // injury
            10, 12, 20, 12,
            10 * (1 + count('cocky') * 0.1),                 // shot off target
            14, 2, 1, 22, 7,                                 // throw-in, bench card, coach clash, outburst, keeper rushing out
            stars.length ? SOLO_RUN_WEIGHT[state.soloRuns] * (0.8 + conf * 0.4) : 0, // solo run
        ];
        let random = Math.random() * weights.reduce((a, b) => a + b, 0);
        let typeIndex = 0;

        for (let i = 0; i < weights.length; i++) {
            random -= weights[i];
            if (random <= 0) {
                typeIndex = i;
                break;
            }
        }

        const rolled = actionTypes[typeIndex];
        // A keeper rushing out of the box is a regular player out there: most get to the ball, but a
        // handball or a foul is a card like anyone else's
        const rush = rolled !== 'sweep' ? null : Math.random() < RUSH_BOOKED ? (Math.random() < RUSH_RED ? 'red' : 'yellow') : 'sweep';
        const type = rush === 'red' ? 'red_card' : rush === 'yellow' ? 'yellow_card' : rolled;
        const squad = rosterFor(state.players, team);
        const goalkeeper = lineup.goalkeeper || squad[0];
        const subsUsed = team === 'home' ? state.homeSubsUsed : state.awaySubsUsed;
        // Five substitutions per team per match (injury replacements count too)
        const canSub = subsUsed < 5 && lineup.bench.length > 0;
        const pickFrom = (list: string[]) => list[Math.floor(Math.random() * list.length)];

        // Only players on the pitch take part
        const outfield = lineup.onPitch.filter(p => p !== goalkeeper);
        const pool = outfield.length > 0 ? outfield : (lineup.onPitch.length > 0 ? lineup.onPitch : squad);

        // Who's involved depends on how they feel
        const moodWeight = (name: string): number => {
            const f = feel(name);
            if (!f) return 1;
            const m = f.mood;
            switch (type) {
                case 'foul': case 'yellow_card': case 'red_card':
                    return 1 + m.frustration / 25 + (f.emotion === 'aggressive' || f.emotion === 'bully' ? 3 : 0);
                case 'goal': case 'shot_on_target': case 'solo_run': return 1 + m.confidence / 40;
                case 'shot_off_target': return 1 + (f.emotion === 'cocky' ? 3 : 0) + (100 - m.energy) / 50;
                case 'injury': return 1 + (100 - m.energy) / 25;
                // Coach takes off the tired, the sulking and anyone on a booking
                case 'substitution':
                    return 1 + (100 - m.energy) / 15 + (f.emotion === 'sad' || f.emotion === 'jealous' ? 2 : 0)
                        + ((lineup.yellows[name] ?? 0) > 0 ? 2 : 0);
                default: return 1;
            }
        };

        // Someone acts on how they feel (or the coach does); nothing if nobody's feeling much
        if (type === 'outburst') {
            const ev = pickOutburst(state.players, state.actions, state.gameTime, team);
            if (!ev) return;
            dispatch({ type: 'ADD_ACTION', payload: ev });
            dispatch({ type: 'SET_RECENT_ACTION', payload: ev });
            setTimeout(() => dispatch({ type: 'SET_RECENT_ACTION', payload: null }), 3000);
            // A coach who keeps on at the fourth official can end up booked for it
            const coach = moods.coaches[team];
            if (ev.outburst === 'protest' && Math.random() < coach.personality.temper * 0.3) {
                const card: GameAction = {
                    id: newId(), type: 'bench_card', team, player: 'coach', minute: state.gameTime,
                    benchCard: 'yellow', reason: 'protesting a decision',
                };
                dispatch({ type: 'ADD_ACTION', payload: card });
                dispatch({ type: 'SET_RECENT_ACTION', payload: card });
                dispatch({ type: 'HOLD_PLAY' });
            }
            return;
        }

        // A substitution needs a free sub and someone on the bench
        // (and only one change at a time per team waits at halfway)
        if (type === 'substitution' && (!canSub || state.subsWaiting.some(w => w.team === team))) return;

        // The two coaches square up on the touchline; it can end in a card for either, both, or neither
        if (type === 'coach_clash') {
            const sentOff = (side: 'home' | 'away') => state.actions.some(a =>
                (a.type === 'bench_card' && a.team === side && a.player === 'coach' && a.benchCard === 'red')
                || (a.type === 'coach_clash' && (a.cards ?? []).some(c => c.team === side && c.card === 'red')));
            if (sentOff('home') || sentOff('away')) return;
            const one: 'home' | 'away' = Math.random() < 0.5 ? 'home' : 'away';
            const roll = Math.random();
            const cards: AltercationCard[] =
                roll < 0.35 ? [{ team: 'home', player: 'coach', card: 'yellow' }, { team: 'away', player: 'coach', card: 'yellow' }] :
                roll < 0.6 ? [{ team: one, player: 'coach', card: 'yellow' }] :
                roll < 0.72 ? [{ team: one, player: 'coach', card: 'red' }] : [];
            const clash: GameAction = {
                id: Math.random().toString(36).substr(2, 9), type: 'coach_clash', team: one, player: 'coach', minute: state.gameTime, cards,
            };
            dispatch({ type: 'ADD_ACTION', payload: clash });
            dispatch({ type: 'SET_RECENT_ACTION', payload: clash });
            dispatch({ type: 'HOLD_PLAY' });
            return;
        }

        // Touchline trouble: the referee cards a substitute or the coach (play stops while it's shown)
        if (type === 'bench_card') {
            const coachOff = state.actions.some(a => a.type === 'bench_card' && a.team === team && a.player === 'coach' && a.benchCard === 'red');
            const onBench = lineup.bench;
            const who = !coachOff && (onBench.length === 0 || Math.random() < 0.4) ? 'coach' : pickFrom(onBench);
            if (!who) return;
            const red = Math.random() < 0.2;
            const card: GameAction = {
                id: Math.random().toString(36).substr(2, 9), type: 'bench_card', team, player: who, minute: state.gameTime,
                benchCard: red ? 'red' : 'yellow',
                reason: pickFrom(who === 'coach'
                    ? (red ? ['abusing the fourth official', 'storming onto the pitch'] : ['protesting a decision', 'leaving the technical area'])
                    : (red ? ['abusive language from the bench', 'throwing a water bottle'] : ['dissent from the bench', 'shouting at the linesman'])),
            };
            dispatch({ type: 'ADD_ACTION', payload: card });
            dispatch({ type: 'SET_RECENT_ACTION', payload: card });
            dispatch({ type: 'HOLD_PLAY' });
            return;
        }

        const shape = formationOf(state.actions, team);
        const positionFor = (name: string): Position => (name === goalkeeper ? 'GK' : positionOf(shape, lineup.slot[name]));
        // A coach only makes a change they can cover: someone on the bench has to suit the position
        const replaceable = outfield.filter(p => pickSub(lineup.bench, positionFor(p), GOOD_FIT));
        if (type === 'substitution' && replaceable.length === 0) return;

        // Keepers make saves, and can occasionally be injured or sent off
        const keeperInvolved = type === 'save' || !!rush
            || ((type === 'injury' || type === 'red_card') && Math.random() < 0.1);
        // Offside: only someone playing up front gets caught beyond the defence (strikers, the #10, centre mids)
        const forwards = pool.filter(p => isForward(roleOf(shape, lineup.slot[p])));
        const from = type === 'solo_run' ? stars : type === 'substitution' ? replaceable : type === 'offside' && forwards.length ? forwards : pool;
        const player = keeperInvolved ? goalkeeper : (weightedPick(from, moodWeight) ?? pickFrom(from));

        const action: GameAction = {
            id: Math.random().toString(36).substr(2, 9),
            type,
            team,
            player,
            minute: state.gameTime
        };

        // Who shoots and from where go together. Now and then a defender puts it in their own net instead.
        if (type === 'goal' || type === 'shot_on_target' || type === 'shot_off_target') {
            const own = type === 'goal' && Math.random() < OWN_GOAL_CHANCE ? planOwnGoal(state.players, state.actions, team) : null;
            Object.assign(action, own ?? planShot(type, state.players, state.actions, team, moodWeight) ?? {});
        }
        // Where the ball goes after a shot: deflected or tipped behind for a corner, or kept in play
        if (type === 'shot_off_target') action.deflected = Math.random() < 0.3;
        // Fouls: what was done, and to whom
        if (type === 'foul') {
            const kinds = ['slide', 'high', 'push', 'ankle', 'barge', 'trip'] as const;
            action.foul = kinds[Math.floor(Math.random() * kinds.length)];
            const theirs = buildLineup(state.players, state.actions, team === 'home' ? 'away' : 'home');
            action.opponent = pickFrom(theirs.onPitch.filter(p => p !== theirs.goalkeeper));
        }
        if (type === 'shot_on_target' || type === 'save') action.parried = Math.random() < 0.4;
        // Bookings: usually a foul, sometimes dissent aimed at the referee or a linesman
        if (type === 'yellow_card' || type === 'red_card') {
            const colour = type === 'yellow_card' ? 'yellow' : 'red';
            if (rush) {
                action.outOfBox = true;
                action.reason = pickFrom(OUT_OF_BOX_REASONS[colour]);
            } else if (Math.random() < 0.3) {
                const at = Math.random() < 0.5 ? 'referee' : 'linesman';
                action.dissentAt = at;
                action.reason = pickFrom([...DISSENT_REASONS[colour][at]]);
            } else {
                action.reason = pickFrom(colour === 'yellow' ? YELLOW_REASONS : RED_REASONS);
            }
        }
        // Throw-in: someone on the other side put it over the touchline
        if (type === 'throw_in') {
            const out = buildLineup(state.players, state.actions, team === 'home' ? 'away' : 'home');
            action.opponent = pickFrom(out.onPitch.filter(p => p !== out.goalkeeper));
        }

        // Out of the box: an attacker is after the same ball, and if they win it the net is empty
        if (type === 'sweep') {
            const otherTeam = team === 'home' ? 'away' : 'home';
            const out = buildLineup(state.players, state.actions, otherTeam);
            const theirs = formationOf(state.actions, otherTeam);
            const others = out.onPitch.filter(p => p !== out.goalkeeper);
            const runners = others.filter(p => ['ST', 'RW', 'LW', 'AM'].includes(positionOf(theirs, out.slot[p])));
            action.opponent = pickFrom(runners.length ? runners : others);
            if (action.opponent && Math.random() < RUSH_BEATEN) {
                action.beaten = true;
                action.next = { id: newId(), type: 'goal', team: otherTeam, player: action.opponent, minute: state.gameTime, from: 'sweep' };
            }
        }

        const setKeeper = (newGK: string | undefined) => {
            if (!newGK) return;
            action.newGoalkeeper = newGK;
            dispatch({ type: 'SET_GOALKEEPER', payload: { team, player: newGK } });
        };

        if (type === 'substitution') {
            action.replacementPlayer = pickSub(lineup.bench, positionFor(player), GOOD_FIT);
            action.reaction = subReaction(state.players, state.actions, team, player, state.gameTime);
            // A change can only be made when the ball's dead: it waits for the next stoppage (counted then)
            if (action.replacementPlayer) dispatch({ type: 'WAIT_SUB', payload: action });
            return;
        }

        // Yellow card: track per player per team; 2nd yellow = sending off
        let sentOff = type === 'red_card';
        if (type === 'yellow_card') {
            const cardKey = `${team}:${player}`;
            const prev = state.playerYellowCards[cardKey] || 0;
            dispatch({ type: 'UPDATE_YELLOW_CARDS', payload: { key: cardKey, count: prev + 1 } });
            if (prev >= 1) sentOff = true;
        }

        let keeperSub: GameAction | null = null;
        if (sentOff) {
            dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team } });
            if (player === goalkeeper) {
                // Keeper sent off: an attacker is taken off so the backup keeper can come on before the
                // free kick. Only without one (or no changes left) does an outfielder go in goal.
                const backup = canSub ? pickSub(lineup.bench, 'GK', 1) : undefined;
                const attackers = outfield.filter(p => ['ST', 'RW', 'LW', 'AM'].includes(positionFor(p)));
                const sacrificed = pickFrom(attackers.length ? attackers : outfield);
                if (backup && sacrificed) {
                    keeperSub = {
                        id: newId(), type: 'substitution', team, player: sacrificed, minute: state.gameTime,
                        replacementPlayer: backup, newGoalkeeper: backup,
                    };
                    dispatch({ type: 'UPDATE_SUBS_USED', payload: { team } });
                    dispatch({ type: 'SET_GOALKEEPER', payload: { team, player: backup } });
                } else setKeeper(pickFrom(outfield));
            }
        }

        if (type === 'injury') {
            // The closest fit on the bench comes on. A keeper is replaced by the backup keeper; if they've
            // already been used, an outfielder goes in goal and a sub takes that player's place.
            const position = positionFor(player);
            const direct = canSub ? pickSub(lineup.bench, position) : undefined;
            const stopgap = canSub && !direct && position === 'GK' ? pickFrom(outfield) : undefined;
            const sub = direct ?? (stopgap ? pickSub(lineup.bench, positionFor(stopgap)) : undefined);
            if (sub) {
                // Count unchanged
                action.replacementPlayer = sub;
                action.reaction = 'hurt';
                dispatch({ type: 'UPDATE_SUBS_USED', payload: { team } });
                if (player === goalkeeper) setKeeper(direct ?? stopgap);
            } else {
                // Nobody who can come on: the team plays on a player short
                dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team } });
                if (player === goalkeeper) setKeeper(pickFrom(outfield));
            }
        }

        if (type === 'penalty') {
            // The designated taker steps up, if they're on
            action.player = takerFor(team, 'penalty', lineup.onPitch) ?? player;
            const outcomes: ('blocked' | 'missed' | 'scored')[] = ['blocked', 'missed', 'scored'];
            action.subAction = outcomes[Math.floor(Math.random() * outcomes.length)];
        }
        // VAR review: play stops with the ball in the net; COMPLETE_STOPPAGE gives or rules out the goal
        if (type === 'goal' && !action.ownGoal && Math.random() < VAR_CHANCE) {
            const other = team === 'home' ? 'away' : 'home';
            const otherLineup = buildLineup(state.players, state.actions, other);
            const reasons = ['offside', 'handball', 'foul'] as const;
            action.varCheck = {
                reason: reasons[Math.floor(Math.random() * reasons.length)],
                overturned: Math.random() < VAR_OVERTURN,
                restart: otherLineup.goalkeeper ? {
                    id: newId(), type: 'free_kick', team: other, player: otherLineup.goalkeeper, minute: state.gameTime,
                } : undefined,
            };
            dispatch({ type: 'STOP_PLAY', payload: action });
            return;
        }

        if (type === 'possession_change') {
            const shift = Math.floor(Math.random() * 5) + 1;
            const newPossession = team === 'home'
                ? Math.min(80, state.possessionHome + shift)
                : Math.max(20, state.possessionHome - shift);
            dispatch({ type: 'UPDATE_POSSESSION', payload: newPossession });
        }

        // Injury with no foul: once the player's been seen to (or replaced), the referee restarts with a
        // drop ball where play stopped, to a teammate (their side had the ball)
        let dropBall: GameAction | undefined;
        if (type === 'injury') {
            const mates = buildLineup(state.players, state.actions, team).onPitch.filter(p => p !== player && p !== goalkeeper);
            const to = pickFrom(mates);
            if (to) dropBall = { id: newId(), type: 'drop_ball', team, player: to, minute: state.gameTime, restartOf: action.id };
            if (action.replacementPlayer) action.next = dropBall;
        }
        if (type === 'injury') {
            dispatch({ type: 'UPDATE_ADDED_TIME', payload: Math.min(5, state.addedTime + Math.floor(Math.random() * 2) + 1) });
        }

        // Restarts and substitutions stop play: they're shown on the pitch first and logged
        // (with any penalty goal) by COMPLETE_STOPPAGE once they've played out
        if (type === 'penalty' || type === 'throw_in' || action.replacementPlayer) {
            dispatch({ type: 'STOP_PLAY', payload: action });
            return;
        }

        // Corner to the attacking side, taken by one of their outfield players
        const cornerFor = (side: 'home' | 'away'): GameAction | undefined => {
            // Losing with time running out: the keeper goes up as well
            const behind = side === 'home' ? state.awayScore - state.homeScore : state.homeScore - state.awayScore;
            const chasing = behind > 0 && state.gameTime >= KEEPER_UP_FROM;
            const L = buildLineup(state.players, state.actions, side);
            // The designated taker for that side, if they're on
            const id = newId();
            const role = cornerSide({ id, type: 'corner', team: side, player: '', minute: state.gameTime }, state.homeRightFirst) === 'right' ? 'cornerRight' : 'cornerLeft';
            const taker = takerFor(side, role, L.onPitch) ?? pickFrom(L.onPitch.filter(p => p !== L.goalkeeper));
            return taker ? planSetPiece({
                id, type: 'corner', team: side, player: taker, minute: state.gameTime,
                ...(chasing && Math.random() < KEEPER_UP_CHANCE ? { keeperUp: true } : {}),
            }, state.players, state.actions, true) : undefined;
        };

        // After a shot: saved, the keeper holds on and then releases it, or tips it behind for a corner;
        // wide, it's a goal kick, or a corner if it came off a defender
        const withRestart = (shot: GameAction): GameAction => {
            const other = team === 'home' ? 'away' : 'home';
            const keeper = buildLineup(state.players, state.actions, other).goalkeeper;
            if (shot.parried || shot.deflected) return { ...shot, next: cornerFor(team) };
            if (shot.type !== 'goal' && keeper) return { ...shot, next: {
                id: newId(), type: shot.type === 'shot_on_target' ? 'keeper_release' : 'goal_kick', team: other, player: keeper, minute: state.gameTime, restartOf: shot.id,
            } };
            return shot;
        };

        // Solo run: a star takes on the defence, beating up to seven. Play stops while it's shown, then
        // it ends in a shot, a foul (free kick, or a penalty in the box), a tackle, or a pass.
        if (type === 'solo_run') {
            const run = planSoloRun(state.players, state.actions, team, player, state.gameTime, action.id);
            if (!run) return;
            const end = run.path![run.path!.length - 1];
            if (run.runEnd === 'goal' || run.runEnd === 'shot_on_target' || run.runEnd === 'shot_off_target') {
                run.next = withRestart({
                    id: newId(), type: run.runEnd, team, player, minute: state.gameTime, spot: end, solo: true,
                    ...(run.runEnd === 'shot_on_target' ? { parried: Math.random() < 0.4 } : run.runEnd === 'shot_off_target' ? { deflected: Math.random() < 0.3 } : {}),
                });
            } else if (run.runEnd === 'fouled' && inTheBox(end)) {
                const outcomes = ['blocked', 'missed', 'scored', 'scored'] as const;
                run.next = { id: newId(), type: 'penalty', team, player: takerFor(team, 'penalty', lineup.onPitch) ?? player, minute: state.gameTime, subAction: outcomes[Math.floor(Math.random() * outcomes.length)] };
            } else if (run.runEnd === 'fouled') {
                const soFar = [...state.actions, run];
                const kick: GameAction = { id: newId(), type: 'free_kick', team, player: takerFor(team, 'freeKick', lineup.onPitch) ?? player, minute: state.gameTime, restartOf: run.id };
                run.next = planSetPiece(kick, state.players, soFar, freeKickHasWall(kick, soFar, state.homeRightFirst));
            }
            dispatch({ type: 'STOP_PLAY', payload: run });
            return;
        }

        // Shots: the ball comes to the shooter, then it's hit. COMPLETE_STOPPAGE logs it (with the goal, if
        // it goes in) and `next` follows (see withRestart).
        if (type === 'goal' || type === 'shot_on_target' || type === 'shot_off_target') {
            dispatch({ type: 'STOP_PLAY', payload: withRestart(action) });
            return;
        }

        dispatch({ type: 'ADD_ACTION', payload: action });
        dispatch({ type: 'SET_RECENT_ACTION', payload: action });

        // Injured, nobody to come on: play waits while they go off, then the drop ball
        if (type === 'injury') {
            dispatch({ type: 'HOLD_PLAY', payload: dropBall });
            return;
        }
        // Keeper out of the box: play pauses on the dash, then carries on, or the ball rolls into the empty net
        if (type === 'sweep') {
            dispatch({ type: 'HOLD_PLAY', payload: action.next });
            return;
        }
        // Fouls, offsides and bookings stop play: the other side takes a free kick from that spot
        // (close enough to goal, it can be headed in or go straight in: see planSetPiece)
        const freeKickAfter = (events: GameAction[]): GameAction | null => {
            const other = team === 'home' ? 'away' : 'home';
            const soFar = [...state.actions, ...events];
            const L = buildLineup(state.players, soFar, other);
            const taker = takerFor(other, 'freeKick', L.onPitch) ?? pickFrom(L.onPitch.filter(p => p !== L.goalkeeper));
            if (!taker) return null;
            const kick: GameAction = {
                id: newId(), type: 'free_kick', team: other, player: taker, minute: state.gameTime, restartOf: action.id,
            };
            return planSetPiece(kick, state.players, soFar, freeKickHasWall(kick, soFar, state.homeRightFirst));
        };
        let freeKick: GameAction | null = null;
        const card = type === 'yellow_card' || type === 'red_card';
        if (type === 'foul' || type === 'offside' || card) {
            freeKick = freeKickAfter(keeperSub ? [action, keeperSub] : [action]);
        }
        if (type !== 'foul' && !card) setTimeout(() => dispatch({ type: 'SET_RECENT_ACTION', payload: null }), 3000);

        // Bookings: play stays stopped while the referee shows the card, then the free kick
        if (card) {
            dispatch({ type: 'HOLD_PLAY', payload: keeperSub ? { ...keeperSub, next: freeKick ?? undefined } : freeKick });
            return;
        }

        // Big save: the keeper holds on a couple of seconds, then rolls it out or punts it (or it goes behind)
        if (type === 'save') {
            const next = action.parried ? cornerFor(team === 'home' ? 'away' : 'home')
                : { id: newId(), type: 'keeper_release', team, player, minute: state.gameTime } satisfies GameAction;
            if (next) dispatch({ type: 'STOP_PLAY', payload: next });
            return;
        }

        // Now and then a foul boils over and players from both sides square up
        if (type === 'foul' && Math.random() < ALTERCATION_CHANCE) {
            const other = team === 'home' ? 'away' : 'home';
            const otherLineup = buildLineup(state.players, state.actions, other);
            const victim = pickFrom(otherLineup.onPitch.filter(p => p !== otherLineup.goalkeeper));
            if (victim) {
                // Either side can start it
                const [instTeam, instigator, oppTeam, opponent] = Math.random() < 0.5
                    ? [team, player, other, victim] as const
                    : [other, victim, team, player] as const;
                const yellow = (t: 'home' | 'away', p: string): AltercationCard => ({ team: t, player: p, card: 'yellow' });
                const roll = Math.random();
                const cards: AltercationCard[] =
                    roll < 0.55 ? [yellow(instTeam, instigator), yellow(oppTeam, opponent)] :      // both booked
                    roll < 0.8 ? [yellow(instTeam, instigator)] :                                  // instigator booked
                    roll < 0.92 ? [] :                                                             // calmed down
                    [{ team: instTeam, player: instigator, card: 'red' }, yellow(oppTeam, opponent)]; // instigator sent off

                for (const c of cards) {
                    if (c.card === 'yellow') {
                        const key = `${c.team}:${c.player}`;
                        const prev = state.playerYellowCards[key] || 0;
                        dispatch({ type: 'UPDATE_YELLOW_CARDS', payload: { key, count: prev + 1 } });
                        if (prev >= 1) dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team: c.team } });
                    } else {
                        dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team: c.team } });
                    }
                }

                const clash: GameAction = {
                    id: Math.random().toString(36).substr(2, 9),
                    type: 'altercation',
                    team: instTeam,
                    player: instigator,
                    opponent,
                    minute: state.gameTime,
                    cards,
                };
                dispatch({ type: 'UPDATE_ADDED_TIME', payload: Math.min(5, state.addedTime + 1) });
                dispatch({ type: 'ADD_ACTION', payload: clash });
                dispatch({ type: 'SET_RECENT_ACTION', payload: clash });
                // Play stays stopped while the referee sorts it out; the free kick follows
                // (worked out again, in case someone involved has just been sent off)
                dispatch({ type: 'HOLD_PLAY', payload: freeKickAfter([action, clash]) });
                return;
            }
        }

        if (freeKick) dispatch({ type: 'STOP_PLAY', payload: freeKick });
    }, [state, dispatch]);

    return { generateGameAction };
};