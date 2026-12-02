import React, { useMemo } from 'react';
import { GameAction, GameState } from '../types/game';
import { EventKind, Side, buildCommentary, getMatchStatus, otherSide } from '../utils/gameUtils';

type MatchTimelineProps = {
    state: GameState;
};

const W = 960, LEFT = 34, RIGHT = 12, MID = 75, MAX_MIN = 96;
const x = (m: number) => LEFT + (W - LEFT - RIGHT) * Math.min(m, MAX_MIN) / MAX_MIN;
const TICKS = [0, 15, 30, 45, 60, 75, 90];
// Draw quiet marks first so goals and cards sit on top
const ORDER: EventKind[] = ['poss', 'throw', 'var', 'foul', 'offside', 'corner', 'sub', 'injury', 'shot', 'save', 'altercation', 'yellow', 'red', 'goal'];

/** Momentum: which side was attacking in an event, if it was an attacking event at all. */
const attacker = (a: GameAction): Side | null => {
    switch (a.type) {
        case 'goal': case 'penalty': case 'shot_on_target': case 'shot_off_target': case 'corner': case 'offside':
            return a.team;
        case 'save': // the keeper's side made the save, so the other side was attacking
            return otherSide(a.team);
        default:
            return null;
    }
};
const BUCKET = 5, BUCKETS = 18, BAR_MAX = 48;

/**
 * Match flow strip: 0–90' with FLBK above the line and DOM below. Soft bars behind show momentum
 * (attacks per five minutes); goals, cards and shots sit on top.
 */
const MatchTimeline: React.FC<MatchTimelineProps> = ({ state }) => {
    const status = getMatchStatus(state);
    const lines = useMemo(
        () => buildCommentary(state.actions).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)),
        [state.actions]
    );
    const now = status === 'ft' ? MAX_MIN : state.isHalftime ? 45 : state.gameTime;
    const momentum = useMemo(() => {
        const b = Array.from({ length: BUCKETS }, () => ({ home: 0, away: 0 }));
        for (const a of state.actions) {
            const side = attacker(a);
            if (side) b[Math.min(BUCKETS - 1, Math.floor(a.minute / BUCKET))][side]++;
        }
        const max = Math.max(2, ...b.map(v => Math.max(v.home, v.away)));
        return b.map(v => ({ home: (v.home / max) * BAR_MAX, away: (v.away / max) * BAR_MAX }));
    }, [state.actions]);

    return (
        <section className="card flow">
            <div className="flow-head">
                <h2 className="card-h">Match flow</h2>
                <span className="label">FLBK above · DOM below · bars show momentum</span>
                <div className="legend">
                    <span><i className="g g-goal" />Goal</span>
                    <span><i className="g g-yellow" />Booking</span>
                    <span><i className="g g-red" />Sending off</span>
                    <span><i className="g g-dot" />Shot</span>
                    <span><i className="g g-clash" />Altercation</span>
                    <span><i className="g g-momentum" />Momentum</span>
                </div>
            </div>
            <div className="flow-scroll">
                <svg viewBox={`0 0 ${W} 150`} role="img" aria-label="Timeline of match events by minute">
                    <rect x={LEFT} y={MID - 56} width={Math.max(0, x(now) - LEFT)} height="112" fill="var(--line)" opacity=".45" />
                    {/* Momentum bars behind the events */}
                    <g aria-hidden="true">
                        {momentum.map((m, i) => {
                            const x0 = x(i * BUCKET) + 1.5, w = x((i + 1) * BUCKET) - x(i * BUCKET) - 3;
                            return (
                                <g key={i}>
                                    {m.home > 0 && <rect x={x0} y={MID - m.home} width={w} height={m.home} rx="2" fill="var(--home)" opacity=".28" />}
                                    {m.away > 0 && <rect x={x0} y={MID} width={w} height={m.away} rx="2" fill="var(--away)" opacity=".28" />}
                                </g>
                            );
                        })}
                    </g>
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
                                    {/* Same mark as the legend: light disc, dark ring, light rim */}
                                    <circle cx={cx} cy={MID + dir * 48} r="7.5" fill="var(--ink)" />
                                    <circle cx={cx} cy={MID + dir * 48} r="5" fill="var(--ink)" stroke="var(--paper)" strokeWidth="2" />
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
        </section>
    );
};

export default MatchTimeline;
