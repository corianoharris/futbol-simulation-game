import React, { useMemo } from 'react';
import { GameAction, GameState } from '../types/game';
import { Side, TEAMS, getMatchStatus, otherSide, seeded } from '../utils/gameUtils';
import { Lineup, buildLineup } from '../utils/lineup';
import RecentAction from './RecentAction';

type PitchProps = {
    state: GameState;
};

// Pitch drawn at 1050 × 520 with a 25 px margin, plus a 64 px bench strip below.
// FLBK attack right, DOM left.
const W = 1050, PITCH_H = 520, H = 584, CENTER: [number, number] = [525, 260];
const BENCH_Y = 560;
const BENCH_X: Record<Side, number> = { home: 285, away: 765 };
const SIDES: Side[] = ['home', 'away'];

/** x along the pitch for a team, where depth 0 = own goal line and 1 = opponent's goal line. */
const attackX = (team: Side, depth: number) => (team === 'home' ? 25 + 1000 * depth : 1025 - 1000 * depth);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const ballFor = (a: GameAction): [number, number] => {
    const r = seeded(a.id), r2 = seeded(a.id, 7);
    const team = a.team;
    const y = 70 + r2 * 380;
    switch (a.type) {
        case 'goal':
            return [team === 'home' ? 1032 : 18, 240 + r * 40];
        case 'penalty':
            return a.subAction === 'scored' ? [team === 'home' ? 1032 : 18, 260] : [attackX(team, 0.89), 260];
        case 'shot_on_target':
        case 'shot_off_target':
            return [attackX(team, 0.8 + r * 0.1), 150 + r2 * 220];
        case 'save': // the saving keeper's own box
            return [attackX(team, 0.06), 200 + r2 * 120];
        case 'corner':
            return [team === 'home' ? 1022 : 28, r2 < 0.5 ? 28 : 492];
        case 'offside':
            return [attackX(team, 0.72 + r * 0.1), y];
        case 'foul':
        case 'altercation':
            return [attackX(team, 0.3 + r * 0.4), y];
        case 'possession_change':
            return [attackX(team, 0.45 + r * 0.25), y];
        default:
            return [attackX(team, 0.35 + r * 0.3), y];
    }
};

// 4-1-2-1-2 diamond per side: [depth from own goal 0→1, lane across the pitch 0→1].
// Slot = squad position: 0 GK, 1–4 back four, 5 defensive centre mid (#6), 6–7 centre mids,
// 8 & 10 strikers, 9 attacking centre mid (#10).
const SLOTS: [number, number][] = [
    [.04, .5],                                      // GK
    [.22, .16], [.19, .38], [.19, .62], [.22, .84], // RB, RCB, LCB, LB
    [.34, .5],                                      // DM
    [.45, .28], [.45, .72],                         // RCM, LCM
    [.68, .36],                                     // ST
    [.56, .5],                                      // CAM
    [.68, .64],                                     // ST
];

type PlayerDot = {
    key: string; side: Side; name: string; number: number; x: number; y: number;
    keeper: boolean; onBall: boolean; off: boolean; card: 'yellow' | 'red' | null; note: string;
    /** Full time: winners celebrate, losers look beaten. `order` staggers the hops. */
    mood?: 'celebrate' | 'beaten'; order?: number;
};

export type Finish = 'home' | 'away' | 'draw';

/**
 * Places every squad member who has a spot: on the pitch, each side's shape slides toward the
 * ball and the player in the latest event goes to it; on the bench, unused subs then anyone who
 * has come off. Small jitter is seeded from the event id so it's stable between renders.
 */
const layoutPlayers = (
    lineups: Record<Side, Lineup>, ball: [number, number], rest: boolean, seedId: string,
    actor?: { side: Side; name: string; partner?: { side: Side; name: string } }, kicker?: Side,
    finish?: Finish
): PlayerDot[] => {
    const [bx, by] = ball;
    const yn = (by - 25) / 470;
    const seed = seedId;
    const dots: PlayerDot[] = [];

    for (const side of SIDES) {
        const L = lineups[side];
        const bd = side === 'home' ? (bx - 25) / 1000 : (1025 - bx) / 1000;

        L.onPitch.forEach((name, i) => {
            const keeper = name === L.goalkeeper;
            const [d, l] = SLOTS[keeper ? 0 : (L.slot[name] ?? 6)];
            let dd = rest ? d * 0.75 : d + (bd - 0.5) * (keeper ? 0.06 : 0.42);
            let ll = rest ? l : l + (yn - 0.5) * (keeper ? 0.15 : 0.3);
            if (!rest && !keeper) {
                dd += (seeded(seed + name) - 0.5) * 0.03;
                ll += (seeded(seed + name, 3) - 0.5) * 0.04;
            }
            dd = clamp(dd, .02, .97);
            ll = clamp(ll, .04, .96);
            // Before kick-off the kicking side's striker (slot 8) stands on the ball
            const takingKickoff = rest && side === kicker && L.slot[name] === 8;
            const isActor = !!actor && ((actor.side === side && actor.name === name)
                || (actor.partner?.side === side && actor.partner?.name === name));
            const onBall = takingKickoff || (!rest && isActor);
            let x = onBall ? bx + (side === 'home' ? -16 : 16) : attackX(side, dd);
            let y = onBall ? by + 6 : 25 + 470 * ll;
            let mood: PlayerDot['mood'];
            const n = L.onPitch.length;
            if (finish === 'draw') {
                // Handshake line: both teams side by side along the halfway line
                x = 525 + (side === 'home' ? -18 : 18);
                y = 110 + i * (300 / Math.max(1, n - 1));
            } else if (finish === side) {
                // Winners huddle in their own half, just short of halfway
                const angle = (i / n) * Math.PI * 2;
                const r = 38 + (i % 2) * 24;
                x = attackX(side, 0.4) + Math.cos(angle) * r;
                y = 260 + Math.sin(angle) * r;
                mood = 'celebrate';
            } else if (finish) {
                mood = 'beaten';
            }
            const yellow = (L.yellows[name] ?? 0) > 0;
            dots.push({
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0, x, y, keeper, onBall,
                off: false, card: yellow ? 'yellow' : null, note: yellow ? 'booked' : '', mood, order: i,
            });
        });

        // Bench strip: unused subs first, then anyone who has come off
        const benchList = [...L.bench, ...L.off];
        benchList.forEach((name, i) => {
            const off = L.off.includes(name);
            const red = L.sentOff.has(name);
            dots.push({
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0,
                x: BENCH_X[side] + (i - (benchList.length - 1) / 2) * 24, y: BENCH_Y,
                keeper: false, onBall: false, off,
                card: red ? 'red' : (L.yellows[name] ?? 0) > 0 ? 'yellow' : null,
                note: red ? 'sent off' : off ? 'substituted' : 'on the bench',
            });
        });
    }

    // Between events nobody is named, so the nearest outfield player goes to the ball
    if (!rest && !dots.some(d => d.onBall)) {
        let nearest: PlayerDot | undefined;
        let best = Infinity;
        for (const d of dots) {
            if (d.off || d.y >= PITCH_H || d.keeper) continue;
            const dist = (d.x - bx) ** 2 + (d.y - by) ** 2;
            if (dist < best) { best = dist; nearest = d; }
        }
        if (nearest) {
            nearest.onBall = true;
            nearest.x = bx + (nearest.side === 'home' ? -16 : 16);
            nearest.y = by + 6;
        }
    }
    return dots;
};

/**
 * Where the ball has moved to between events: one step per match minute, leaning toward
 * the side with more possession. Seeded, so the same minute always gives the same spot.
 */
const MAX_DRIFT_STEPS = 12;
const driftBall = (from: [number, number], anchor: string, minutes: number, possessionHome: number): [number, number] => {
    let [x, y] = from;
    for (let m = 1; m <= Math.min(minutes, MAX_DRIFT_STEPS); m++) {
        x = clamp(x + (possessionHome - 50) * 2.5 + (seeded(anchor, m * 2) - 0.5) * 180, 80, 970);
        y = clamp(y + (seeded(anchor, m * 2 + 1) - 0.5) * 140, 60, 460);
    }
    return [x, y];
};

const TRAIL_LEN = 10;
type TrailPoint = { id: string; x: number; y: number; team: Side | null; minute: number; goal: boolean };
const stripes = Array.from({ length: 10 }, (_, i) => i);

const Pitch: React.FC<PitchProps> = ({ state }) => {
    const status = getMatchStatus(state);
    const resting = status === 'ht' || status === 'ft' || status === 'pre' || status === 'toss';
    const secondHalf = state.gameTime > 45;
    const halfStart = secondHalf ? 46 : 0;

    // Ball path for the current half: one point per event, newest last
    const events = useMemo<TrailPoint[]>(() => {
        if (resting) return [];
        return state.actions
            .filter(a => (secondHalf ? a.minute > 45 : a.minute <= 45))
            .slice(-TRAIL_LEN)
            .map(a => {
                const [x, y] = ballFor(a);
                return { id: a.id, x, y, team: a.team, minute: a.minute, goal: a.type === 'goal' || (a.type === 'penalty' && a.subAction === 'scored') };
            });
    }, [state.actions, secondHalf, resting]);

    const lastEvent = events[events.length - 1];
    // An event at minute m is shown once the clock reads m + 1; every minute after that the ball moves on
    const driftSteps = resting ? 0 : Math.max(0, state.gameTime - (lastEvent ? lastEvent.minute + 1 : halfStart));
    const anchor = lastEvent?.id ?? `kickoff-${halfStart}`;
    // After a goal play restarts from the centre spot
    const driftFrom: [number, number] = !lastEvent || lastEvent.goal ? CENTER : [lastEvent.x, lastEvent.y];
    const ball: [number, number] = driftSteps > 0
        ? driftBall(driftFrom, anchor, driftSteps, state.possessionHome)
        : lastEvent ? [lastEvent.x, lastEvent.y] : CENTER;

    const trail: TrailPoint[] = driftSteps > 0
        ? [...events, { id: `drift-${state.gameTime}`, x: ball[0], y: ball[1], team: null, minute: state.gameTime, goal: false }].slice(-TRAIL_LEN)
        : events;

    const last = state.actions[state.actions.length - 1];
    // The player named in the latest event is on the ball until play moves on
    const actor = driftSteps === 0 && lastEvent && last && last.id === lastEvent.id
        ? {
            side: last.team, name: last.player,
            // In an altercation both players meet at the spot
            partner: last.type === 'altercation' && last.opponent ? { side: otherSide(last.team), name: last.opponent } : undefined,
        } : undefined;
    const atKickoff = !lastEvent && driftSteps === 0;

    const finish: Finish | undefined = status !== 'ft' ? undefined
        : state.homeScore === state.awayScore ? 'draw'
        : state.homeScore > state.awayScore ? 'home' : 'away';

    // Toss winner kicks off the first half, the other side the second
    const kicker = status === 'ft' || !state.kickoffTeam ? undefined
        : state.gameTime > 45 ? otherSide(state.kickoffTeam) : state.kickoffTeam;

    const dots = useMemo(() => {
        const lineups = {
            home: buildLineup(state.players, state.actions, 'home'),
            away: buildLineup(state.players, state.actions, 'away'),
        };
        return layoutPlayers(lineups, ball, resting || atKickoff, `${anchor}-${driftSteps}`, actor, kicker, finish);
        // ball and actor are derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.players, state.actions, ball[0], ball[1], resting, atKickoff, anchor, driftSteps, kicker, finish]);

    return (
        <div className="pitch-box">
            <svg className="pitch" viewBox={`0 0 ${W} ${H}`} role="img"
                aria-label="Live pitch view. Fallbrook Athletic attack to the right, Dominion City to the left. Benches below.">
                {stripes.map(i => (
                    <rect key={i} x={25 + i * 100} y="0" width="100" height={PITCH_H}
                        fill={i % 2 ? 'var(--pitch)' : 'var(--pitch-2)'} />
                ))}
                <g fill="none" stroke="var(--chalk)" strokeWidth="3">
                    <rect x="25" y="25" width="1000" height="470" />
                    <line x1="525" y1="25" x2="525" y2="495" />
                    <circle cx="525" cy="260" r="70" />
                    <rect x="25" y="130" width="125" height="260" />
                    <rect x="900" y="130" width="125" height="260" />
                    <rect x="25" y="205" width="45" height="110" />
                    <rect x="980" y="205" width="45" height="110" />
                    <path d="M150 210 A70 70 0 0 1 150 310" />
                    <path d="M900 210 A70 70 0 0 0 900 310" />
                    <rect x="9" y="230" width="16" height="60" />
                    <rect x="1025" y="230" width="16" height="60" />
                </g>
                <circle cx="525" cy="260" r="4" fill="var(--chalk)" />
                <text x="70" y="60" fontFamily="var(--f-label)" fontWeight="600" fontSize="20" letterSpacing="2" fill="var(--chalk)">FLBK →</text>
                <text x="980" y="60" textAnchor="end" fontFamily="var(--f-label)" fontWeight="600" fontSize="20" letterSpacing="2" fill="var(--chalk)">← DOM</text>

                {/* Bench strip with possession in the middle */}
                <rect x="0" y={PITCH_H} width={W} height={H - PITCH_H} fill="rgba(0,0,0,.25)" />
                <text className="bench-label" x={BENCH_X.home} y="536" textAnchor="middle">FLBK bench</text>
                <text className="bench-label" x={BENCH_X.away} y="536" textAnchor="middle">DOM bench</text>
                <text className="poss-num" x="30" y="563">{state.possessionHome}%</text>
                <text className="bench-label" x="525" y="563" textAnchor="middle">Possession</text>
                <text className="poss-num" x="1020" y="563" textAnchor="end">{100 - state.possessionHome}%</text>

                {/* Trail: older moves dashed and fading to nothing, the current move dotted */}
                <g className="trail" aria-hidden="true">
                    {trail.slice(1).map((p, i) => {
                        const prev = trail[i];
                        const isCurrent = i === trail.length - 2;
                        const k = (i + 1) / Math.max(1, trail.length - 1);
                        return isCurrent ? (
                            <line key={p.id} className="trail-current" x1={prev.x} y1={prev.y} x2={p.x} y2={p.y} />
                        ) : (
                            <line key={p.id} className="trail-old" x1={prev.x} y1={prev.y} x2={p.x} y2={p.y}
                                strokeWidth={1.5 + k * 2} opacity={0.65 * k * k} />
                        );
                    })}
                    {trail.slice(0, -1).map((p, i) => p.team && (
                        <circle key={p.id} cx={p.x} cy={p.y} r="5" fill={`var(--${p.team})`} stroke="#fff" strokeWidth="1.5"
                            opacity={0.9 * (i / Math.max(1, trail.length - 1)) ** 2} />
                    ))}
                </g>

                {/* Players, on the pitch and on the bench. Keyed by name so they glide between spots. */}
                <g>
                    {dots.map(d => (
                        <g key={d.key}
                            className={`player ${d.side}${d.keeper ? ' keeper' : ''}${d.onBall ? ' on-ball' : ''}${d.off ? ' off' : ''}${d.card ? ` card-${d.card}` : ''}${d.mood ? ` ${d.mood}` : ''}`}
                            style={{ transform: `translate(${d.x}px, ${d.y}px)` }}>
                            <title>{`${d.number} ${d.name} (${TEAMS[d.side].code}${d.note ? `, ${d.note}` : ''})`}</title>
                            {/* Inner group so celebration hops don't fight the position transform */}
                            <g className="body" style={d.mood === 'celebrate' ? { animationDelay: `${1.2 + (d.order ?? 0) * 0.07}s` } : undefined}>
                                <circle r="10" />
                                <text>{d.number}</text>
                                <rect className="card" x="5" y="-17" width="7" height="10" rx="1" />
                            </g>
                        </g>
                    ))}
                </g>

                <g className="ball" style={{ transform: `translate(${ball[0]}px, ${ball[1]}px)` }}>
                    <circle r="22" fill="#fff" opacity=".16" />
                    <circle r="10" fill="#fff" stroke="#14231b" strokeWidth="2" />
                    <circle r="3.5" fill="#14231b" />
                </g>
            </svg>
            <RecentAction state={state} />
            {state.isTossing && state.kickoffTeam && (
                <div className="toss" role="status">
                    {/* Spins five full turns, then lands on the winner's face */}
                    <div className="coin" style={{ transform: `rotateY(${state.kickoffTeam === 'home' ? 1800 : 1980}deg)` }}>
                        <span className="coin-face home">FLBK</span>
                        <span className="coin-face away">DOM</span>
                    </div>
                    <div className="toss-label">{TEAMS[state.kickoffTeam].name} win the toss and kick off</div>
                </div>
            )}
        </div>
    );
};

export default Pitch;
