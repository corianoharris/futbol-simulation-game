import React, { useMemo } from 'react';
import { GameState } from '../types/game';
import { buildCommentary, computeStats } from '../utils/gameUtils';

type MatchStatsProps = {
    state: GameState;
};

/** Head-to-head stat bars, plus a result summary once the match is over. */
const MatchStats: React.FC<MatchStatsProps> = ({ state }) => {
    const { home: H, away: A } = useMemo(() => computeStats(buildCommentary(state.actions)), [state.actions]);
    const ph = state.possessionHome, pa = 100 - ph;

    const rows: [string, number, number, string?][] = [
        ['Possession', ph, pa, '%'],
        ['Shots', H.shots, A.shots],
        ['On target', H.onTarget, A.onTarget],
        ['Saves', H.saves, A.saves],
        ['Corners', H.corners, A.corners],
        ['Fouls', H.fouls, A.fouls],
        ['Altercations', H.altercations, A.altercations],
        ['Offsides', H.offsides, A.offsides],
        ['Yellow cards', H.yellow, A.yellow],
        ['Red cards', H.red, A.red],
    ];

    const hs = state.homeScore, as = state.awayScore;
    const headline = hs === as
        ? `Honours even, ${hs}–${as}`
        : `${hs > as ? 'Fallbrook Athletic' : 'Dominion City'} win ${Math.max(hs, as)}–${Math.min(hs, as)}`;

    return (
        <section className="card">
            <div className="sec-h">
                <h2>Stats</h2>
                <span className="label">
                    <span style={{ color: 'var(--home)' }}>FLBK</span> · <span style={{ color: 'var(--away)' }}>DOM</span>
                </span>
            </div>
            {state.isGameOver && (
                <div className="result">
                    <strong>{headline}</strong>
                    Shots {H.shots}–{A.shots}. Possession {ph}–{pa}.
                </div>
            )}
            <div className="stats">
                {rows.map(([name, h, a, unit = '']) => {
                    const max = Math.max(h, a, 1);
                    return (
                        <div className="stat" key={name}>
                            <span className="v">{h}{unit}</span>
                            <span className="n">{name}</span>
                            <span className="v r">{a}{unit}</span>
                            <div className="bars" aria-hidden="true">
                                <span><i style={{ width: `${(h / max) * 100}%` }} /></span>
                                <span><i style={{ width: `${(a / max) * 100}%` }} /></span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default MatchStats;
