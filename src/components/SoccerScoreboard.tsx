// src/components/SoccerScoreboard.tsx
import React, { useReducer, useEffect, useState } from 'react';
import { initializeMirageServer } from '../server/mirage';
import { gameReducer, initialState } from '@/store/GameReducer';
import { useGameActions } from '../hooks/useGameActions';
import { STATUS_LABEL, getMatchStatus } from '@/utils/gameUtils';
import ScoreDisplay from '@/components/ScoreDisplay';
import GameEvents from '@/components/GameEvents';
import MatchTimeline from '@/components/MatchTimeline';
import Pitch from '@/components/Pitch';
import MatchStats from '@/components/MatchStats';

// Initialize Mirage server
initializeMirageServer();

/** Simulated match minutes per real second. */
const SPEEDS = [1, 3, 8, 20] as const;

/** How long the coin toss runs before kick-off, in ms. */
export const TOSS_MS = 1800;

/** Fair coin: which side wins the toss. */
const flipCoin = (): 'home' | 'away' => (Math.random() < 0.5 ? 'home' : 'away');

const SoccerScoreboard = () => {
    const [state, dispatch] = useReducer(gameReducer, initialState);
    const [speed, setSpeed] = useState<number>(1);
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

        if (state.isPlaying && !state.isHalftime) {
            interval = setInterval(() => {
                const currentTime = state.gameTime;

                if (currentTime === 45) {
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
    }, [state.isPlaying, state.isHalftime, state.gameTime, state.addedTime, generateGameAction, speed]);

    // Half-time break, then the second half starts at 46'
    useEffect(() => {
        if (state.isHalftime) {
            const gameTimer = setTimeout(() => {
                dispatch({ type: 'SET_HALFTIME', payload: false });
                dispatch({ type: 'SET_PLAYING', payload: true });
                dispatch({ type: 'UPDATE_TIME', payload: 46 });
            }, 3000);

            return () => clearTimeout(gameTimer);
        }
    }, [state.isHalftime]);

    // Coin toss: show the flip, then kick off
    useEffect(() => {
        if (!state.isTossing) return;
        const t = setTimeout(() => dispatch({ type: 'END_TOSS' }), TOSS_MS);
        return () => clearTimeout(t);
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
        dispatch({ type: 'START_TOSS', payload: flipCoin() });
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
            <div className="bar">
                <div className="bar-meta">
                    <span className="label">League · Matchday 18</span>
                    <span className="status" data-status={status} data-testid="match-status">
                        {STATUS_LABEL[status]}
                    </span>
                </div>
                <div className="controls">
                    <button className="btn btn-primary" onClick={primary.onClick} disabled={primary.disabled}>
                        {primary.label}
                    </button>
                    <div className="seg" role="group" aria-label="Simulation speed">
                        {SPEEDS.map(s => (
                            <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}
                                aria-label={`${s} match minute${s === 1 ? '' : 's'} per second`}>
                                {s}×
                            </button>
                        ))}
                    </div>
                    <button className="btn" onClick={restart} disabled={status === 'toss'}>New match</button>
                </div>
            </div>

            <ScoreDisplay state={state} />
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
