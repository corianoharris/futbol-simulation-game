import React, { useEffect, useMemo, useState } from 'react';
import { BallStyle, GameAction, GameState } from '../types/game';
import { Side, TEAMS, getMatchStatus, isGoal, otherSide, seeded, surname, tossLine } from '../utils/gameUtils';
import { Lineup, buildLineup } from '../utils/lineup';
import RecentAction from './RecentAction';

type PitchProps = {
    state: GameState;
};

// Pitch drawn at 1050 × 520 with a 25 px margin, plus a 64 px bench strip below.
// FLBK attack right and DOM left in the first half; they switch ends at half-time.
const W = 1050, PITCH_H = 520, H = 584, CENTER: [number, number] = [525, 260];
const BENCH_Y = 560;
const BENCH_X: Record<Side, number> = { home: 285, away: 765 };
const SIDES: Side[] = ['home', 'away'];

/** Whether a side attacks the right-hand goal: FLBK do in the first half, DOM in the second. */
/** Whether a side attacks the right-hand goal. `flipped` = FLBK are attacking left (set by the toss and half). */
const attacksRight = (team: Side, flipped: boolean) => (team === 'home') !== flipped;
/** FLBK attack right in the first half if they won that end at the toss; ends switch at half-time. */
const isFlipped = (minute: number, homeRightFirst: boolean) => (minute > 45) !== !homeRightFirst;
/** x along the pitch for a side attacking right (or left), where depth 0 = own goal line and 1 = opponent's goal line. */
const attackX = (right: boolean, depth: number) => (right ? 25 + 1000 * depth : 1025 - 1000 * depth);
/** Penalty spot the attacking side shoots from (11 m out of 105 m). */
const penaltySpot = (right: boolean): [number, number] => [attackX(right, 0.895), 260];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

type Find = (id: string) => GameAction | undefined;
/** How far up the pitch a spot is for a side, 0 = own goal line, 1 = opponent's. */
const depthFor = (right: boolean, x: number) => (right ? (x - 25) / 1000 : (1025 - x) / 1000);

/**
 * Where the ball crossed the line before a corner, throw-in or goal kick, so it visibly goes out
 * of play before being placed for the restart. Null for restarts that don't follow the ball going out.
 */
const outOfPlaySpot = (a: GameAction, spot: [number, number], hr: boolean): [number, number] | null => {
    const R = attacksRight(a.team, isFlipped(a.minute, hr));
    const r = seeded(a.id, 9);
    switch (a.type) {
        case 'corner': return [R ? 1040 : 10, spot[1] < 260 ? 70 + r * 80 : 370 + r * 80];  // over the byline
        case 'goal_kick': return [R ? 10 : 1040, 120 + r * 280];                             // over their own byline
        case 'throw_in': return [spot[0] + (r - 0.5) * 60, spot[1] < 260 ? 6 : 514];          // over the touchline
        default: return null;
    }
};

/** Restarts that stop play: the ball is placed here first, then the kick or throw is taken. */
const setPieceSpot = (a: GameAction, hr: boolean, find?: Find): [number, number] | null => {
    const R = attacksRight(a.team, isFlipped(a.minute, hr));
    const r = seeded(a.id), r2 = seeded(a.id, 7);
    switch (a.type) {
        case 'free_kick': { // where the foul or offside happened
            const origin = a.restartOf ? find?.(a.restartOf) : undefined;
            return origin ? ballFor(origin, hr) : [attackX(R, 0.1), 260]; // no origin (VAR): edge of own box
        }
        case 'penalty': return penaltySpot(R);
        case 'corner': return [R ? 1019 : 31, r2 < 0.5 ? 31 : 489];
        case 'throw_in': return [attackX(R, 0.15 + r * 0.7), r2 < 0.5 ? 25 : 495];
        case 'goal_kick': return [attackX(R, 0.05), r2 < 0.5 ? 222 : 298]; // own six-yard box
        case 'keeper_release': return [attackX(R, 0.08 + r * 0.05), 225 + r2 * 70]; // in the keeper's hands
        default: return null;
    }
};

function ballFor(a: GameAction, hr: boolean, find?: Find): [number, number] {
    const r = seeded(a.id), r2 = seeded(a.id, 7);
    const R = attacksRight(a.team, isFlipped(a.minute, hr));
    const y = 70 + r2 * 380;
    switch (a.type) {
        case 'goal':
            return [R ? 1032 : 18, 240 + r * 40];
        case 'penalty':
            // Scored: in the net. Saved: parried by the keeper on his line. Missed: wide of a post.
            return a.subAction === 'scored' ? [R ? 1033 : 17, 244 + r * 32]
                : a.subAction === 'blocked' ? [attackX(R, 0.97), 238 + r * 44]
                : [R ? 1040 : 10, r < 0.5 ? 212 : 308];
        case 'shot_on_target':
        case 'shot_off_target':
            return [attackX(R, 0.8 + r * 0.1), 150 + r2 * 220];
        case 'save': // the saving keeper's own box
            return [attackX(R, 0.06), 200 + r2 * 120];
        case 'throw_in': { // thrown a few yards infield
            const [sx, sy] = setPieceSpot(a, hr)!;
            return [clamp(sx + (seeded(a.id, 3) - 0.5) * 140, 60, 990), sy < 260 ? sy + 70 + seeded(a.id, 4) * 50 : sy - 70 - seeded(a.id, 4) * 50];
        }
        case 'corner': // delivered into the box
            return [attackX(R, 0.88 + seeded(a.id, 3) * 0.07), 190 + seeded(a.id, 4) * 140];
        case 'keeper_release': // rolled out to a full-back, or punted long
            if (r < 0.35) return [attackX(R, 0.2), r2 < 0.5 ? 90 : 430];
            return [attackX(R, 0.5 + seeded(a.id, 3) * 0.15), 90 + seeded(a.id, 4) * 340];
        case 'goal_kick': // launched toward halfway
            return [attackX(R, 0.42 + r * 0.2), 90 + seeded(a.id, 3) * 340];
        case 'free_kick': { // within range: into the box; otherwise played forward
            const [sx, sy] = setPieceSpot(a, hr, find)!;
            if (depthFor(R, sx) >= 0.6) return [attackX(R, 0.86 + seeded(a.id, 3) * 0.08), 190 + seeded(a.id, 4) * 140];
            return [clamp(sx + (R ? 1 : -1) * (150 + r * 120), 60, 990), clamp(sy + (r2 - 0.5) * 200, 60, 460)];
        }
        case 'offside':
            return [attackX(R, 0.72 + r * 0.1), y];
        case 'yellow_card':
        case 'red_card':
            // Dissent at a linesman: out on his touchline (near side covers the left half, far side the right)
            if (a.dissentAt === 'linesman') {
                const lx = attackX(R, 0.25 + r * 0.5);
                return [lx, lx < 525 ? 478 : 42];
            }
            return [attackX(R, 0.12 + r * 0.5), y];
        case 'foul':
        case 'altercation':
            // Mostly committed in the fouling side's own half, stopping an attack, so about half the
            // free kicks are within range of goal (and get a wall)
            return [attackX(R, 0.12 + r * 0.5), y];
        case 'possession_change':
            return [attackX(R, 0.45 + r * 0.25), y];
        default:
            return [attackX(R, 0.35 + r * 0.3), y];
    }
}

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
    keeper: boolean; onBall: boolean; clash?: boolean; off: boolean;
    /** Walking out of the tunnel (slow, staggered). */ walk?: boolean;
    /** Bench on its feet during an altercation. */ up?: boolean;
    /** Handshake procession: where this player starts walking from (the end spot is x/y), and place in the file. */ proc?: { sx: number; sy: number; k: number }; card: 'yellow' | 'red' | null; note: string;
    /** Full time: winners celebrate, losers look beaten. `order` staggers the hops. */
    mood?: 'celebrate' | 'beaten' | 'leave' | 'mingle'; order?: number;
};

export type Finish = 'home' | 'away' | 'draw';
/** Where everyone is before kick-off (and at half-time, in the tunnel). */
type Pre = 'tunnel' | 'walkout' | 'lineup' | 'toss' | 'choice' | 'regroup' | 'stepforward' | 'handshake' | 'settle';

/** A restart being set up (taken = false) or just taken (taken = true). */
type SetPiece = { type: GameAction['type']; side: Side; taker: string; spot: [number, number]; taken: boolean };

/**
 * Places every squad member who has a spot: on the pitch, each side's shape slides toward the
 * ball and the player in the latest event goes to it; on the bench, unused subs then anyone who
 * has come off. Small jitter is seeded from the event id so it's stable between renders.
 */
const layoutPlayers = (
    lineups: Record<Side, Lineup>, ball: [number, number], rest: boolean, seedId: string,
    actor?: { side: Side; name: string; partner?: { side: Side; name: string } }, kicker?: Side,
    finish?: Finish, flipped = false, setPiece?: SetPiece,
    sub?: { side: Side; off: string; on: string },
    celebrate?: { side: Side; scorer: string; corner: [number, number] },
    carry?: [number, number],
    pre?: Pre,
    benchUp = false,
    walkSlow = false,
    benchIn = false
): PlayerDot[] => {
    const [bx, by] = ball;
    const yn = (by - 25) / 470;
    const seed = seedId;
    const dots: PlayerDot[] = [];

    for (const side of SIDES) {
        const L = lineups[side];
        const R = attacksRight(side, flipped);
        const bd = R ? (bx - 25) / 1000 : (1025 - bx) / 1000;

        L.onPitch.forEach((name, i) => {
            const keeper = name === L.goalkeeper;
            const [d, l] = SLOTS[keeper ? 0 : (L.slot[name] ?? 6)];
            // At rest (kick-off, breaks) everyone stays in their own half
            let dd = rest ? Math.min(d * 0.75, 0.46) : d + (bd - 0.5) * (keeper ? 0.06 : 0.42);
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
            const isTaker = !!setPiece && side === setPiece.side && name === setPiece.taker;
            // Penalty taker stays on the ball after the kick; other takers let it go once it's played
            const onBall = setPiece ? isTaker && (setPiece.type === 'penalty' || !setPiece.taken)
                : takingKickoff || (!rest && isActor);
            // Altercation: the two players square up chest to chest, touching
            const clash = !setPiece && isActor && !!actor?.partner;
            let x = onBall && !setPiece ? bx + (R ? -1 : 1) * (clash ? 10 : 16) : attackX(R, dd);
            let y = onBall && !setPiece ? by + (clash ? 0 : 6) : 25 + 470 * ll;
            if (setPiece) {
                const SR = attacksRight(setPiece.side, flipped);
                const [sx, sy] = setPiece.spot;
                const attacking = side === setPiece.side;
                const r1 = seeded(seed + name), r2 = seeded(seed + name, 5);
                if (setPiece.type === 'penalty') {
                    // Taker at the spot, defending keeper on his line, everyone else outside the box
                    if (isTaker) { x = sx + (SR ? -22 : 22); y = sy + 4; }
                    else if (keeper && !attacking) { x = SR ? 1018 : 32; y = 260; }
                    else if (!keeper) {
                        x = attackX(SR, 0.62 + r1 * 0.18);
                        y = 25 + 470 * clamp(l, .14, .86) + (side === 'home' ? -9 : 9);
                    }
                } else if (setPiece.type === 'corner') {
                    // Taker at the flag; attackers (back four stay out) and defenders crowd the box
                    if (isTaker) { x = sx + (SR ? 9 : -9); y = sy + (sy < 260 ? -9 : 9); }
                    else if (keeper && !attacking) { x = SR ? 1014 : 36; y = 255; }
                    else if (!keeper && (!attacking || (L.slot[name] ?? 6) >= 5)) {
                        x = attackX(SR, 0.83 + r1 * 0.12);
                        y = 150 + 220 * r2;
                    }
                } else if (setPiece.type === 'throw_in') {
                    // Taker just outside the touchline, ball held overhead
                    if (isTaker) { x = sx; y = sy < 260 ? sy - 13 : sy + 13; }
                } else if (setPiece.type === 'free_kick' && !setPiece.taken) {
                    const toGoal: [number, number] = [SR ? 1025 : 25, 260];
                    const dist = Math.hypot(toGoal[0] - sx, toGoal[1] - sy) || 1;
                    const ux = (toGoal[0] - sx) / dist, uy = (toGoal[1] - sy) / dist;
                    const inRange = depthFor(SR, sx) >= 0.6;
                    const wallIdx = !attacking && !keeper ? (L.slot[name] ?? 0) : -1;
                    if (isTaker) { x = sx - ux * 20; y = sy - uy * 20 + 4; }
                    else if (inRange && wallIdx >= 5 && wallIdx <= 8) {
                        // Four-man wall ten yards off the ball, between it and the goal
                        const k = wallIdx - 6.5;
                        x = sx + ux * 90 - uy * k * 20; y = sy + uy * 90 + ux * k * 20;
                    } else if (inRange && keeper && !attacking) { x = SR ? 1015 : 35; y = clamp(sy, 220, 300); }
                    else if (inRange && !keeper && (!attacking || (L.slot[name] ?? 6) >= 5)) {
                        x = attackX(SR, 0.84 + r1 * 0.11); y = 160 + 200 * r2;
                    } else if (!attacking && Math.hypot(x - sx, y - sy) < 90) {
                        // Opponents give ten yards
                        const a = Math.atan2(y - sy, x - sx);
                        x = sx + Math.cos(a) * 90; y = sy + Math.sin(a) * 90;
                    }
                } else if ((setPiece.type === 'goal_kick' || setPiece.type === 'keeper_release') && !setPiece.taken) {
                    // Keeper behind the ball (or holding it); opponents wait outside the box
                    if (isTaker) { x = sx + (SR ? -16 : 16) * (setPiece.type === 'keeper_release' ? 0.4 : 1); y = sy + 4; }
                    else if (!attacking && !keeper) x = SR ? Math.max(x, 180) : Math.min(x, 870);
                }
            }
            // Pre-match: wait in the tunnel, walk out and line up across the pitch (FLBK left, DOM right),
            // then each side's #6 meets the referee in the centre circle for the toss
            let proc: PlayerDot['proc'];
            // Lines: the captain (the #6) stands at the halfway end, so walking out to the referee for the toss
            // and back never crosses a teammate; everyone else keeps their order behind
            const captain = L.onPitch.find(p => L.slot[p] === 5) ?? L.onPitch[1];
            const capAt = L.onPitch.indexOf(captain);
            const li = name === captain ? 0 : i < capAt ? i + 1 : i;
            if (pre === 'tunnel') { x = 525 + (side === 'home' ? -12 : 12); y = 640; }
            else if (pre === 'walkout') {
                // Two files behind the referee, side by side
                x = 525 + (side === 'home' ? -20 : 20); y = 318 + i * 17;
            } else if (pre === 'lineup' || pre === 'regroup' || pre === 'stepforward' || pre === 'handshake' || pre === 'settle') {
                // Both teams form their own lines (FLBK left, DOM right). For the handshakes only DOM move:
                // they walk over and along the front of the FLBK line, passing and shaking every hand.
                if (side === 'home') { x = 525 - 44 - li * 24; y = 372; }
                else if (pre !== 'handshake' && pre !== 'settle') { x = 525 + 44 + li * 24; y = pre === 'stepforward' ? HS_ROW : 372; }
                else {
                    // Handshakes: single file along the front of the FLBK line, #1 leading, past FLBK's last
                    // player, round behind the line and back along it, ending up in their own line again
                    // The first one back takes the far end of the DOM line, so nobody walks over a player in place
                    if (pre === 'handshake') proc = { sx: 525 + 44 + li * 24, sy: HS_ROW, k: li };
                    x = 525 + 44 + (L.onPitch.length - 1 - li) * 24; y = 372;
                }
            } else if (pre) {
                if (name === captain) { x = 525 + (side === 'home' ? -24 : 24); y = 262; }
                else { x = 525 + (side === 'home' ? -1 : 1) * (44 + li * 24); y = 372; }
            }
            let mood: PlayerDot['mood'];
            const n = L.onPitch.length;
            if (celebrate && side === celebrate.side && !keeper) {
                // Scorer runs to the corner flag, teammates chase him and pile in
                const [cx, cy] = celebrate.corner;
                const inX = cx > 525 ? -1 : 1, inY = cy < 260 ? 1 : -1;
                if (name === celebrate.scorer) { x = cx; y = cy; }
                else {
                    const a = seeded(seed + name) * Math.PI / 2, rr = 26 + seeded(seed + name, 2) * 70;
                    x = cx + inX * Math.cos(a) * rr; y = cy + inY * Math.sin(a) * rr;
                }
                mood = 'celebrate';
            } else if (celebrate && side !== celebrate.side) {
                // The side that conceded trudges back into shape
                x = attackX(R, Math.min(d * 0.75, 0.46)); y = 25 + 470 * l;
                mood = 'beaten';
            }
            if (finish === 'draw') {
                // Draw: no shape at all. Players drift into small mixed groups of two to four, FLBK and DOM
                // alternating around each group, chatting and swapping handshakes. Spots change each match.
                const GROUPS = 6;
                const g = (i + (side === 'away' ? 3 : 0)) % GROUPS;
                // Groups gather loosely around the centre circle
                const gx = 525 + (seeded(seed, 40 + g) - 0.5) * 300, gy = 260 + (seeded(seed, 60 + g) - 0.5) * 210;
                const slot = Math.floor(i / GROUPS) * 2 + (side === 'away' ? 1 : 0);
                const a = slot * (Math.PI / 2) + seeded(seed, 80 + g) * Math.PI;
                const r = 13 + seeded(seed + name, 7) * 6;
                x = gx + Math.cos(a) * r; y = gy + Math.sin(a) * r;
            } else if (finish === side) {
                // Winners huddle in their own half, just short of halfway
                const angle = (i / n) * Math.PI * 2;
                const r = 38 + (i % 2) * 24;
                x = attackX(R, 0.4) + Math.cos(angle) * r;
                y = 260 + Math.sin(angle) * r;
                mood = 'celebrate';
            } else if (finish) {
                // Losers walk off down the tunnel under the halfway line
                x = 525 + (side === 'home' ? -1 : 1) * (14 + (i % 3) * 14); y = 640;
                mood = 'leave';
            }
            const yellow = (L.yellows[name] ?? 0) > 0;
            dots.push({
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0, x, y, keeper, onBall: onBall && !pre, clash,
                walk: walkSlow, proc,
                off: false, card: yellow ? 'yellow' : null, note: yellow ? 'booked' : '', mood, order: i,
            });
        });

        // Bench strip: unused subs first, then anyone who has come off
        const benchList = [...L.bench, ...L.off];
        benchList.forEach((name, i) => {
            const off = L.off.includes(name);
            const red = L.sentOff.has(name);
            let x = BENCH_X[side] + (i - (benchList.length - 1) / 2) * 24, y = BENCH_Y;
            // Altercation: the bench is up on its feet at the edge of the technical area
            const up = benchUp && !off && !red;
            if (up) y = BENCH_Y - 24;
            // Half-time: the subs go in to the dressing room with the team
            if (benchIn && !red) { x = 525 + (side === 'home' ? -1 : 1) * (30 + (i % 4) * 8); y = 640; }
            let mood: PlayerDot['mood'];
            let order = 11 + i;
            if (red) {
                // Sent off: straight down the tunnel, not to the bench
                x = 525 + (side === 'home' ? -16 : 16); y = 640;
                mood = 'leave'; order = 0;
            } else if (finish && finish !== 'draw' && finish !== side) {
                x = 525 + (side === 'home' ? -1 : 1) * (14 + (i % 3) * 14); y = 640;
                mood = 'leave';
            } else if (finish === 'draw') {
                // Draw: both benches wander on and join the friendly groups around the centre circle
                const g = (i + (side === 'away' ? 3 : 0) + 1) % 6;
                const gx = 525 + (seeded(seed, 40 + g) - 0.5) * 300, gy = 260 + (seeded(seed, 60 + g) - 0.5) * 210;
                const a = seeded(seed + name, 9) * Math.PI * 2;
                x = gx + Math.cos(a) * 32; y = gy + Math.sin(a) * 32;
                mood = 'mingle';
            } else if (finish === side) {
                // Winners' bench runs on to join the huddle (outer ring)
                const angle = (i / benchList.length) * Math.PI * 2 + 0.3;
                x = attackX(R, 0.4) + Math.cos(angle) * 96; y = 260 + Math.sin(angle) * 96;
                mood = 'celebrate';
            }
            dots.push({
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0, x, y,
                keeper: false, onBall: false, off: off && !mood,
                card: red ? 'red' : (L.yellows[name] ?? 0) > 0 ? 'yellow' : null,
                note: red ? 'sent off' : off ? 'substituted' : 'on the bench',
                mood, order, up, walk: benchIn || (walkSlow && !finish),
            });
        });
    }

    // Substitution: the player coming off walks to the halfway line, the sub waits at the touchline
    if (sub) {
        const dir = sub.side === 'home' ? -1 : 1;
        for (const d of dots) {
            if (d.side !== sub.side) continue;
            if (d.name === sub.off) { d.x = 525 + dir * 40; d.y = 486; d.onBall = false; }
            if (d.name === sub.on) { d.x = 525 + dir * 14; d.y = 508; d.note = 'coming on'; }
        }
    }

    // Between events nobody is named, so the nearest outfield player goes to the ball.
    // Dribbling (carry = direction of travel): the side heading that way has it, the carrier runs
    // just behind the ball, and the nearest opponent comes across to press.
    if (!rest && !dots.some(d => d.onBall)) {
        const carrySide = carry ? (SIDES.find(sd => attacksRight(sd, flipped) === carry[0] > 0) ?? null) : null;
        const nearestTo = (ok: (d: PlayerDot) => boolean) => {
            let nearest: PlayerDot | undefined;
            let best = Infinity;
            for (const d of dots) {
                if (d.off || d.y >= PITCH_H || d.keeper || !ok(d)) continue;
                if (setPiece && d.key === `${setPiece.side}:${setPiece.taker}`) continue;
                const dist = (d.x - bx) ** 2 + (d.y - by) ** 2;
                if (dist < best) { best = dist; nearest = d; }
            }
            return nearest;
        };
        const carrier = nearestTo(d => !carrySide || d.side === carrySide);
        if (carrier && carry) {
            const [dx, dy] = carry;
            carrier.onBall = true;
            carrier.x = bx - dx * 15; carrier.y = by - dy * 15 + 3;
            const presser = nearestTo(d => d.side !== carrier.side);
            if (presser) { presser.x = bx + dx * 20 - dy * 13; presser.y = by + dy * 20 + dx * 13; }
        } else if (carrier) {
            carrier.onBall = true;
            carrier.x = bx + (carrier.side === 'home' ? -16 : 16);
            carrier.y = by + 6;
        }
    }
    return dots;
};

/**
 * Where the ball has moved to between events: one step per match minute, leaning toward
 * the side with more possession. Seeded, so the same minute always gives the same spot.
 */
const MAX_DRIFT_STEPS = 12;
const driftBall = (from: [number, number], anchor: string, minutes: number, possessionHome: number, flipped: boolean): [number, number] => {
    let [x, y] = from;
    // More possession pushes the ball toward the goal that side is attacking
    const lean = (possessionHome - 50) * 2.5 * (flipped ? -1 : 1);
    for (let m = 1; m <= Math.min(minutes, MAX_DRIFT_STEPS); m++) {
        x = clamp(x + lean + (seeded(anchor, m * 2) - 0.5) * 180, 80, 970);
        y = clamp(y + (seeded(anchor, m * 2 + 1) - 0.5) * 140, 60, 460);
    }
    return [x, y];
};

// ── Match balls ── drawn in a -47..47 box and scaled down to the 10 px ball
const pentagon = (cx: number, cy: number, r: number, rot: number) =>
    'M' + Array.from({ length: 5 }, (_, k) => {
        const a = (rot + k * 72) * Math.PI / 180;
        return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(' L') + ' Z';
/** Middle panel plus five around the rim (clipped by the ball outline). */
const PANELS = pentagon(0, 0, 16, -90) + ' ' + Array.from({ length: 5 }, (_, k) => {
    const deg = -54 + k * 72, a = deg * Math.PI / 180;
    return pentagon(Math.cos(a) * 46, Math.sin(a) * 46, 17, deg);
}).join(' ');
const ARC = 'M-50 -14 C -20 -34, 20 -34, 50 -14';
const BALL_NAME: Record<BallStyle, string> = { classic: 'Classic', floodlight: 'Floodlight', arc: 'Arc', comet: 'Comet' };

const BallBody = ({ style }: { style: BallStyle }) => {
    const fill = style === 'floodlight' ? '#e6ff3b' : '#fff';
    const ink = style === 'floodlight' ? '#14213a' : '#0b1016';
    return (
        <g transform="scale(0.213)">
            <circle r="47" fill={fill} />
            <g clipPath="url(#ball-clip)">
                {style === 'arc' ? (
                    <g fill="none">
                        {[0, 120, 240].map(r => <path key={r} d={ARC} stroke={ink} strokeWidth="7" transform={`rotate(${r})`} />)}
                        <path d={ARC} stroke="#ff5a52" strokeWidth="6" transform="translate(0 11)" />
                    </g>
                ) : (
                    <path d={PANELS} fill={style === 'comet' ? '#3a4552' : ink} />
                )}
            </g>
            <circle r="47" fill="none" stroke={ink} strokeWidth="9" />
        </g>
    );
};

/** Five substitutions per team per match. */
const MAX_SUBS = 5;
const subsLeft = (used: number) => {
    const left = Math.max(0, MAX_SUBS - used);
    return left === 0 ? 'no subs left' : `${left} sub${left === 1 ? '' : 's'} left`;
};

/** Handshakes: the row DOM walk along (just in front of the FLBK line at y 372) and where that line ends. */
const HS_ROW = 394;
// Turn beyond FLBK's last player and the linesman standing at the end of their line (x 222)
const HS_END_X = 192;
/** The row behind the FLBK line that DOM walk back along, and where they turn back toward their own line. */
const HS_BACK_ROW = 348;
const HS_TURN_X = 505;
// px per second: along the front at a steady walk, the way back slower. Everyone uses the same speeds on
// the same path, so the single file keeps its spacing and nobody catches the player ahead.
const HS_SPEED = 200;
const HS_RETURN_SPEED = 120;
/** Each DOM player sets off this long after the one in front of them. */
const HS_GAP_S = 0.3;

const TRAIL_LEN = 10;
/**
 * Pitchside VAR monitor, in the strip below the near touchline at the far left: clear of the tunnel
 * walk-out at halfway, the FLBK bench and coach, and the linesman's run along the touchline.
 */
const MONITOR: [number, number] = [125, 546];
/** VAR steps, in ms: the check, then the on-field review (the decision fills the rest of the goal stoppage). */
const VAR_CHECK_MS = 1400;
/** Corners, throw-ins and goal kicks: how long the ball is shown crossing the line before it's placed. */
const BALL_OUT_MS = 1300;
/** Half-time: walk off (~2.6 s) plus about 2 s in the dressing room, then back out for the second half. */
const HALFTIME_RETURN_MS = 4600;
const VAR_REVIEW_MS = 2400;
type TrailPoint = { id: string; x: number; y: number; team: Side | null; minute: number; goal: boolean };
const stripes = Array.from({ length: 10 }, (_, i) => i);

const Pitch: React.FC<PitchProps> = ({ state }) => {
    const status = getMatchStatus(state);
    const resting = status === 'ht' || status === 'ft' || status === 'pre' || status === 'toss';
    const secondHalf = state.gameTime > 45;
    const hr = state.homeRightFirst;
    // FLBK attacking left right now (toss + half-time switch)
    const flipped = isFlipped(state.gameTime, hr);
    const halfStart = secondHalf ? 46 : 0;

    const last = state.actions[state.actions.length - 1];
    const stoppage = state.pendingStoppage;
    const find = useMemo<Find>(() => {
        const byId = new Map(state.actions.map(a => [a.id, a]));
        return (id: string) => byId.get(id);
    }, [state.actions]);
    const pending = stoppage && setPieceSpot(stoppage, hr, find) ? stoppage : null;
    const varCheck = stoppage?.varCheck ? stoppage : null;

    // Corners, throw-ins and goal kicks: the ball first runs out of play, then is placed for the restart
    const [placedId, setPlacedId] = useState<string | null>(null);

    // VAR review in three steps: the check (ref listens in), the on-field review at the pitchside
    // monitor, then the decision signalled on the way back. Timed to the goal stoppage in SoccerScoreboard.
    // Half-time: teams stay in the dressing room until HALFTIME_RETURN_MS, then walk back out
    const htKey = state.isHalftime ? `ht-${state.homeScore}-${state.awayScore}-${state.actions.length}` : null;
    const [htBackOut, setHtBackOut] = useState<string | null>(null);
    useEffect(() => {
        if (!htKey) return;
        const t = setTimeout(() => setHtBackOut(htKey), HALFTIME_RETURN_MS);
        return () => clearTimeout(t);
    }, [htKey]);
    const inDressingRoom = !!htKey && htBackOut !== htKey;

    const [varStep, setVarStep] = useState<{ id: string; step: 'review' | 'decision' } | null>(null);
    useEffect(() => {
        if (!varCheck) return;
        const id = varCheck.id;
        const t1 = setTimeout(() => setVarStep({ id, step: 'review' }), VAR_CHECK_MS);
        const t2 = setTimeout(() => setVarStep({ id, step: 'decision' }), VAR_CHECK_MS + VAR_REVIEW_MS);
        return () => { clearTimeout(t1); clearTimeout(t2); };
    }, [varCheck]);
    const varPhase: 'check' | 'review' | 'decision' | null = !varCheck ? null
        : varStep?.id === varCheck.id ? varStep.step : 'check';
    useEffect(() => {
        if (!pending) return;
        const t = setTimeout(() => setPlacedId(pending.id), BALL_OUT_MS);
        return () => clearTimeout(t);
    }, [pending]);
    const outSpot = pending && placedId !== pending.id ? outOfPlaySpot(pending, setPieceSpot(pending, hr, find)!, hr) : null;
    const pendingSub = stoppage?.replacementPlayer
        ? { side: stoppage.team, off: stoppage.player, on: stoppage.replacementPlayer } : undefined;

    // Events of the current half, newest last
    const events = useMemo<TrailPoint[]>(() => {
        if (resting) return [];
        return state.actions
            .filter(a => (secondHalf ? a.minute > 45 : a.minute <= 45))
            .slice(-TRAIL_LEN)
            .map(a => {
                const [x, y] = ballFor(a, hr, find);
                return { id: a.id, x, y, team: a.team, minute: a.minute, goal: isGoal(a) };
            });
    }, [state.actions, secondHalf, resting, find, hr]);

    const lastEvent = events[events.length - 1];
    // An event at minute m is shown once the clock reads m + 1; every minute after that the ball moves on
    const driftSteps = resting ? 0 : Math.max(0, state.gameTime - (lastEvent ? lastEvent.minute + 1 : halfStart));
    const anchor = lastEvent?.id ?? `kickoff-${halfStart}`;
    // After a goal play restarts from the centre spot
    const driftFrom: [number, number] = !lastEvent || lastEvent.goal ? CENTER : [lastEvent.x, lastEvent.y];

    // Goal just scored: celebrate while play is held, then line up for the kick-off
    const lastIsGoal = !!lastEvent?.goal && last?.id === lastEvent.id && driftSteps === 0;
    const celebrating = lastIsGoal && state.stoppageDone && !state.kickoffSetup;
    const goalRestart = lastIsGoal && !celebrating;

    // A restart being set up, or just taken and not yet played on from
    const spAction = pending
        ?? (driftSteps === 0 && !lastIsGoal && last && setPieceSpot(last, hr, find) && last.id === lastEvent?.id ? last : null);
    const setPiece: SetPiece | undefined = spAction
        ? { type: spAction.type, side: spAction.team, taker: spAction.player, spot: setPieceSpot(spAction, hr, find)!, taken: !pending }
        : undefined;

    const ball: [number, number] =
        outSpot ? outSpot
        : pending ? setPieceSpot(pending, hr, find)!
        : varCheck ? ballFor(varCheck, hr)
        : goalRestart ? CENTER
        : driftSteps > 0 ? driftBall(driftFrom, anchor, driftSteps, state.possessionHome, flipped)
        : lastEvent ? [lastEvent.x, lastEvent.y] : CENTER;

    // Trail starts at the centre spot for kick-off, so the first move draws a line straight away.
    // Set pieces pass through where the ball was placed; after a goal play restarts from the centre.
    const trail = useMemo<TrailPoint[]>(() => {
        if (resting) return [];
        const pts: TrailPoint[] = [{ id: `kickoff-${halfStart}`, x: CENTER[0], y: CENTER[1], team: null, minute: halfStart, goal: false }];
        events.forEach((p, i) => {
            const a = find(p.id);
            const spot = a && setPieceSpot(a, hr, find);
            if (spot) pts.push({ ...p, id: `${p.id}-spot`, x: spot[0], y: spot[1], team: null, goal: false });
            pts.push(p);
            const more = i < events.length - 1 || driftSteps > 0;
            if (p.goal && more) pts.push({ ...p, id: `${p.id}-restart`, x: CENTER[0], y: CENTER[1], team: null, goal: false });
        });
        if (pending) pts.push({ id: `${pending.id}-spot`, x: ball[0], y: ball[1], team: null, minute: pending.minute, goal: false });
        else if (driftSteps > 0) pts.push({ id: `drift-${state.gameTime}`, x: ball[0], y: ball[1], team: null, minute: state.gameTime, goal: false });
        return pts.slice(-TRAIL_LEN);
        // ball is derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [events, state.actions, resting, halfStart, driftSteps, pending, ball[0], ball[1], state.gameTime]);

    // How the ball got here from the previous point: long balls and big restarts are lofted (the ball
    // rises and its shadow stays on the grass); shorter moves in open play are dribbled
    const prevPt = trail[trail.length - 2];
    const mdx = prevPt ? ball[0] - prevPt.x : 0, mdy = prevPt ? ball[1] - prevPt.y : 0;
    const moveLen = Math.hypot(mdx, mdy);
    const lofted = !!prevPt && !outSpot && (moveLen > 280
        || (!!setPiece?.taken && (setPiece.type === 'corner' || setPiece.type === 'goal_kick')));
    const carry: [number, number] | undefined = driftSteps > 0 && !lofted && moveLen > 8 && !stoppage
        ? [mdx / moveLen, mdy / moveLen] : undefined;
    const moveKey = `${trail[trail.length - 1]?.id ?? 'start'}-${ball[0]}-${ball[1]}`;

    // The player named in the latest event is on the ball until play moves on
    const actor = !setPiece && driftSteps === 0 && lastEvent && last && last.id === lastEvent.id
        ? {
            side: last.team, name: last.player,
            // In an altercation both players meet at the spot
            partner: last.type === 'altercation' && last.opponent ? { side: otherSide(last.team), name: last.opponent } : undefined,
        } : undefined;
    const atKickoff = (!lastEvent || goalRestart) && driftSteps === 0 && !stoppage;

    const finish: Finish | undefined = status !== 'ft' ? undefined
        : state.homeScore === state.awayScore ? 'draw'
        : state.homeScore > state.awayScore ? 'home' : 'away';

    // Toss winner kicks off the first half, the other side the second
    // After a goal the side that conceded kicks off
    const kicker = status === 'ft' ? undefined
        : goalRestart && last ? otherSide(last.team)
        : !state.kickoffTeam ? undefined
        : state.gameTime > 45 ? otherSide(state.kickoffTeam) : state.kickoffTeam;

    // Which way each side is shooting right now (ends switch at half-time)
    const homeRight = attacksRight('home', flipped);

    // Pre-match phases (tunnel before Kick off, then walk-out and toss; 'positions' uses the normal rest shape).
    // Half-time: down the tunnel to the dressing room, then (after HALFTIME_RETURN_MS) back out into position.
    const pre: Pre | undefined = status === 'pre' || inDressingRoom ? 'tunnel'
        : status === 'toss' && state.preMatch && state.preMatch !== 'positions' ? state.preMatch : undefined;
    // New match / rematch: everyone jumps straight into the tunnel (no walking across the pitch)
    const snap = status === 'toss' && state.preMatch === 'tunnel';
    const walkSlow = pre === 'walkout' || pre === 'lineup' || status === 'ht';
    // Benches get up while an altercation is being sorted out
    const benchUp = driftSteps === 0 && (last?.type === 'altercation' || last?.type === 'coach_clash') && last.id === lastEvent?.id && state.stoppageDone;

    // The goal lights up in the scorer's colour through the celebration and kick-off reset (~5 s)
    const goalGlow = lastIsGoal && state.stoppageDone && lastEvent && last
        ? { end: (lastEvent.x > 525 ? 'right' : 'left') as 'left' | 'right', team: last.team } : null;
    // Which net the ball is in (it bulges while the goal is celebrated)
    const netHit: 'left' | 'right' | null = celebrating && lastEvent ? (lastEvent.x > 525 ? 'right' : 'left') : null;

    const celebration = celebrating && last && lastEvent ? {
        side: last.team, scorer: last.player,
        corner: [lastEvent.x > 525 ? 1000 : 50, lastEvent.y < 260 ? 50 : 470] as [number, number],
    } : undefined;

    const dots = useMemo(() => {
        const lineups = {
            home: buildLineup(state.players, state.actions, 'home'),
            away: buildLineup(state.players, state.actions, 'away'),
        };
        // At full time the layout seed comes from the match's last event, so each final whistle looks different
        const layoutSeed = finish ? `ft-${state.actions[state.actions.length - 1]?.id ?? ''}` : `${anchor}-${driftSteps}`;
        return layoutPlayers(lineups, ball, !setPiece && (resting || atKickoff), layoutSeed, actor, kicker, finish, flipped, setPiece, pendingSub, celebration, carry, pre, benchUp, walkSlow, inDressingRoom);
        // ball and actor are derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.players, state.actions, ball[0], ball[1], resting, atKickoff, anchor, driftSteps, kicker, finish, flipped, setPiece?.type, setPiece?.side, setPiece?.taker, setPiece?.taken, pendingSub?.off, celebrating, carry?.[0], carry?.[1], pre, benchUp, walkSlow, inDressingRoom]);

    // Referee: trails play from a few yards off the ball, comes in to show cards,
    // stands by the box for penalties, and waits by the centre circle at kick-off and the breaks
    const ref = useMemo(() => {
        const justHappened = driftSteps === 0 && lastEvent && last && last.id === lastEvent.id ? last : undefined;
        if (pre === 'tunnel') return { x: 525, y: 640, card: null };
        if (pre === 'walkout') return { x: 525, y: 296, card: null };   // leads the teams out
        if (pre === 'lineup' || pre === 'regroup' || pre === 'stepforward' || pre === 'handshake' || pre === 'settle') return { x: 525, y: 330, card: null }; // above the lines, out of DOM's path
        if (pre === 'toss' || pre === 'choice') return { x: 525, y: 238, card: null }; // with the captains
        if (status === 'ft') return { x: 525, y: 262, card: null }; // officials meet on the centre spot
        if (status === 'ht') return inDressingRoom ? { x: 525, y: 640, card: null } : { x: 600, y: 336, card: null };
        if (celebrating) return { x: 560, y: 330, card: null };
        if (varPhase === 'check') return { x: clamp(ball[0] + (ball[0] > 525 ? -90 : 90), 60, 990), y: 330, card: null }; // listening in
        if (varPhase === 'review') return { x: MONITOR[0] + 24, y: MONITOR[1] + 2, card: null };                           // at the monitor
        if (varPhase === 'decision') return { x: MONITOR[0], y: 440, card: null };                                          // back on, signalling
        if (resting || atKickoff) return { x: 600, y: 336, card: null };
        if (setPiece?.type === 'penalty') {
            const R = attacksRight(setPiece.side, flipped);
            return { x: penaltySpot(R)[0] + (R ? -70 : 70), y: 350, card: null };
        }
        if (justHappened?.type === 'coach_clash') {
            const cs = justHappened.cards ?? [];
            return { x: 525, y: 498, card: cs.some(c => c.card === 'red') ? 'red' as const : cs.length ? 'yellow' as const : null };
        }
        if (justHappened?.type === 'bench_card') {
            const coach = justHappened.player === 'coach';
            const bx2 = BENCH_X[justHappened.team] + (coach ? (justHappened.team === 'home' ? 118 : -118) : 0);
            return { x: bx2 + (justHappened.team === 'home' ? 22 : -22), y: 505, card: justHappened.benchCard ?? null };
        }
        let card: 'yellow' | 'red' | null = null;
        if (justHappened?.type === 'yellow_card') card = (state.playerYellowCards[`${justHappened.team}:${justHappened.player}`] ?? 0) >= 2 ? 'red' : 'yellow';
        if (justHappened?.type === 'red_card') card = 'red';
        if (justHappened?.type === 'altercation') {
            const cs = justHappened.cards ?? [];
            card = cs.some(c => c.card === 'red') ? 'red' : cs.length ? 'yellow' : null;
        }
        if (card) return { x: clamp(ball[0] + 30, 40, 1010), y: clamp(ball[1] - 28, 40, 480), card };
        const side = seeded(anchor, driftSteps + 11) < 0.5 ? -1 : 1;
        return {
            x: clamp(ball[0] + side * 70, 45, 1005),
            y: clamp(ball[1] + (ball[1] < 260 ? 80 : -80), 45, 475),
            card,
        };
        // ball is derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, pre, inDressingRoom, resting, atKickoff, celebrating, varPhase, setPiece?.type, setPiece?.side, flipped, driftSteps, lastEvent?.id, last?.id, ball[0], ball[1], anchor, state.playerYellowCards]);

    // Linesmen: one on each touchline, each running the line for one half and keeping up with play.
    // The one nearest an offside raises the flag.
    const flagUp = driftSteps === 0 && last?.type === 'offside' && last.id === lastEvent?.id;
    // Where the ball went out for the restart being set up (marked until it's taken); the linesman flags it
    const outMark = pending ? outOfPlaySpot(pending, setPieceSpot(pending, hr, find)!, hr) : null;
    const outFlag = !!outSpot;

    // Offside line: drawn level with the last defender, just behind where the attacker was caught,
    // while the flag is up and the free kick is set up
    const offsideAction = pending?.type === 'free_kick' && pending.restartOf ? find(pending.restartOf) : flagUp ? last : undefined;
    const offsideLine = offsideAction?.type === 'offside'
        ? ballFor(offsideAction, hr)[0] - (attacksRight(offsideAction.team, isFlipped(offsideAction.minute, hr)) ? 1 : -1) * 26
        : null;
    const linesmen = [
        { key: 'ar-top', x: pre === 'tunnel' ? 540 : pre === 'walkout' ? 567 : pre ? 828 : status === 'ft' ? 503 : resting || atKickoff ? 770 : clamp(ball[0], 560, 1010), y: pre === 'tunnel' ? 640 : pre === 'walkout' ? 300 : pre ? 372 : status === 'ft' ? 270 : 13, flag: (flagUp || outFlag) && ball[0] >= 525 },
        { key: 'ar-bottom', x: pre === 'tunnel' ? 510 : pre === 'walkout' ? 483 : pre ? 222 : status === 'ft' ? 547 : resting || atKickoff ? 280 : clamp(ball[0], 40, 490), y: pre === 'tunnel' ? 640 : pre === 'walkout' ? 300 : pre ? 372 : status === 'ft' ? 270 : 507, flag: (flagUp || outFlag) && ball[0] < 525 },
    ];

    // Coaches pace their technical area beside the bench and jump when their side scores
    const goalFor = state.recentAction && isGoal(state.recentAction) ? state.recentAction.team : null;
    // Touchline cards for the coaches: a yellow shows on them; a red sends them down the tunnel
    const coachCard = (side: Side) => {
        const shown: ('yellow' | 'red')[] = [];
        for (const a of state.actions) {
            if (a.type === 'bench_card' && a.team === side && a.player === 'coach' && a.benchCard) shown.push(a.benchCard);
            if (a.type === 'coach_clash') for (const c of a.cards ?? []) if (c.team === side) shown.push(c.card);
        }
        // a second yellow is a red
        return shown.includes('red') || shown.filter(c => c === 'yellow').length >= 2 ? 'red' : shown.length ? 'yellow' : null;
    };
    // Coaches squaring up: they meet at halfway on the touchline
    const coachClash = driftSteps === 0 && last?.type === 'coach_clash' && last.id === lastEvent?.id && state.stoppageDone;
    const coaches = SIDES.map(side => coachClash
        ? { side, x: 525 + (side === 'home' ? -9 : 9), y: 524, cheer: false, leave: false, clash: true }
        : coachCard(side) === 'red' && !finish
        ? { side, x: 525 + (side === 'home' ? -30 : 30), y: 640, cheer: false, leave: true, card: 'red' as const }
        : finish === 'draw'
        // Draw: the coaches meet near the centre and shake hands
        ? { side, x: 525 + (side === 'home' ? -11 : 11), y: 312, cheer: false, leave: false }
        : finish === side
        // Full time: the winning coach runs on to the huddle too...
        ? { side, x: attackX(attacksRight(side, flipped), 0.4), y: 260, cheer: true, leave: false }
        // ...and the losing coach heads down the tunnel after the team
        : finish
        ? { side, x: 525 + (side === 'home' ? -30 : 30), y: 640, cheer: false, leave: true }
        : {
            side,
            x: inDressingRoom ? 525 + (side === 'home' ? -40 : 40)
                : BENCH_X[side] + (side === 'home' ? 118 : -118) + (seeded(anchor, side === 'home' ? 21 : 22) - 0.5) * 30,
            y: inDressingRoom ? 640 : benchUp ? 522 : 553,
            cheer: goalFor === side && status !== 'ft',
            leave: false,
        });

    return (
        <div className="pitch-box">
            {/* Tilted back like a broadcast camera angle; overlays below stay flat */}
            <div className="pitch-plane">
            <svg className="pitch" viewBox={`0 0 ${W} ${H}`} role="img"
                aria-label={`Live pitch view. ${TEAMS[homeRight ? 'home' : 'away'].name} attack to the right, ${TEAMS[homeRight ? 'away' : 'home'].name} to the left. Benches below.`}>
                <defs>
                    <linearGradient id="ball-tail" x1="0" x2="1" y1="0" y2="0">
                        <stop offset="0" stopColor="#ffe14d" stopOpacity="0" />
                        <stop offset="1" stopColor="#ffe14d" stopOpacity=".8" />
                    </linearGradient>
                </defs>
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
                </g>
                {/* Goals with nets; the net bulges when the ball goes in */}
                <defs>
                    <pattern id="net" width="5" height="5" patternUnits="userSpaceOnUse">
                        <path d="M0 0 L5 5 M5 0 L0 5" stroke="rgba(255,255,255,.45)" strokeWidth=".8" />
                    </pattern>
                </defs>
                {(['left', 'right'] as const).map(end => (
                    <g key={end} className={`goal ${end}${netHit === end ? ' hit' : ''}${goalGlow?.end === end ? ` glow ${goalGlow.team}` : ''}`}>
                        <rect className="net" x={end === 'left' ? 9 : 1025} y="230" width="16" height="60" fill="url(#net)" />
                        <rect className="net-tint" x={end === 'left' ? 9 : 1025} y="230" width="16" height="60" />
                        <rect x={end === 'left' ? 9 : 1025} y="230" width="16" height="60" fill="none" stroke="var(--chalk)" strokeWidth="3" />
                    </g>
                ))}
                {/* Corner flags */}
                {[[25, 25], [1025, 25], [25, 495], [1025, 495]].map(([fx, fy]) => (
                    <g key={`${fx}-${fy}`} className="corner-flag" transform={`translate(${fx}, ${fy})`} aria-hidden="true">
                        <ellipse cx="3" cy="2" rx="5" ry="2" fill="rgba(0,0,0,.35)" />
                        <line x1="0" y1="0" x2="0" y2="-20" />
                        <path d={fx < 525 ? 'M0 -20 L 11 -16 L 0 -12 Z' : 'M0 -20 L -11 -16 L 0 -12 Z'} />
                    </g>
                ))}
                <circle cx="525" cy="260" r="4" fill="var(--chalk)" />
                <circle cx={penaltySpot(false)[0]} cy="260" r="3.5" fill="var(--chalk)" />
                <circle cx={penaltySpot(true)[0]} cy="260" r="3.5" fill="var(--chalk)" />
                <text x="70" y="60" fontFamily="var(--f-label)" fontWeight="600" fontSize="20" letterSpacing="2" fill="var(--chalk)">{TEAMS[homeRight ? 'home' : 'away'].code} →</text>
                <text x="980" y="60" textAnchor="end" fontFamily="var(--f-label)" fontWeight="600" fontSize="20" letterSpacing="2" fill="var(--chalk)">← {TEAMS[homeRight ? 'away' : 'home'].code}</text>

                {/* Bench strip with possession in the middle */}
                <rect x="0" y={PITCH_H} width={W} height={H - PITCH_H} fill="rgba(0,0,0,.25)" />
                <text className="bench-label" x={BENCH_X.home} y="536" textAnchor="middle">FLBK bench · {subsLeft(state.homeSubsUsed)}</text>
                <text className="bench-label" x={BENCH_X.away} y="536" textAnchor="middle">DOM bench · {subsLeft(state.awaySubsUsed)}</text>
                <text className="poss-num" x="30" y="563">{state.possessionHome}%</text>
                <text className="bench-label" x="525" y="563" textAnchor="middle">Possession</text>
                <text className="poss-num" x="1020" y="563" textAnchor="end">{100 - state.possessionHome}%</text>

                {outMark && (
                    <g className="out-mark" transform={`translate(${outMark[0]}, ${outMark[1]})`} aria-hidden="true">
                        <circle r="15" />
                        <text y="-21" textAnchor="middle">OUT</text>
                    </g>
                )}

                {offsideLine !== null && (
                    <g className="offside-line" aria-hidden="true">
                        <line x1={offsideLine} y1="25" x2={offsideLine} y2="495" />
                        <text x={offsideLine} y="484" textAnchor="middle">OFFSIDE</text>
                    </g>
                )}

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
                            className={`player ${d.side}${d.keeper ? ' keeper' : ''}${d.onBall ? ' on-ball' : ''}${d.clash ? ' clash' : ''}${d.up ? ' up' : ''}${d.off ? ' off' : ''}${d.card ? ` card-${d.card}` : ''}${d.mood ? ` ${d.mood}` : ''}`}
                            style={{
                                transform: `translate(${d.x}px, ${d.y}px)`,
                                // Winners' bench jogs on slowly, one after another
                                ...(snap ? { transition: 'none' } : {}),
                                // Handshakes: walk the line in single file, then step aside at the end (see .procession)
                                ...(d.proc ? {
                                    '--sx': `${d.proc.sx}px`, '--sy': `${d.proc.sy}px`, '--mx': `${HS_END_X}px`,
                                    '--by': `${HS_BACK_ROW}px`, '--tx': `${HS_TURN_X}px`, '--ex': `${d.x}px`, '--ey': `${d.y}px`,
                                    // four legs, each timed by its own length: along the front, round the end,
                                    // back along behind, into place
                                    animation: (() => {
                                        const legs = [
                                            ['hs-front', (d.proc.sx - HS_END_X) / HS_SPEED],
                                            ['hs-round', (d.proc.sy - HS_BACK_ROW) / HS_SPEED],
                                            ['hs-back', (HS_TURN_X - HS_END_X) / HS_RETURN_SPEED],
                                            ['hs-home', Math.hypot(d.x - HS_TURN_X, d.y - HS_BACK_ROW) / HS_RETURN_SPEED],
                                        ] as const;
                                        let t = d.proc.k * HS_GAP_S;
                                        return legs.map(([name, dur], k) => {
                                            const a = `${name} ${dur.toFixed(2)}s linear ${t.toFixed(2)}s ${k === 0 ? 'both' : 'forwards'}`;
                                            t += dur;
                                            return a;
                                        }).join(', ');
                                    })(),
                                } as React.CSSProperties : {}),
                                ...(d.walk ? { transition: `transform 2.4s ease-out ${(d.order ?? 0) * 0.12 + (d.side === 'away' ? 0.06 : 0)}s` } : {}),
                                ...(d.mood === 'leave' ? { transition: `transform 4.5s ease-in ${0.6 + (d.order ?? 0) * 0.18}s, opacity 1s ease-in ${4.6 + (d.order ?? 0) * 0.18}s` } : {}),
                                ...((d.mood === 'celebrate' || d.mood === 'mingle') && (d.order ?? 0) >= 11
                                    ? { transition: `transform 3.4s ease-in-out ${0.8 + ((d.order ?? 11) - 11) * 0.35}s` } : {}),
                            }}>
                            <title>{`${d.number} ${d.name} (${TEAMS[d.side].code}${d.note ? `, ${d.note}` : ''})`}</title>
                            <ellipse className="shadow" cx="2" cy="9" rx="10" ry="4" />
                            {/* Inner group so celebration hops don't fight the position transform */}
                            <g className="body" style={d.mood === 'celebrate' ? { animationDelay: `${(d.order ?? 0) >= 11 ? 4.5 + ((d.order ?? 11) - 11) * 0.35 : 1.2 + (d.order ?? 0) * 0.07}s` } : undefined}>
                                <circle r="10" />
                                <text>{d.number}</text>
                                <rect className="card" x="5" y="-17" width="7" height="10" rx="1" />
                            </g>
                        </g>
                    ))}
                </g>

                {coaches.map(c => (
                    <g key={`coach-${c.side}`} className={`coach ${c.side}${c.cheer ? ' cheer' : ''}${c.leave ? ' leave' : ''}${'clash' in c && c.clash ? ' clash' : ''}${coachCard(c.side) === 'yellow' ? ' card-yellow' : ''}`}
                        style={{ transform: `translate(${c.x}px, ${c.y}px)` }}>
                        <title>{`${TEAMS[c.side].name} coach`}</title>
                        <ellipse className="shadow" cx="2" cy="8" rx="9" ry="3.5" />
                        <g className="body">
                            <circle r="9" />
                            <text>C</text>
                            <rect className="card" x="5" y="-16" width="7" height="10" rx="1" />
                        </g>
                    </g>
                ))}

                {linesmen.map(a => (
                    <g key={a.key} className={`linesman${a.flag ? ' flag-up' : ''}`} style={{ transform: `translate(${a.x}px, ${a.y}px)`, ...(snap ? { transition: 'none' } : {}) }}>
                        <title>{a.flag ? 'Linesman: flag up for offside' : 'Linesman'}</title>
                        {a.flag && <line className="pole" x1="0" y1="0" x2="0" y2="-24" />}
                        <ellipse className="shadow" cx="2" cy="7" rx="8" ry="3" />
                        <rect className="flag" width="9" height="7" />
                        <circle r="7" />
                        <text>L</text>
                    </g>
                ))}

                {/* Substitution: the fourth official holds up the board at halfway (off in red, on in green) */}
                {pendingSub && (() => {
                    const L = buildLineup(state.players, state.actions, pendingSub.side);
                    return (
                        <g className="sub-board" transform="translate(525, 516)">
                            <title>{`Substitution: ${pendingSub.on} on, ${pendingSub.off} off`}</title>
                            <rect x="-26" y="-14" width="52" height="24" rx="3" />
                            <text className="off" x="-12" y="3">{L.number[pendingSub.off]}</text>
                            <text className="on" x="12" y="3">{L.number[pendingSub.on]}</text>
                        </g>
                    );
                })()}

                {/* Pitchside VAR monitor; the screen lights up during a review */}
                <g className={`monitor${varPhase === 'review' ? ' on' : ''}`} transform={`translate(${MONITOR[0]}, ${MONITOR[1]})`}>
                    <title>VAR monitor</title>
                    <rect x="-1.5" y="2" width="3" height="9" fill="#0b1016" />
                    <rect className="monitor-screen" x="-11" y="-8" width="22" height="13" rx="1.5" />
                </g>

                <g className={`ref${varPhase ? ` var-${varPhase}` : ''}`} style={{ transform: `translate(${ref.x}px, ${ref.y}px)`, ...(snap ? { transition: 'none' } : {}) }}>
                    <title>Referee</title>
                    {/* Decision: draws the TV rectangle in the air */}
                    {varPhase === 'decision' && <rect className="tv-sign" x="-14" y="-34" width="28" height="18" rx="2" />}
                    {varPhase === 'check' && <circle className="earpiece" cx="9" cy="-7" r="3" />}
                    <ellipse className="shadow" cx="2" cy="8" rx="9" ry="3.5" />
                    <circle r="9" />
                    <text>R</text>
                    {ref.card && <rect className={`ref-card ${ref.card}`} x="6" y="-24" width="8" height="12" rx="1" />}
                </g>

                <g className={`ball${lofted ? ' lofted' : ''}`} style={{ transform: `translate(${ball[0]}px, ${ball[1]}px)` }}>
                    {/* Shadow stays on the grass; the body rises for lofted balls, taps along when dribbled.
                        Keyed by the move so the animation replays for each new one. */}
                    <title>{`Match ball: ${BALL_NAME[state.ballStyle]}`}</title>
                    <defs><clipPath id="ball-clip"><circle r="47" /></clipPath></defs>
                    {/* Comet ball: a short tail pointing back the way it came, fading as it settles */}
                    {state.ballStyle === 'comet' && moveLen > 8 && (
                        <path key={`t-${moveKey}`} className="ball-tail" d="M-58 -3 L -6 -9 L -6 9 L -58 3 Z" fill="url(#ball-tail)"
                            transform={`rotate(${(Math.atan2(mdy, mdx) * 180) / Math.PI})`} />
                    )}
                    <ellipse key={`s-${moveKey}`} className="ball-shadow" cx="2" cy="9" rx="12" ry="5" />
                    <g key={moveKey} className={`ball-body${lofted ? ' loft' : carry ? ' dribble' : ''}`}>
                        <circle r="20" fill="#fff" opacity={state.ballStyle === 'comet' ? 0.2 : 0.1} />
                        <BallBody style={state.ballStyle} />
                    </g>
                </g>
            </svg>
            </div>
            <RecentAction state={state} />
            {celebration && last && (
                <div className={`takeover goal-tk ${last.team}`} role="status">
                    <span className="tk-team">{TEAMS[last.team].name}</span>
                    <strong className="tk-big">Goal</strong>
                    <span className="tk-who">{surname(last.player)} <small>{last.minute}&apos;{last.type === 'penalty' ? ' · pen' : ''}</small></span>
                    <span className="tk-score">FLBK {state.homeScore}–{state.awayScore} DOM</span>
                </div>
            )}
            {state.flashWinner && (
                <div className={`takeover ${state.flashWinner === 'both' ? 'draw' : state.flashWinner}`} role="status">
                    <span className="tk-team">Full time</span>
                    <strong className="tk-big">{state.flashWinner === 'both' ? 'Draw' : `${TEAMS[state.flashWinner].code} win`}</strong>
                    <span className="tk-score">FLBK {state.homeScore}–{state.awayScore} DOM</span>
                </div>
            )}
            {varCheck?.varCheck && (
                <div className="var-check" role="status">
                    <span className="var-tag">VAR</span>
                    <span>
                        {varPhase === 'review' ? 'On-field review · Referee at the monitor'
                            : varPhase === 'decision'
                                ? (varCheck.varCheck.overturned ? `Decision: no goal – ${varCheck.varCheck.reason}` : 'Decision: goal stands')
                                : `VAR check · possible ${varCheck.varCheck.reason}`}
                    </span>
                </div>
            )}
            {state.isTossing && state.preMatch === 'toss' && state.tossWinner && (
                <div className="toss" role="status">
                    {/* Flipped up from the centre circle: tumbles end over end while rising toward the camera,
                        lands with a bounce on the winner's face, glints, and a ring bursts in their colour */}
                    <div className="coin-stage">
                        <span className="coin-shadow" />
                        <div className="coin-air">
                            <div className="coin" style={{ transform: `rotateX(${state.tossWinner === 'home' ? 2160 : 2340}deg)` }}>
                                <span className="coin-face home">FLBK</span>
                                <span className="coin-face away">DOM</span>
                            </div>
                        </div>
                        <span className={`coin-burst ${state.tossWinner}`} />
                    </div>
                    <div className="toss-label">{tossLine(state)}</div>
                </div>
            )}
            {/* The winner's choice: take the kick-off or pick an end (the other side gets the other decision) */}
            {state.isTossing && state.preMatch === 'choice' && state.tossWinner && (
                <div className="choice" role="status">
                    <span className={`choice-who ${state.tossWinner}`}>{TEAMS[state.tossWinner].code} choose</span>
                    <span className={`choice-opt${state.tossChoice === 'kickoff' ? ` picked ${state.tossWinner}` : ''}`}>Kick off</span>
                    <span className={`choice-opt${state.tossChoice === 'ends' ? ` picked ${state.tossWinner}` : ''}`}>Choose ends</span>
                    <span className="choice-line">{tossLine(state)}</span>
                </div>
            )}
        </div>
    );
};

export default Pitch;
