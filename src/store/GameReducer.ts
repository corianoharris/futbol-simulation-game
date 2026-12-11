import { GameState, GameDispatchAction } from '../types/game';
import { GameAction } from '../types/game';
import { SHIRT_OFF_REASON, celebrationFor, keeperRage } from '../utils/emotions';
import { buildLineup } from '../utils/lineup';
import { SQUAD_SIZE } from '../utils/gameUtils';

export const initialState: GameState = {
    homeScore: 0,
    awayScore: 0,
    gameTime: 0,
    isPlaying: false,
    actions: [],
    players: [],
    isHalftime: false,
    showHalftimeModal: false,
    isGameOver: false,
    flashWinner: null,
    possessionHome: 50,
    recentAction: null,
    addedTime: 0,
    homePlayersCount: 11,
    awayPlayersCount: 11,
    playerYellowCards: {},
    homeGoalkeeper: '',
    awayGoalkeeper: '',
    homeSubsUsed: 0,
    awaySubsUsed: 0,
    kickoffTeam: null,
    tossWinner: null,
    tossChoice: null,
    homeRightFirst: true,
    ballStyle: 'classic',
    preMatch: null,
    isTossing: false,
    soloRuns: 'on',
    pendingStoppage: null,
    stoppageDone: false,
    queuedStoppage: null,
    subsWaiting: [],
    kickoffSetup: false
};


/** The ball's dead: a restart is coming, so a waiting substitution can be made. */
const DEAD_BALL = new Set<GameAction['type']>(['goal', 'penalty', 'foul', 'free_kick', 'throw_in', 'corner', 'goal_kick',
    'offside', 'yellow_card', 'red_card', 'injury', 'substitution', 'coach_clash', 'altercation', 'bench_card', 'drop_ball']);

/**
 * Play has stopped: any substitution waiting at halfway goes on now, before the restart (next).
 * A change that no longer works (the player's gone off, or the sub has already come on) is dropped.
 */
const withWaitingSubs = (state: GameState, actions: GameAction[], next: GameAction | null) => {
    let queued = next, home = state.homeSubsUsed, away = state.awaySubsUsed;
    [...state.subsWaiting].reverse().forEach(sub => {
        const L = buildLineup(state.players, actions, sub.team);
        if (!L.onPitch.includes(sub.player) || !sub.replacementPlayer || !L.bench.includes(sub.replacementPlayer)) return;
        if ((sub.team === 'home' ? home : away) >= 5) return;
        if (sub.team === 'home') home++; else away++;
        queued = { ...sub, minute: state.gameTime, next: queued ?? undefined };
    });
    return { queuedStoppage: queued, subsWaiting: [], homeSubsUsed: home, awaySubsUsed: away };
};

export const gameReducer = (state: GameState, action: GameDispatchAction): GameState => {
    switch (action.type) {
        case 'UPDATE_SCORE':
            return {
                ...state,
                homeScore: action.payload.homeScore ?? state.homeScore,
                awayScore: action.payload.awayScore ?? state.awayScore
            };
        case 'UPDATE_TIME':
            return {
                ...state,
                gameTime: action.payload
            };
        case 'ADD_ACTION':
            return {
                ...state,
                actions: [...state.actions, action.payload]
            };
        case 'SET_PLAYERS':
            return {
                ...state,
                players: action.payload,
                homeGoalkeeper: action.payload[0] ?? '',
                awayGoalkeeper: action.payload[SQUAD_SIZE] ?? '',
            };
        case 'SET_HALFTIME':
            return {
                ...state,
                isHalftime: action.payload
            };
        case 'SET_GAME_OVER':
            return {
                ...state,
                isGameOver: action.payload
            };
        case 'SET_FLASH_WINNER':
            return {
                ...state,
                flashWinner: action.payload
            };
        case 'UPDATE_POSSESSION':
            return {
                ...state,
                possessionHome: action.payload
            };
        case 'SET_RECENT_ACTION':
            return {
                ...state,
                recentAction: action.payload
            };
        case 'UPDATE_ADDED_TIME':
            return {
                ...state,
                addedTime: action.payload
            };
        case 'SET_PLAYING':
            return {
                ...state,
                isPlaying: action.payload
            };
        case 'SET_HALFTIME_MODAL':
            return {
                ...state,
                showHalftimeModal: action.payload
            };
        case 'UPDATE_PLAYER_COUNT':
            return {
                ...state,
                homePlayersCount: action.payload.team === 'home'
                    ? Math.max(7, state.homePlayersCount - 1)
                    : state.homePlayersCount,
                awayPlayersCount: action.payload.team === 'away'
                    ? Math.max(7, state.awayPlayersCount - 1)
                    : state.awayPlayersCount,
            };
        case 'SET_GOALKEEPER':
            return {
                ...state,
                homeGoalkeeper: action.payload.team === 'home' ? action.payload.player : state.homeGoalkeeper,
                awayGoalkeeper: action.payload.team === 'away' ? action.payload.player : state.awayGoalkeeper,
            };
        case 'UPDATE_SUBS_USED':
            return {
                ...state,
                homeSubsUsed: action.payload.team === 'home' ? state.homeSubsUsed + 1 : state.homeSubsUsed,
                awaySubsUsed: action.payload.team === 'away' ? state.awaySubsUsed + 1 : state.awaySubsUsed,
            };
        case 'UPDATE_YELLOW_CARDS':
            return {
                ...state,
                playerYellowCards: {
                    ...state.playerYellowCards,
                    [action.payload.key]: action.payload.count,
                },
            };
        case 'START_TOSS':
            return {
                ...state,
                // payload: { winner, choice, homeRightFirst } — the winner takes the kick-off or picks
                // an end, and the other side gets the other decision
                tossWinner: action.payload.winner,
                tossChoice: action.payload.choice,
                homeRightFirst: action.payload.homeRightFirst,
                ballStyle: action.payload.ballStyle ?? state.ballStyle,
                // Each side's coach and starting shape are the first entry in the match diary
                actions: action.payload.formations
                    ? (['home', 'away'] as const).map(team => ({
                        id: `start-${team}-${Math.random().toString(36).slice(2, 8)}`, type: 'tactics' as const, team,
                        player: 'coach', minute: 0, formation: action.payload.formations[team], reason: 'start',
                        coach: action.payload.coaches?.[team],
                    }))
                    : state.actions,
                preMatch: 'tunnel',
                kickoffTeam: action.payload.choice === 'kickoff' ? action.payload.winner
                    : action.payload.winner === 'home' ? 'away' : 'home',
                isTossing: true
            };
        case 'SET_PREMATCH':
            return { ...state, preMatch: action.payload };
        case 'END_TOSS':
            return {
                ...state,
                preMatch: null,
                isTossing: false,
                isPlaying: true
            };
        case 'STOP_PLAY':
            return { ...state, pendingStoppage: action.payload };
        case 'COMPLETE_STOPPAGE': {
            // The kick is taken / the players swap: log it now, so a penalty goal lands with the ball
            const pending = state.pendingStoppage;
            if (!pending) return state;
            // A goal from open play going to VAR: it's struck first, then play stays stopped for the review
            if (pending.varCheck && pending.spot && !pending.struck) {
                return { ...state, pendingStoppage: { ...pending, struck: true } };
            }
            // VAR: the goal stands, or is ruled out and the defending side restarts
            const ruledOut = !!pending.varCheck?.overturned;
            let ev: GameAction = ruledOut ? { ...pending, disallowed: true } : pending;
            const scored = (ev.type === 'penalty' && ev.subAction === 'scored') || (ev.type === 'goal' && !ruledOut);
            // Scored: the celebration, and a booking if the shirt comes off (a second yellow is a red)
            const extra: GameAction[] = [];
            let yellows = state.playerYellowCards, count = { home: state.homePlayersCount, away: state.awayPlayersCount };
            if (scored) {
                const celebration = celebrationFor(ev, buildLineup(state.players, state.actions, ev.team).goalkeeper === ev.player);
                ev = { ...ev, celebration };
                if (celebration === 'shirt') {
                    const key = `${ev.team}:${ev.player}`, prev = yellows[key] ?? 0;
                    yellows = { ...yellows, [key]: prev + 1 };
                    if (prev >= 1) count = { ...count, [ev.team]: Math.max(7, count[ev.team] - 1) };
                    extra.push({
                        id: `${ev.id}-shirt`, type: 'yellow_card', team: ev.team, player: ev.player, minute: ev.minute,
                        reason: SHIRT_OFF_REASON, celebrating: true,
                    });
                }
            }
            // Conceded: the keeper lets the defence have it
            const rage = scored ? keeperRage(state.players, [...state.actions, ev], ev) : null;
            if (rage) extra.push(rage);
            const queued = (ruledOut ? pending.varCheck?.restart : pending.next) ?? null;
            const logged = [...state.actions, ev, ...extra];
            const dead = DEAD_BALL.has(ev.type) || (!!queued && DEAD_BALL.has(queued.type));
            return {
                ...state,
                playerYellowCards: yellows, homePlayersCount: count.home, awayPlayersCount: count.away,
                pendingStoppage: null,
                stoppageDone: true,
                queuedStoppage: queued,
                ...(dead && state.subsWaiting.length ? withWaitingSubs(state, logged, queued) : {}),
                actions: logged,
                recentAction: ev,
                homeScore: state.homeScore + (scored && ev.team === 'home' ? 1 : 0),
                awayScore: state.awayScore + (scored && ev.team === 'away' ? 1 : 0),
            };
        }
        case 'HOLD_PLAY':
            // Stop the clock for something already logged (goal, altercation); payload = what comes next
            return {
                ...state, stoppageDone: true, queuedStoppage: action.payload ?? null,
                ...(state.subsWaiting.length ? withWaitingSubs(state, state.actions, action.payload ?? null) : {}),
            };
        case 'WAIT_SUB':
            // The coach has made up their mind: the change waits at halfway for the ball to go dead
            return { ...state, subsWaiting: [...state.subsWaiting, action.payload] };
        case 'SET_SOLO_RUNS':
            return { ...state, soloRuns: action.payload };
        case 'GOAL_KICKOFF':
            return { ...state, kickoffSetup: true };
        case 'PLAY_ON':
            return {
                ...state, stoppageDone: false, kickoffSetup: false, recentAction: null,
                pendingStoppage: state.queuedStoppage, queuedStoppage: null,
            };
        case 'RESET_GAME':
            // Back to the pre-match state; the next kick-off starts with a fresh coin toss
            return {
                ...initialState,
                players: state.players,
                soloRuns: state.soloRuns,
                homeGoalkeeper: state.players[0] ?? '',
                awayGoalkeeper: state.players[SQUAD_SIZE] ?? ''
            };
            // homeSubsUsed / awaySubsUsed intentionally reset to 0 via initialState spread
        default:
            return state;
    }
};