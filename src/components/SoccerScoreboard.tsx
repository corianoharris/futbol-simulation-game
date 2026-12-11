// src/components/SoccerScoreboard.tsx
import React, { useReducer, useEffect, useState } from 'react';
import { initializeMirageServer } from '../server/mirage';
import { gameReducer, initialState } from '@/store/GameReducer';
import { useGameActions } from '../hooks/useGameActions';
import { BallStyle, GameActionType, GameState } from '@/types/game';
import { getMatchStatus, isGoal } from '@/utils/gameUtils';
import { handshakeSnub, teamTalk } from '@/utils/emotions';
import { DEFAULT_FORMATION } from '@/utils/formations';
import { drawCoaches } from '@/utils/squads';
import { SOLO_STEP_MS, SoloRuns } from '@/utils/soloRuns';
import ScoreDisplay from '@/components/ScoreDisplay';
import GameEvents from '@/components/GameEvents';
import MatchTimeline from '@/components/MatchTimeline';
import Pitch, { freeKickHasWall } from '@/components/Pitch';
import MatchStats from '@/components/MatchStats';

// Initialize Mirage server
initializeMirageServer();

/** Simulated match minutes per real second. */
const SPEEDS = [1, 3, 8, 20] as const;

/** How long the coin toss runs before kick-off, in ms. */
/**
 * Pre-match, in ms: walk out in two files behind the referee, handshakes down the line, the coin toss
 * (captains walk to the referee, then the flip), the winner's choice, then everyone jogs into position.
 */
const PREMATCH: [NonNullable<GameState['preMatch']>, number][] = [
    ['tunnel', 700],      // everyone off the pitch first (a rematch starts from the tunnel too)
    ['walkout', 3200],
    ['lineup', 2200],     // both teams form their own lines, FLBK left and DOM right
    ['toss', 4300],       // captains meet the referee, then the flip
    ['choice', 1800],
    ['regroup', 1500],    // the captains walk back to their lines first
    ['stepforward', 900], // DOM step straight forward, clear of the FLBK line, before walking along it
    ['handshake', 9600],  // single file round the FLBK line and back, 0.3 s apart (last one: 3 s + ~6.3 s walk)
    ['settle', 300],
    ['scuffle', 2800],    // only when someone refuses to shake hands (see handshakeSnub): they square up, the referee steps in      // hand DOM back from the walk animation to normal moves, so they jog into shape like FLBK  // DOM walk over and along the FLBK line, shaking every hand, then settle
    ['positions', 1800],
];
/**
 * Half-time, in ms: everyone walks down the tunnel, a couple of seconds in the dressing room, then
 * back out into position (Pitch times the walk back with HALFTIME_RETURN_MS).
 */
export const HALFTIME_MS = 7600;
/** Everything from pressing Kick off to the first whistle. */
export const SCUFFLE_MS = PREMATCH.find(([p]) => p === 'scuffle')![1];
/** Kick-off is this long after the button (plus SCUFFLE_MS when there's a handshake snub). */
export const TOSS_MS = PREMATCH.reduce((t, [, ms]) => t + ms, 0) - SCUFFLE_MS;

/** Stoppages: [time from the whistle to the kick / throw / swap, then time before play restarts], in ms. */
const STOPPAGE_MS: Partial<Record<GameActionType, [number, number]>> = {
    penalty: [1800, 1600],
    // corners, goal kicks and throw-ins include ~1.3 s of the ball going out (BALL_OUT_MS in Pitch)
    corner: [2400, 1200],
    free_kick: [1500, 1100],
    altercation: [0, 2800],
    sweep: [0, 1700], // the keeper's dash out of the box
    bench_card: [0, 2400],
    coach_clash: [0, 3000],
    yellow_card: [0, 2000],
    red_card: [0, 2600],
    keeper_release: [2000, 900],
    shot_on_target: [0, 1100], // the save, or the miss, after SHOT_MS
    shot_off_target: [0, 1100],
    goal: [5200, 1800], // VAR: check, on-field review, decision (see Pitch); then, if ruled out, a pause before the free kick
    goal_kick: [2200, 1000],
    throw_in: [2100, 900],
    drop_ball: [1600, 800], // the referee walks over and drops it, then play goes on
};
/** Substitution: the player walks to the touchline and slaps hands with the sub; then the sub runs on and they go to the bench. */
const SUB_MS: [number, number] = [2600, 1900];
/** Header or direct shot from a set piece: follows as soon as the delivery arrives, then time to see the result. */
const DELIVERY_MS = 950, SET_PIECE_SHOT_MS: [number, number] = [40, 1300];
/** Open play: the ball reaches whoever is shooting (it takes 1.2 s to travel), then it's hit. */
const SHOT_MS = 1150;
/** Solo run: the time to beat each player (SOLO_STEP_MS, the beat Pitch moves the ball on), then a pause before what comes next. */
const SOLO_RUN_MS: [number, number] = [SOLO_STEP_MS, 500];
/** Free kick within range: time for the wall to line up and the referee to spray the lines (SPRAY_MS in Pitch), then to watch it jump and the ball fly in. */
const WALL_FK_MS: [number, number] = [5000, 1600];
 /** Goal: celebration, then players line up for the kick-off, in ms. */
const CELEBRATE_MS = 3800; // ball hits the net, then the GOAL band (delayed 1.3 s in CSS)
const KICKOFF_MS = 1300;
const stoppageMs = (type: GameActionType | undefined) => (type && STOPPAGE_MS[type]) || SUB_MS;

/** Fair coin; the winner either takes the kick-off or picks an end, and the other side gets the other choice. */
const flipCoin = () => ({
    winner: Math.random() < 0.5 ? 'home' : 'away',
    choice: Math.random() < 0.5 ? 'kickoff' : 'ends',
    homeRightFirst: Math.random() < 0.5,
    // A different match ball each game
    ballStyle: BALL_STYLES[Math.floor(Math.random() * BALL_STYLES.length)],
});
/** Solo runs setting: off, now and then, or lots. */
const SOLO_OPTIONS: [SoloRuns, string][] = [['off', 'Off'], ['on', 'On'], ['lots', 'Lots']];
const BALL_STYLES: BallStyle[] = ['classic', 'floodlight', 'arc', 'comet'];

const SoccerScoreboard = () => {
    const [state, dispatch] = useReducer(gameReducer, initialState);
    const [speed, setSpeed] = useState<number>(3); // 3 match minutes per second: easy to follow, not slow
    // Clock stays stopped from a penalty award or substitution until shortly after it plays out
    const stoppage = !!state.pendingStoppage || state.stoppageDone;
    // Outbursts don't stop play, so stoppage timing follows the last play event
    const lastAction = state.actions.findLast(a => a.type !== 'outburst' && a.type !== 'tactics' && !a.celebrating);
    const lastType = lastAction?.type;
    const lastWallKick = !!lastAction && freeKickHasWall(lastAction, state.actions, state.homeRightFirst);
    const lastIsGoal = !!lastAction && isGoal(lastAction);
    const lastLeadsToShot = !!lastAction?.next?.from;
    const lastFromSetPiece = !!lastAction?.from;
    const lastHasNext = !!lastAction?.next;
    const { generateGameAction } = useGameActions(state, dispatch);
    const status = getMatchStatus(state);

    // Fetch players on mount
    useEffect(() => {
        fetch("/api/players")
            .then((res) => res.json())
            .then((data) => dispatch({ type: 'SET_PLAYERS', payload: data }))
            .catch(() => dispatch({ type: 'SET_PLAYERS', payload: [] }));
    }, []);

    // Game timer effect: one tick = one match minute
    useEffect(() => {
        let interval: NodeJS.Timeout;

        if (state.isPlaying && !state.isHalftime && !stoppage) {
            interval = setInterval(() => {
                const currentTime = state.gameTime;

                if (currentTime === 45) {
                    // Each coach gives a team talk in the dressing room; it carries into the second half
                    for (const side of ['home', 'away'] as const) {
                        dispatch({ type: 'ADD_ACTION', payload: teamTalk(state.players, state.actions, side) });
                    }
                    dispatch({ type: 'SET_HALFTIME', payload: true });
                    dispatch({ type: 'SET_PLAYING', payload: false });
                    dispatch({ type: 'UPDATE_TIME', payload: currentTime + 1 });
                    return;
                }

                if (currentTime === 90) {
                    if (state.addedTime > 0) {
                        dispatch({ type: 'UPDATE_ADDED_TIME', payload: state.addedTime - 1 });
                        if (Math.random() < 0.3) generateGameAction();
                        return;
                    }
                    dispatch({ type: 'SET_PLAYING', payload: false });
                    dispatch({ type: 'SET_GAME_OVER', payload: true });
                    return;
                }

                if (Math.random() < 0.3) generateGameAction();
                dispatch({ type: 'UPDATE_TIME', payload: currentTime + 1 });
            }, 1000 / speed);
        }

        return () => clearInterval(interval);
    }, [state.isPlaying, state.isHalftime, state.gameTime, state.addedTime, state.players, state.actions, generateGameAction, speed, stoppage]);

    // Stoppage: players line up for the penalty / walk to the touchline, then it plays out
    useEffect(() => {
        if (!state.pendingStoppage) return;
        // A free kick within range takes longer: the wall lines up and the box fills before it's taken
        const p = state.pendingStoppage;
        const ms = p.type === 'solo_run' ? SOLO_RUN_MS[0] * ((p.beat?.length ?? 0) + 1)
            : p.spot && !p.struck ? (p.solo ? 450 : SHOT_MS) : state.pendingStoppage.from ? SET_PIECE_SHOT_MS[0] : freeKickHasWall(state.pendingStoppage, state.actions, state.homeRightFirst) ? WALL_FK_MS[0] : stoppageMs(state.pendingStoppage.type)[0];
        const t = setTimeout(() => dispatch({ type: 'COMPLETE_STOPPAGE' }), ms);
        return () => clearTimeout(t);
        // only a new stoppage restarts the timer
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.pendingStoppage]);

    // ...and the result shows for a moment before play restarts
    // (after a goal: celebrate, then line up for the kick-off)
    useEffect(() => {
        if (!state.stoppageDone) return;
        const t = lastIsGoal && !state.kickoffSetup
            ? setTimeout(() => dispatch({ type: 'GOAL_KICKOFF' }), CELEBRATE_MS)
            : setTimeout(() => dispatch({ type: 'PLAY_ON' }), lastIsGoal ? KICKOFF_MS
                : lastType === 'solo_run' ? (lastHasNext ? SOLO_RUN_MS[1] : 1400)
                : lastLeadsToShot ? DELIVERY_MS : lastFromSetPiece ? SET_PIECE_SHOT_MS[1] : lastWallKick ? WALL_FK_MS[1] : stoppageMs(lastType)[1]);
        return () => clearTimeout(t);
    }, [state.stoppageDone, state.kickoffSetup, lastType, lastIsGoal, lastWallKick, lastLeadsToShot, lastFromSetPiece, lastHasNext]);

    // Half-time break, then the second half starts at 46'
    useEffect(() => {
        if (state.isHalftime) {
            const gameTimer = setTimeout(() => {
                dispatch({ type: 'SET_HALFTIME', payload: false });
                dispatch({ type: 'SET_PLAYING', payload: true });
                dispatch({ type: 'UPDATE_TIME', payload: 46 });
            }, HALFTIME_MS);

            return () => clearTimeout(gameTimer);
        }
    }, [state.isHalftime]);

    // Walk-out, coin toss, take positions, then kick off
    useEffect(() => {
        if (!state.isTossing) return;
        // START_TOSS already set the first phase; step through the rest, then the whistle
        // (the scuffle only if someone refuses to shake hands)
        const phases = handshakeSnub(state.players, state.actions) ? PREMATCH : PREMATCH.filter(([p]) => p !== 'scuffle');
        let at = 0;
        const ts = phases.slice(1).map(([phase], i) => {
            at += phases[i][1];
            return setTimeout(() => dispatch({ type: 'SET_PREMATCH', payload: phase }), at);
        });
        ts.push(setTimeout(() => dispatch({ type: 'END_TOSS' }), at + phases[phases.length - 1][1]));
        return () => ts.forEach(clearTimeout);
        // only a new toss restarts the timers
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.isTossing]);

    // Full time: briefly flash the winning side
    useEffect(() => {
        if (state.isGameOver) {
            const winner = state.homeScore > state.awayScore ? 'home' :
                state.awayScore > state.homeScore ? 'away' : 'both';
            dispatch({ type: 'SET_FLASH_WINNER', payload: winner });

            const flashTimer = setTimeout(() => {
                dispatch({ type: 'SET_FLASH_WINNER', payload: null });
            }, 3000);

            return () => clearTimeout(flashTimer);
        }
    }, [state.isGameOver, state.homeScore, state.awayScore]);

    const startWithToss = () => {
        // Both teams start in the same shape; who coaches which team is drawn each match
        const formations = { home: DEFAULT_FORMATION, away: DEFAULT_FORMATION };
        dispatch({ type: 'START_TOSS', payload: { ...flipCoin(), formations, coaches: drawCoaches() } });
    };

    const restart = () => {
        dispatch({ type: 'RESET_GAME' });
        startWithToss();
    };

    const togglePause = () => {
        dispatch({ type: 'SET_PLAYING', payload: !state.isPlaying });
    };

    const primary =
        status === 'ft' ? { label: 'Rematch', onClick: restart, disabled: false } :
        status === 'pre' ? { label: 'Kick off', onClick: startWithToss, disabled: false } :
        status === 'toss' ? { label: 'Coin toss…', onClick: startWithToss, disabled: true } :
        status === 'ht' ? { label: 'Half-time', onClick: togglePause, disabled: true } :
        { label: state.isPlaying ? 'Pause' : 'Resume', onClick: togglePause, disabled: false };

    return (
        <div className="match">
            <header className="bar">
                <ScoreDisplay state={state} />
                <div className="controls">
                    <span className="label">League · Matchday 18</span>
                    <div className="seg" role="group" aria-label="Simulation speed">
                        {SPEEDS.map(s => (
                            <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}
                                aria-label={`${s} match minute${s === 1 ? '' : 's'} per second`}>
                                {s}×
                            </button>
                        ))}
                    </div>
                    <div className="seg" role="group" aria-label="Solo runs by star players">
                        <span className="seg-label">Solo runs</span>
                        {SOLO_OPTIONS.map(([value, label]) => (
                            <button key={value} aria-pressed={state.soloRuns === value} onClick={() => dispatch({ type: 'SET_SOLO_RUNS', payload: value })}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <button className="btn btn-primary" onClick={primary.onClick} disabled={primary.disabled}>
                        {primary.label}
                    </button>
                    <button className="btn" onClick={restart} disabled={status === 'toss'}>New match</button>
                </div>
            </header>

            <div className="main">
                <div className="stage">
                    <Pitch state={state} />
                    <MatchTimeline state={state} />
                </div>
                <aside className="rail">
                    <MatchStats state={state} />
                    <GameEvents state={state} />
                </aside>
            </div>
        </div>
    );
};

export default SoccerScoreboard;
