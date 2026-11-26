import { useCallback } from 'react';
import { GameState, GameAction, GameDispatchAction, AltercationCard } from '../types/game';

/** Chance that a foul boils over into an altercation (roughly one every 3–4 matches). */
const ALTERCATION_CHANCE = 0.1;
import { rosterFor } from '../utils/gameUtils';
import { buildLineup } from '../utils/lineup';

export const useGameActions = (
    state: GameState,
    dispatch: React.Dispatch<GameDispatchAction>
) => {
    const generateGameAction = useCallback(() => {
        if (state.players.length === 0) return;

        const actionTypes = [
            'goal', 'yellow_card', 'red_card', 'penalty', 'corner', 'foul',
            'substitution', 'injury', 'offside', 'save', 'possession_change',
            'shot_on_target', 'shot_off_target'
        ] as const;

        const weights = [5, 8, 2, 3, 12, 15, 8, 5, 10, 12, 20, 10, 8];
        let random = Math.random() * weights.reduce((a, b) => a + b, 0);
        let typeIndex = 0;

        for (let i = 0; i < weights.length; i++) {
            random -= weights[i];
            if (random <= 0) {
                typeIndex = i;
                break;
            }
        }

        const type = actionTypes[typeIndex];
        const team = Math.random() > state.possessionHome / 100 ? 'away' : 'home';
        const lineup = buildLineup(state.players, state.actions, team);
        const squad = rosterFor(state.players, team);
        const goalkeeper = lineup.goalkeeper || squad[0];
        const subsUsed = team === 'home' ? state.homeSubsUsed : state.awaySubsUsed;
        const canSub = subsUsed < 5 && lineup.bench.length > 0;
        const pickFrom = (list: string[]) => list[Math.floor(Math.random() * list.length)];

        // Only players on the pitch take part
        const outfield = lineup.onPitch.filter(p => p !== goalkeeper);
        const pool = outfield.length > 0 ? outfield : (lineup.onPitch.length > 0 ? lineup.onPitch : squad);

        // A substitution needs a free sub and someone on the bench
        if (type === 'substitution' && !canSub) return;

        // Keepers make saves, and can occasionally be injured or sent off
        const keeperInvolved = type === 'save'
            || ((type === 'injury' || type === 'red_card') && Math.random() < 0.1);
        const player = keeperInvolved ? goalkeeper : pickFrom(pool);

        const action: GameAction = {
            id: Math.random().toString(36).substr(2, 9),
            type,
            team,
            player,
            minute: state.gameTime
        };

        const setKeeper = (newGK: string | undefined) => {
            if (!newGK) return;
            action.newGoalkeeper = newGK;
            dispatch({ type: 'SET_GOALKEEPER', payload: { team, player: newGK } });
        };

        if (type === 'substitution') {
            action.replacementPlayer = pickFrom(lineup.bench);
            dispatch({ type: 'UPDATE_SUBS_USED', payload: { team } });
        }

        // Yellow card: track per player per team; 2nd yellow = sending off
        if (type === 'yellow_card') {
            const cardKey = `${team}:${player}`;
            const prev = state.playerYellowCards[cardKey] || 0;
            dispatch({ type: 'UPDATE_YELLOW_CARDS', payload: { key: cardKey, count: prev + 1 } });
            if (prev >= 1) {
                dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team } });
            }
        }

        if (type === 'red_card') {
            dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team } });
            // Keeper sent off: an outfield player goes in goal, no sub used
            if (player === goalkeeper) setKeeper(pickFrom(outfield));
        }

        if (type === 'injury') {
            if (canSub) {
                // Sub available: someone comes off the bench, count unchanged
                action.replacementPlayer = pickFrom(lineup.bench);
                dispatch({ type: 'UPDATE_SUBS_USED', payload: { team } });
                if (player === goalkeeper) setKeeper(action.replacementPlayer);
            } else {
                // No subs left: the team plays on a player short
                dispatch({ type: 'UPDATE_PLAYER_COUNT', payload: { team } });
                if (player === goalkeeper) setKeeper(pickFrom(outfield));
            }
        }

        if (type === 'penalty') {
            const outcomes: ('blocked' | 'missed' | 'scored')[] = ['blocked', 'missed', 'scored'];
            action.subAction = outcomes[Math.floor(Math.random() * outcomes.length)];

            if (action.subAction === 'scored') {
                dispatch({
                    type: 'UPDATE_SCORE',
                    payload: {
                        homeScore: team === 'home' ? state.homeScore + 1 : state.homeScore,
                        awayScore: team === 'away' ? state.awayScore + 1 : state.awayScore
                    }
                });
            }
        } else if (type === 'goal') {
            dispatch({
                type: 'UPDATE_SCORE',
                payload: {
                    homeScore: team === 'home' ? state.homeScore + 1 : state.homeScore,
                    awayScore: team === 'away' ? state.awayScore + 1 : state.awayScore
                }
            });
        }

        if (type === 'possession_change') {
            const shift = Math.floor(Math.random() * 5) + 1;
            const newPossession = team === 'home'
                ? Math.min(80, state.possessionHome + shift)
                : Math.max(20, state.possessionHome - shift);
            dispatch({ type: 'UPDATE_POSSESSION', payload: newPossession });
        }

        if (type === 'injury') {
            dispatch({ type: 'UPDATE_ADDED_TIME', payload: Math.min(5, state.addedTime + Math.floor(Math.random() * 2) + 1) });
        }

        dispatch({ type: 'ADD_ACTION', payload: action });
        dispatch({ type: 'SET_RECENT_ACTION', payload: action });
        setTimeout(() => dispatch({ type: 'SET_RECENT_ACTION', payload: null }), 3000);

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
            }
        }
    }, [state, dispatch]);

    return { generateGameAction };
};