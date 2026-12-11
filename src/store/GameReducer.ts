import { GameState, GameDispatchAction } from '../types/game';
import { keeperRage } from '../utils/emotions';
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
    pendingStoppage: null,
    stoppageDone: false,
    queuedStoppage: null,
    kickoffSetup: false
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
            // VAR: the goal stands, or is ruled out and the defending side restarts
            const ruledOut = !!pending.varCheck?.overturned;
            const ev = ruledOut ? { ...pending, disallowed: true } : pending;
            const scored = (ev.type === 'penalty' && ev.subAction === 'scored') || (ev.type === 'goal' && !ruledOut);
            // Conceded: the keeper lets the defence have it
            const rage = scored ? keeperRage(state.players, [...state.actions, ev], ev) : null;
            return {
                ...state,
                pendingStoppage: null,
                stoppageDone: true,
                queuedStoppage: (ruledOut ? pending.varCheck?.restart : pending.next) ?? null,
                actions: rage ? [...state.actions, ev, rage] : [...state.actions, ev],
                recentAction: ev,
                homeScore: state.homeScore + (scored && ev.team === 'home' ? 1 : 0),
                awayScore: state.awayScore + (scored && ev.team === 'away' ? 1 : 0),
            };
        }
        case 'HOLD_PLAY':
            // Stop the clock for something already logged (goal, altercation); payload = what comes next
            return { ...state, stoppageDone: true, queuedStoppage: action.payload ?? null };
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
                homeGoalkeeper: state.players[0] ?? '',
                awayGoalkeeper: state.players[SQUAD_SIZE] ?? ''
            };
            // homeSubsUsed / awaySubsUsed intentionally reset to 0 via initialState spread
        default:
            return state;
    }
};