import React, { useMemo } from 'react';
import { GameState } from '../types/game';
import { EventKind, buildCommentary, getMatchStatus } from '../utils/gameUtils';

type MatchTimelineProps = {
    state: GameState;
};

const W = 960, LEFT = 34, RIGHT = 12, MID = 75, MAX_MIN = 96;
const x = (m: number) => LEFT + (W - LEFT - RIGHT) * Math.min(m, MAX_MIN) / MAX_MIN;
const TICKS = [0, 15, 30, 45, 60, 75, 90];
// Draw quiet marks first so goals and cards sit on top
const ORDER: EventKind[] = ['poss', 'foul', 'offside', 'corner', 'sub', 'injury', 'shot', 'save', 'altercation', 'yellow', 'red', 'goal'];

/** Match flow strip: 0–90' with FLBK events above the line and DOM below. */
const MatchTimeline: React.FC<MatchTimelineProps> = ({ state }) => {
    const status = getMatchStatus(state);
    const lines = useMemo(
        () => buildCommentary(state.actions).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)),
        [state.actions]
    );
    const now = status === 'ft' ? MAX_MIN : state.isHalftime ? 45 : state.gameTime;

    return (
        <div className="flow">
            <div className="flow-head">
                <span className="label">Match flow · FLBK above, DOM below</span>
                <div className="legend">
                    <span><i className="g g-goal" />Goal</span>
                    <span><i className="g g-yellow" />Booking</span>
                    <span><i className="g g-red" />Sending off</span>
                    <span><i className="g g-dot" />Shot</span>
                </div>
            </div>
            <div className="flow-scroll">
                <svg viewBox={`0 0 ${W} 150`} role="img" aria-label="Timeline of match events by minute">
                    <rect x={LEFT} y={MID - 56} width={Math.max(0, x(now) - LEFT)} height="112" fill="var(--line)" opacity=".45" />
                    <line x1={LEFT} x2={W - RIGHT} y1={MID} y2={MID} stroke="var(--muted)" strokeWidth="1" />
                    {TICKS.map(m => (
                        <g key={m}>
                            <line x1={x(m)} x2={x(m)} y1={MID - 56} y2={MID + 56} stroke="var(--line)" strokeWidth={m === 45 || m === 90 ? 2 : 1} />
                            <text x={x(m)} y={MID + 70} textAnchor="middle" fontFamily="var(--f-label)" fontSize="12" fontWeight="600" fill="var(--muted)">
                                {m === 45 ? 'HT' : `${m}'`}
                            </text>
                        </g>
                    ))}
                    <text x="2" y={MID - 36} fontFamily="var(--f-label)" fontSize="12" fontWeight="700" fill="var(--home)">FLBK</text>
                    <text x="2" y={MID + 44} fontFamily="var(--f-label)" fontSize="12" fontWeight="700" fill="var(--away)">DOM</text>

                    {lines.map(l => {
                        const up = l.team === 'home';
                        const dir = up ? -1 : 1;
                        const cx = x(l.minute);
                        const color = `var(--${l.team})`;
                        if (l.kind === 'goal') {
                            return (
                                <g key={l.id}>
                                    <line x1={cx} x2={cx} y1={MID} y2={MID + dir * 44} stroke={color} strokeWidth="3" />
                                    <circle cx={cx} cy={MID + dir * 48} r="7" fill="var(--paper)" stroke={color} strokeWidth="3" />
                                </g>
                            );
                        }
                        if (l.kind === 'yellow' || l.kind === 'red') {
                            return <rect key={l.id} x={cx - 3.5} y={up ? MID - 30 : MID + 18} width="7" height="12" rx="1" fill={`var(--${l.kind})`} />;
                        }
                        if (l.kind === 'altercation') {
                            // Red cross on the line, plus any cards on each side
                            return (
                                <g key={l.id}>
                                    <path d={`M${cx - 5} ${MID - 5} L${cx + 5} ${MID + 5} M${cx + 5} ${MID - 5} L${cx - 5} ${MID + 5}`} stroke="var(--red)" strokeWidth="2.5" />
                                    {(l.cards ?? []).map((c, i) => (
                                        <rect key={i} x={cx - 3.5 + (i ? 5 : -5)} y={c.team === 'home' ? MID - 30 : MID + 18} width="7" height="12" rx="1"
                                            fill={c.red || c.secondYellow ? 'var(--red)' : 'var(--yellow)'} />
                                    ))}
                                </g>
                            );
                        }
                        if (l.kind === 'shot' || l.kind === 'save') {
                            return <line key={l.id} x1={cx} x2={cx} y1={MID} y2={MID + dir * 12} stroke={color} strokeWidth="2" />;
                        }
                        return <circle key={l.id} cx={cx} cy={MID + dir * 5} r="2" fill={color} opacity=".55" />;
                    })}

                    {(status === 'live' || status === 'paused' || status === 'ht') && (
                        <line x1={x(now)} x2={x(now)} y1={MID - 58} y2={MID + 58} stroke="var(--red)" strokeWidth="2" />
                    )}
                </svg>
            </div>
        </div>
    );
};

export default MatchTimeline;
