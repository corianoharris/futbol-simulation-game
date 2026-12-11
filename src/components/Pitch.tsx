import React, { useEffect, useMemo, useState } from 'react';
import { BallStyle, FormationName, GameAction, GameState } from '../types/game';
import { DEFAULT_FORMATION, KICKOFF_ORDER, Role, WALL_ORDER, formationOf, isDefender, isWideBack, positionLabel, roleOf, spotOf } from '../utils/formations';
import { Side, TEAMS, getMatchStatus, isGoal, otherSide, rosterFor, seeded, surname, tossLine } from '../utils/gameUtils';
import { Lineup, buildLineup } from '../utils/lineup';
import { coachOf, profileOf } from '../utils/squads';
import { shortNames, visibleNames } from '../utils/labels';
import { SOLO_STEP_MS } from '../utils/soloRuns';
import RecentAction from './RecentAction';
import {
    COACH_STANCE_ICON, COACH_STANCE_LABEL, Celebration, CoachStance, EMOTION_ICON, EMOTION_LABEL, buildMoods, coachStance, fullTimeScene, handshakeSnub, moodKey, speechFor, stanceSpeech,
} from '../utils/emotions';

type PitchProps = {
    state: GameState;
};

// Pitch drawn at 1050 × 520 with a 25 px margin, plus a 64 px bench strip below.
// FLBK attack right and DOM left in the first half; they switch ends at half-time.
const W = 1050, PITCH_H = 520, H = 584, CENTER: [number, number] = [525, 260];
const BENCH_Y = 560;
const BENCH_X: Record<Side, number> = { home: 285, away: 765 };
const SIDES: Side[] = ['home', 'away'];
/** Full time: the officials meet just below the centre spot; the referee keeps the ball. */
const FT_BALL: [number, number] = [676, 314];
/** Full time: the officials stand together off to one side, clear of the teams walking off down the middle. */
const FT_REF: [number, number] = [660, 300];
/** Full time, draw: where up to two pairs of hotheads square up (inside the ring of groups, off the centre). */
const FT_CLASH_SPOTS: [number, number][] = [[418, 205], [632, 218]];
/** Full time, win or lose: clear of the winners' huddle, the officials and the way to the tunnel. */
/**
 * Full time, win or lose, in ms from the whistle: the winners huddle while the losers slump; both teams
 * meet along halfway to shake hands (a few swap shirts); the winners go over to applaud the fans while
 * the losers walk off; then the winners walk off, their coach last; the officials go last of all.
 */
const FT_STEPS = { shake: 3500, fans: 7500, winnersOff: 14000, officialsOff: 28500 } as const;
type FtStep = 'huddle' | keyof typeof FT_STEPS;
const FT_ORDER: FtStep[] = ['huddle', 'shake', 'fans', 'winnersOff', 'officialsOff'];
/** Step index at which the referee, linesmen and ball go off (last, after both teams) */
const OFFICIALS_OFF = FT_ORDER.indexOf('officialsOff');
/**
 * Walking off: everyone heads straight for the tunnel from where they are, at a steady walk (px a second).
 * Each one sets off a moment after the one before (nearest first), so they reach the tunnel mouth
 * WALK_OFF_GAP seconds apart and nobody walks into anyone.
 */
const STROLL_S = 2.6;
const WALK_SPEED = 95, WALK_OFF_GAP = 0.4, TUNNEL_MOUTH: [number, number] = [525, 495], TUNNEL_IN = 650;
/** Walking to the tunnel at a steady pace after a wait, fading out once inside. */
const walkOffTransition = (walk: number, wait = 0) =>
    `transform ${walk.toFixed(2)}s linear ${wait.toFixed(2)}s, opacity .35s linear ${(wait + walk).toFixed(2)}s`;
/** How many shirt swaps there are at full time, at most. */
const SHIRT_SWAPS = 3;
const FT_RESULT_CLASH_SPOTS: [number, number][] = [[470, 130], [585, 405]];
/** Free kicks this far up the pitch (or further) get a wall. */
const WALL_DEPTH = 0.6;
/** Whether a free kick is close enough to goal for a wall (used by SoccerScoreboard to give it time to set). */
export const freeKickHasWall = (fk: GameAction, actions: GameAction[], hr: boolean) => {
    if (fk.type !== 'free_kick') return false;
    const byId = new Map(actions.map(a => [a.id, a]));
    const spot = setPieceSpot(fk, hr, id => byId.get(id));
    return !!spot && depthFor(attacksRight(fk.team, isFlipped(fk.minute, hr)), spot[0]) >= WALL_DEPTH;
};
/** Whether a spot is inside a side's own penalty area (the only place its keeper can use their hands). */
const inOwnBox = (right: boolean, x: number, y: number) => depthFor(right, x) < 0.125 && y > 130 && y < 390;
/** Ten yards: how far the wall stands from the ball. */
const WALL_DIST = 90;
/** Gap between neighbours in the wall. */
const WALL_GAP = 21;
/** Direction from a free kick to the middle of the goal, and how many line up in the wall (five right on the edge of the box). */
/** The pitch is 1000 px long for about 115 yards. */
const YARDS_PER_PX = 0.115;
/**
 * How many go in the wall: the closer and more central the free kick, the more (a shot on goal from
 * there is the danger); from wide or far out it's more of a cross, so fewer. `angle` is degrees off
 * straight in front of goal.
 */
export const wallSize = (yards: number, angle: number) =>
    angle > 65 ? 1
    : angle > 50 ? 2
    : yards > 38 ? 2
    : yards > 32 || angle > 30 ? 3
    : yards <= 20 ? 5 : 4;
const wallFrom = (right: boolean, [sx, sy]: [number, number]) => {
    const dx = (right ? 1025 : 25) - sx, dy = 260 - sy, dist = Math.hypot(dx, dy) || 1;
    return { ux: dx / dist, uy: dy / dist, size: wallSize(dist * YARDS_PER_PX, Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI) };
};

/**
 * Vanishing spray at a free kick with a wall, in ms from the whistle: the referee walks to the ball and
 * marks an arc in front of it, walks the ten yards, sprays the line at the wall's feet, then steps clear.
 * Fits inside the free-kick stoppage (WALL_FK_MS in SoccerScoreboard).
 */
const SPRAY_MS = { arc: 1100, walk: 1700, line: 2800, clear: 3800 };
/** How far from the ball the sprayed line is: just in front of the wall's toes. */
const SPRAY_LINE_DIST = WALL_DIST - 18;
/** Match minutes the foam is kept for after the kick: long enough for its fade (see .foam in globals.css). */
const FOAM_MINUTES = 6;
/** Which end of the line the referee finishes at: the infield end, so they step clear of the wall into space. */
const sprayEnd = (ux: number, sy: number) => ((ux > 0) === (sy < 260) ? 1 : -1);

/** Blobs of foam for a free kick: the arc round the ball, then the line. `at` is when each lands, in ms from the whistle. */
export const foamPuffs = (id: string, right: boolean, spot: [number, number]) => {
    const [sx, sy] = spot;
    const { ux, uy, size } = wallFrom(right, spot);
    const puffs: { x: number; y: number; r: number; at: number }[] = [];
    const add = (x: number, y: number, at: number) => {
        const n = puffs.length;
        puffs.push({
            x: x + (seeded(id, 100 + n) - 0.5) * 0.8, y: y + (seeded(id, 200 + n) - 0.5) * 0.8,
            r: 1.1 + seeded(id, 300 + n) * 0.7, at: Math.round(at),
        });
    };
    const ARC = 25, facing = Math.atan2(uy, ux);
    for (let i = 0; i < ARC; i++) {
        const t = i / (ARC - 1), a = facing + (t - 0.5) * Math.PI * 0.85;
        add(sx + Math.cos(a) * 19, sy + Math.sin(a) * 19, SPRAY_MS.arc + t * 500);
    }
    const half = ((size - 1) / 2) * WALL_GAP + 13, end = sprayEnd(ux, sy);
    const n = Math.round((half * 2) / 2);
    for (let i = 0; i <= n; i++) {
        const t = i / n, k = (t * 2 - 1) * half * end;
        add(sx + ux * SPRAY_LINE_DIST - uy * k, sy + uy * SPRAY_LINE_DIST + ux * k, SPRAY_MS.line + t * (SPRAY_MS.clear - SPRAY_MS.line));
    }
    return puffs;
};
/** Offside: how far beyond the line the flagged attacker is caught (clear daylight, not a toe). */
const OFFSIDE_GAP = 44;
/** Coaches stay in the top half of their technical area (it runs from y 521 to 579), nearest the pitch. */
const COACH_Y = 532;
/** Centre of each coach's technical area, between the bench and halfway. */
const AREA_X: Record<Side, number> = { home: BENCH_X.home + 118, away: BENCH_X.away - 118 };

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
/**
 * Goal kick: which side of the goal it's on (top of the screen or bottom). Same side as the shot that
 * went wide, so the ball never has to run along behind the goal (through the net) to get there.
 */
const goalKickTop = (a: GameAction, hr: boolean, find?: Find) => {
    const shot = a.restartOf ? find?.(a.restartOf) : undefined;
    return shot ? ballFor(shot, hr, find)[1] < 260 : seeded(a.id, 7) < 0.5;
};

const outOfPlaySpot = (a: GameAction, spot: [number, number], hr: boolean, find?: Find): [number, number] | null => {
    const R = attacksRight(a.team, isFlipped(a.minute, hr));
    const r = seeded(a.id, 9);
    switch (a.type) {
        case 'corner': return [R ? 1040 : 10, spot[1] < 260 ? 70 + r * 80 : 370 + r * 80];  // over the byline
        case 'goal_kick': // over their own byline, wide of the goal (the posts are at 224–296)
            return [R ? 10 : 1040, goalKickTop(a, hr, find) ? 110 + r * 95 : 315 + r * 95];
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
        case 'goal_kick': return [attackX(R, 0.05), goalKickTop(a, hr, find) ? 222 : 298]; // own six-yard box, on the side it went out
        case 'keeper_release': return [attackX(R, 0.08 + r * 0.05), 225 + r2 * 70]; // in the keeper's hands
        case 'drop_ball': { // where play was stopped for the injury
            const origin = a.restartOf ? find?.(a.restartOf) : undefined;
            return origin ? ballFor(origin, hr) : [525, 260];
        }
        default: return null;
    }
};

/** For tests: a goal kick after a wide shot, where the shot ends, where the ball crosses the line and where it's placed. */
export const goalKickPath = (shot: GameAction, kick: GameAction, hr: boolean) => {
    const find: Find = id => (id === shot.id ? shot : undefined);
    const placed = setPieceSpot(kick, hr, find)!;
    return { shotEnd: ballFor(shot, hr), out: outOfPlaySpot(kick, placed, hr, find)!, placed };
};

function ballFor(a: GameAction, hr: boolean, find?: Find): [number, number] {
    const r = seeded(a.id), r2 = seeded(a.id, 7);
    const R = attacksRight(a.team, isFlipped(a.minute, hr));
    const y = 70 + r2 * 380;
    // Hit straight at goal: the kick itself flies to where the shot ends up
    if (a.type !== 'sweep' && a.next?.from && !a.next.header) return ballFor(a.next, hr);
    // Shot: into the keeper's arms, or over the byline (wide, pushed round the post or off a defender)
    const behind = a.parried || a.deflected;
    if ((a.from || a.spot) && a.type === 'shot_on_target' && !behind) return [attackX(R, 0.968), 234 + r * 52];
    if ((a.from || a.spot) && (a.type === 'shot_off_target' || a.type === 'shot_on_target')) return [R ? 1040 : 10, r < 0.5 ? 192 + r * 24 : 316 + r * 12];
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
        case 'solo_run': // where the run ends
            return runPoint(a, a.path?.length ?? 0, hr);
        case 'drop_ball': { // played back to a teammate
            const [sx, sy] = setPieceSpot(a, hr, find)!;
            return [clamp(sx - (R ? 1 : -1) * (60 + r * 60), 60, 990), clamp(sy + (r2 - 0.5) * 80, 60, 460)];
        }
        case 'sweep': // the keeper meets it outside the box
            return [attackX(R, 0.18 + r * 0.08), 150 + r2 * 220];
        case 'offside':
            return [attackX(R, 0.72 + r * 0.1), y];
        case 'yellow_card':
        case 'red_card':
            // Keeper, caught outside the box
            if (a.outOfBox) return [attackX(R, 0.17 + r * 0.06), 160 + r2 * 200];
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

/** A point on a solo run's path, on the pitch. */
const runPoint = (a: GameAction, k: number, hr: boolean): [number, number] => {
    const [d, l] = a.path![Math.min(k, a.path!.length - 1)];
    return [attackX(attacksRight(a.team, isFlipped(a.minute, hr)), d), 25 + 470 * l];
};

/** Where a shot in open play was hit from. */
const shotSpot = (a: GameAction, hr: boolean): [number, number] =>
    [attackX(attacksRight(a.team, isFlipped(a.minute, hr)), a.spot![0]), 25 + 470 * a.spot![1]];

// Where each slot stands and what it does comes from the team's formation (see utils/formations).

type PlayerDot = {
    key: string; side: Side; name: string; number: number; x: number; y: number;
    keeper: boolean; onBall: boolean; clash?: boolean; off: boolean;
    /** Walking out of the tunnel (slow, staggered). */ walk?: boolean;
    /** Bench on its feet during an altercation. */ up?: boolean;
    /** Handshake procession: where this player starts walking from (the end spot is x/y), and place in the file. */ proc?: { sx: number; sy: number; k: number }; card: 'yellow' | 'red' | null; note: string;
    /** Full time: winners celebrate, losers look beaten. `order` staggers the hops. */
    mood?: 'celebrate' | 'beaten' | 'leave' | 'mingle'; order?: number;
    /** Position: the job they're doing in the current shape, or their natural one on the bench. */
    pos?: string;
    /** In the team on the pitch (not on the bench): shows a name on wide screens, the position on small ones. */
    playing?: boolean;
    /** Jumping for a header: as a cross comes in, or right now. */
    heading?: 'cross' | 'now';
    /** Free kick: lined up in the wall, then jumping as it's taken. */
    wall?: 'set' | 'jump';
    /** Full time: shaking hands (or swapping shirts) with an opponent, applauding the fans, walking somewhere
     *  at an easy pace, or walking off to the tunnel (`exit`: how long it takes, after waiting `exitDelay`, in seconds). */
    swap?: 'hands' | 'shirt'; clap?: boolean; stroll?: boolean; exit?: number; exitDelay?: number;
    /** Substitution: how the player coming off takes it, shown over their head. */
    react?: string;
    /** Solo run: on the move with the ball, or just been left for dead. */
    running?: boolean; stumble?: boolean;
    /** Goal celebration: a knee slide, or the shirt off and swung round overhead. */
    cel?: 'slide' | 'shirt';
};

export type Finish = 'home' | 'away' | 'draw';
/** Where everyone is before kick-off (and at half-time, in the tunnel). */
type Pre = 'tunnel' | 'walkout' | 'lineup' | 'toss' | 'choice' | 'regroup' | 'stepforward' | 'handshake' | 'settle' | 'scuffle';

/** A restart being set up (taken = false) or just taken (taken = true). */
type SetPiece = { type: GameAction['type']; side: Side; taker: string; spot: [number, number]; taken: boolean;
    /** Corner: the attacking keeper is up for it. */
    keeperUp?: boolean;
    /** It leads to a header or shot: who heads it and where, whether that's happened yet, and whether the keeper gets it. */
    chance?: { header?: { side: Side; name: string; at: [number, number] }; done: boolean; saved: boolean };
};

/** A shot in open play: the ball reaches the shooter, then (`struck`) it's hit while they watch it go. */
type Shot = {
    /** Whoever plays the ball: the shooter, or the defender for a cross or back-pass into their own net. */
    side: Side; name: string; at: [number, number]; struck: boolean;
    header?: boolean;
    /** The keeper gets to it. */
    saved: boolean;
    /** The side whose goal it's heading for, and whether their keeper is caught off the line. */
    facing: Side; keeperOff: boolean;
    /** Deflected in: the defender in the way. */
    off?: { name: string; at: [number, number] };
    /** Back-pass: the attacker closing them down. */
    presser?: string;
};

/** A solo run: the star with the ball, and everyone they've gone past (or are about to). */
type Run = {
    side: Side; name: string; at: [number, number];
    beaten: { name: string; at: [number, number]; done: boolean }[];
    /** Whoever stops it, and where they come in from. */
    stopper?: { name: string; at: [number, number] };
};

/**
 * Full time, draw: everyone mingles in small groups spaced around the centre circle, leaving the
 * circle itself to the officials and the coaches. `k` interleaves the sides (even FLBK, odd DOM),
 * so each group mixes both, and nobody stands on top of anyone else.
 */
const DRAW_GROUPS = 8;
const drawSpot = (seed: string, k: number): [number, number] => {
    // Share out one FLBK + DOM pair at a time, so every group has both sides standing alternately
    // (sharing single players out by k % 8 put all the even, FLBK, k in the same groups)
    const pair = Math.floor(k / 2);
    const g = pair % DRAW_GROUPS, place = Math.floor(pair / DRAW_GROUPS) * 2 + (k % 2);
    const ga = (g / DRAW_GROUPS) * Math.PI * 2 + (seeded(seed, 40 + g) - 0.5) * 0.35;
    const gx = 525 + Math.cos(ga) * 250, gy = 260 + Math.sin(ga) * 150;
    // Six to a ring, evenly spaced so they never overlap; a big group gets a second, staggered ring
    const ring = Math.floor(place / 6);
    const a = (place % 6) * (Math.PI / 3) + ring * (Math.PI / 6) + seeded(seed, 80 + g) * Math.PI;
    const r = 25 + ring * 23;
    return [gx + Math.cos(a) * r, gy + Math.sin(a) * r];
};

/**
 * Places every squad member who has a spot: on the pitch, each side's shape slides toward the
 * ball and the player in the latest event goes to it; on the bench, unused subs then anyone who
 * has come off. Small jitter is seeded from the event id so it's stable between renders.
 */
const layoutPlayers = (
    lineups: Record<Side, Lineup>, ball: [number, number], rest: boolean, seedId: string,
    actor?: { side: Side; name: string; header?: boolean; partner?: { side: Side; name: string }; rival?: string; beaten?: boolean }, kicker?: Side,
    finish?: Finish, flipped = false, setPiece?: SetPiece,
    sub?: { side: Side; off: string; on: string; reaction?: GameAction['reaction']; done: boolean; waiting?: boolean },
    celebrate?: { side: Side; scorer: string; corner: [number, number]; style: Celebration; ownGoal?: { name: string; at: [number, number] } },
    carry?: [number, number],
    pre?: Pre,
    benchUp = false,
    walkSlow = false,
    benchIn = false,
    offside?: { side: Side; player: string; line: number },
    formations?: Record<Side, FormationName>,
    shot?: Shot,
    run?: Run
): PlayerDot[] => {
    const [bx, by] = ball;
    const yn = (by - 25) / 470;
    const seed = seedId;
    const dots: PlayerDot[] = [];

    for (const side of SIDES) {
        const L = lineups[side];
        const R = attacksRight(side, flipped);
        const bd = R ? (bx - 25) / 1000 : (1025 - bx) / 1000;
        const F = formations?.[side] ?? DEFAULT_FORMATION;
        const roleFor = (n: string): Role => (n === L.goalkeeper ? 'GK' : roleOf(F, L.slot[n]));
        const outfield = L.onPitch.filter(n => n !== L.goalkeeper);
        // Kick-off: a striker if there is one, else the most attacking player
        const kickoffTaker = KICKOFF_ORDER.map(r => outfield.find(n => roleFor(n) === r)).find(Boolean) ?? outfield[0];
        // Free-kick wall: the holding midfielder first, then the midfield, then the forwards
        const rank = (n: string) => { const k = WALL_ORDER.indexOf(roleFor(n)); return k < 0 ? 99 : k; };
        const wallers = [...outfield].filter(n => rank(n) < 99).sort((a, b) => rank(a) - rank(b) || (L.slot[a] ?? 0) - (L.slot[b] ?? 0));

        L.onPitch.forEach((name, i) => {
            const keeper = name === L.goalkeeper;
            const role = roleFor(name);
            const [d, lane] = spotOf(F, keeper ? 0 : (L.slot[name] ?? 6));
            // A team's right is the bottom of the screen when attacking right, the top when attacking left
            const l = R ? 1 - lane : lane;
            // At rest (kick-off, breaks) everyone stays in their own half
            let dd = rest ? Math.min(d * 0.75, 0.46) : d + (bd - 0.5) * (keeper ? 0.06 : 0.42);
            let ll = rest ? l : l + (yn - 0.5) * (keeper ? 0.15 : 0.3);
            if (!rest && !keeper) {
                dd += (seeded(seed + name) - 0.5) * 0.03;
                ll += (seeded(seed + name, 3) - 0.5) * 0.04;
            }
            // Full backs and wing-backs get forward: when their side is attacking, the one on the ball's
            // flank overlaps deep into the other half, hugging the touchline, and the far one pushes up less.
            // How adventurous they are changes from move to move. Defending, they drop a little deeper.
            if (!rest && !keeper && isWideBack(role)) {
                const push = bd - 0.5; // > 0: the ball is in the other half
                if (push > 0) {
                    const ballSide = Math.abs(yn - l) < 0.4;
                    const bold = 0.6 + seeded(seed + name, 21) * 0.8;
                    dd = Math.min(0.85, dd + push * (ballSide ? 1.1 : 0.5) * bold);
                    if (ballSide) ll = l < 0.5 ? Math.min(ll, 0.1) : Math.max(ll, 0.9);
                } else {
                    dd += push * 0.12;
                }
            }
            // Keepers come out of their box when play is up the other end, some further than others
            if (!rest && keeper) dd += clamp((bd - 0.52) / 0.33, 0, 1) * (0.06 + seeded(name, 31) * 0.14);
            dd = clamp(dd, .02, .97);
            ll = clamp(ll, .04, .96);
            // Before kick-off the kicking side's striker stands on the ball
            const takingKickoff = rest && side === kicker && name === kickoffTaker;
            const isActor = !!actor && ((actor.side === side && actor.name === name)
                || (actor.partner?.side === side && actor.partner?.name === name));
            const isTaker = !!setPiece && side === setPiece.side && name === setPiece.taker;
            // Penalty taker stays on the ball after the kick; other takers let it go once it's played
            const onBall = setPiece ? isTaker && (setPiece.type === 'penalty' || !setPiece.taken)
                : takingKickoff || (!rest && isActor);
            // Altercation: the two players square up chest to chest, touching
            const clash = !setPiece && isActor && !!actor?.partner;
            let wall = false;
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
                    // Taker at the flag; attackers (defenders stay out) and defenders crowd the box
                    if (isTaker) { x = sx + (SR ? 9 : -9); y = sy + (sy < 260 ? -9 : 9); }
                    else if (keeper && !attacking) { x = SR ? 1014 : 36; y = 255; }
                    else if (keeper && setPiece.keeperUp) { x = attackX(SR, 0.86 + r1 * 0.05); y = 200 + r2 * 120; }
                    else if (!keeper && (!attacking || !isDefender(role))) {
                        x = attackX(SR, 0.83 + r1 * 0.12);
                        y = 150 + 220 * r2;
                    }
                } else if (setPiece.type === 'throw_in') {
                    // Taker just outside the touchline, ball held overhead
                    if (isTaker) { x = sx; y = sy < 260 ? sy - 13 : sy + 13; }
                } else if (setPiece.type === 'free_kick' && (!setPiece.taken || depthFor(SR, sx) >= WALL_DEPTH)) {
                    // Within range the shape holds as the kick is taken: the wall jumps, the box waits for it
                    const { ux, uy, size } = wallFrom(SR, setPiece.spot);
                    const inRange = depthFor(SR, sx) >= WALL_DEPTH;
                    // Four in the wall (midfielders first, then forwards); five right on the edge of the box
                    const wallSize = Math.min(size, wallers.length);
                    const wallAt = !attacking && !keeper ? wallers.indexOf(name) : -1;
                    if (isTaker) { x = sx - ux * 20; y = sy - uy * 20 + 4; }
                    else if (inRange && wallAt >= 0 && wallAt < wallSize) {
                        // Wall ten yards off the ball, shoulder to shoulder, square across the line to goal
                        const k = wallAt - (wallSize - 1) / 2;
                        x = sx + ux * WALL_DIST - uy * k * WALL_GAP; y = sy + uy * WALL_DIST + ux * k * WALL_GAP;
                        wall = true;
                    } else if (inRange && keeper && !attacking) { x = SR ? 1015 : 35; y = clamp(sy, 220, 300); }
                    else if (inRange && !keeper && (!attacking || !isDefender(role))) {
                        x = attackX(SR, 0.84 + r1 * 0.11); y = 160 + 200 * r2;
                    } else if (!attacking && Math.hypot(x - sx, y - sy) < 90) {
                        // Opponents give ten yards
                        const a = Math.atan2(y - sy, x - sx);
                        x = sx + Math.cos(a) * 90; y = sy + Math.sin(a) * 90;
                    }
                } else if (setPiece.type === 'drop_ball' && !setPiece.taken) {
                    // The player it's dropped for stands at the ball; everyone else gives them room (4 m)
                    if (isTaker) { x = sx + (SR ? -12 : 12); y = sy + 4; }
                    else if (Math.hypot(x - sx, y - sy) < 50) {
                        const a = Math.atan2(y - sy, x - sx) || 1;
                        x = sx + Math.cos(a) * 50; y = sy + Math.sin(a) * 50;
                    }
                } else if ((setPiece.type === 'goal_kick' || setPiece.type === 'keeper_release') && !setPiece.taken) {
                    // Keeper behind the ball (or holding it); opponents wait outside the box
                    if (isTaker) { x = sx + (SR ? -16 : 16) * (setPiece.type === 'keeper_release' ? 0.4 : 1); y = sy + 4; }
                    else if (!attacking && !keeper) x = SR ? Math.max(x, 180) : Math.min(x, 870);
                }
            }
            // A chance from the set piece: one player attacks the cross, and the keeper gathers a save
            let heading: PlayerDot['heading'];
            let headsIt = false;
            const chance = setPiece?.chance;
            if (setPiece && chance) {
                const dir = attacksRight(setPiece.side, flipped) ? 1 : -1;
                if (chance.header && side === chance.header.side && name === chance.header.name) {
                    const [hx, hy] = chance.header.at;
                    x = hx - dir * (setPiece.taken ? 13 : 58); y = hy + (setPiece.taken ? 4 : hy < 260 ? 26 : -26);
                    if (setPiece.taken && !chance.done) { heading = 'cross'; headsIt = true; }
                }
                // Ball on its way to the keeper: a direct shot as it's struck, a header once it's made
                if (chance.saved && keeper && side !== setPiece.side && setPiece.taken && (chance.done || !chance.header)) { x = bx + dir * 8; y = by; }
            }
            if (!setPiece && isActor && actor?.header) heading = 'now';
            // Solo run: the star on the ball, each player they meet stands in the way, then is left behind
            let running = false, stumble = false;
            if (run) {
                const dir = attacksRight(run.side, flipped) ? 1 : -1;
                const met = side !== run.side ? run.beaten.find(b => b.name === name) : undefined;
                if (side === run.side && name === run.name) { x = run.at[0] - dir * 12; y = run.at[1] + 4; running = true; }
                else if (met) { [x, y] = met.at; running = true; stumble = met.done; }
                else if (side !== run.side && name === run.stopper?.name) { [x, y] = run.stopper.at; }
            }
            // Open play: the shooter stays where they hit it from, and the keeper gathers a save
            let shoots = false;
            if (shot) {
                const dir = attacksRight(otherSide(shot.facing), flipped) ? 1 : -1;
                const back = shot.side === shot.facing ? -dir : dir; // a defender plays it from the other side
                if (side === shot.side && name === shot.name) {
                    x = shot.at[0] - back * 13; y = shot.at[1] + 4; shoots = true;
                    if (shot.header && !shot.struck) heading = 'cross';
                } else if (shot.off && side === shot.facing && name === shot.off.name) {
                    [x, y] = shot.off.at;
                } else if (side !== shot.facing && name === shot.presser) {
                    x = shot.at[0] - dir * 46; y = shot.at[1] + 16;
                } else if (keeper && side === shot.facing) {
                    if (shot.struck && shot.saved) { x = clamp(bx + dir * 8, 38, 1012); y = clamp(by, 228, 292); }
                    else if (shot.keeperOff) { x = attackX(R, 0.1 + seeded(name, 31) * 0.06); y = 260 + (shot.at[1] < 260 ? 34 : -34); }
                }
            }
            // Keeper rushing out: the attacker arrives from the other side; if they win it, the keeper is left behind
            if (!setPiece && actor?.rival) {
                const dir = attacksRight(actor.side, flipped) ? 1 : -1;
                if (side !== actor.side && name === actor.rival) { x = bx + dir * (actor.beaten ? 14 : 30); y = by + (actor.beaten ? 4 : -10); }
                if (isActor && actor.beaten) { x = bx + dir * 34; y = by + 24; }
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
            } else if (pre === 'lineup' || pre === 'regroup' || pre === 'stepforward' || pre === 'handshake' || pre === 'settle' || pre === 'scuffle') {
                // Both teams form their own lines (FLBK left, DOM right). For the handshakes only DOM move:
                // they walk over and along the front of the FLBK line, passing and shaking every hand.
                if (side === 'home') { x = 525 - 44 - li * 24; y = 372; }
                else if (pre !== 'handshake' && pre !== 'settle' && pre !== 'scuffle') { x = 525 + 44 + li * 24; y = pre === 'stepforward' ? HS_ROW : 372; }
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
            let cel: PlayerDot['cel'];
            const n = L.onPitch.length;
            if (celebrate && side === celebrate.side && !keeper) {
                // Scorer runs off to celebrate (the corner flag, or over to the bench), teammates chase and pile in
                const [cx, cy] = celebrate.corner;
                const inX = cx > 525 ? -1 : 1, inY = cy < 260 ? 1 : -1;
                if (name === celebrate.scorer) {
                    x = cx; y = cy;
                    if (celebrate.style === 'slide' || celebrate.style === 'shirt') cel = celebrate.style;
                } else if (celebrate.style === 'bench') {
                    // in a ring on the pitch side of the scorer, facing the bench
                    const a = seeded(seed + name) * Math.PI, rr = 24 + seeded(seed + name, 2) * 50;
                    x = cx + Math.cos(a) * rr * 1.6; y = cy - Math.sin(a) * rr;
                } else {
                    const a = seeded(seed + name) * Math.PI / 2, rr = 26 + seeded(seed + name, 2) * 70;
                    x = cx + inX * Math.cos(a) * rr; y = cy + inY * Math.sin(a) * rr;
                }
                mood = 'celebrate';
            } else if (celebrate?.ownGoal && side !== celebrate.side && name === celebrate.ownGoal.name) {
                // Own goal: rooted to the spot
                [x, y] = celebrate.ownGoal.at;
                mood = 'beaten';
            } else if (celebrate && side !== celebrate.side) {
                // The side that conceded trudges back into shape
                x = attackX(R, Math.min(d * 0.75, 0.46)); y = 25 + 470 * l;
                mood = 'beaten';
            }
            if (finish === 'draw') {
                // Draw: no shape at all. Players drift into small mixed groups, FLBK and DOM alternating
                // around each, chatting and swapping handshakes. Spots change each match.
                [x, y] = drawSpot(seed, 2 * i + (side === 'away' ? 1 : 0));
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
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0, x, y, keeper, onBall: (onBall || headsIt || shoots || (running && !stumble && side === run?.side)) && !pre, running, stumble, cel, clash, heading,
                walk: walkSlow, proc, playing: true, pos: keeper ? 'GK' : positionLabel(F, L.slot[name]),
                off: false, card: yellow ? 'yellow' : null, note: yellow ? 'booked' : wall ? 'in the wall' : '', mood, order: i,
                wall: wall ? (setPiece?.taken ? 'jump' : 'set') : undefined,
            });
        });

        // Bench strip: unused subs first, then anyone who has come off
        const benchList = [...L.bench, ...L.off];
        benchList.forEach((name, i) => {
            const off = L.off.includes(name);
            const red = L.sentOff.has(name);
            let x = BENCH_X[side] + (i - (benchList.length - 1) / 2) * 24, y = BENCH_Y;
            // Altercation: the bench is up on its feet at the edge of the technical area
            // (and when a goal is celebrated with them)
            const mobbing = celebrate?.style === 'bench' && celebrate.side === side && !off && !red;
            const up = (benchUp || mobbing) && !off && !red;
            if (up) y = BENCH_Y - 24;
            // A goal celebrated with the bench: the subs pour out to the touchline and mob the scorer
            if (mobbing) {
                const [cx] = celebrate!.corner;
                const k = i - (L.bench.length - 1) / 2;
                x = cx + k * 15 + (seeded(seed + name, 7) - 0.5) * 8; y = 503 + (i % 2) * 11;
            }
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
                // Draw: both benches wander on and join the groups
                [x, y] = drawSpot(seed, 22 + 2 * i + (side === 'away' ? 1 : 0));
                mood = 'mingle';
            } else if (finish === side) {
                // Winners' bench runs on to join the huddle (outer ring)
                const angle = (i / benchList.length) * Math.PI * 2 + 0.3;
                x = attackX(R, 0.4) + Math.cos(angle) * 96; y = 260 + Math.sin(angle) * 96;
                mood = 'celebrate';
            }
            if (mobbing && !mood) mood = 'celebrate';
            dots.push({
                key: `${side}:${name}`, side, name, number: L.number[name] ?? 0, x, y, pos: profileOf(name)?.positions[0],
                keeper: false, onBall: false, off: off && !mood,
                card: red ? 'red' : (L.yellows[name] ?? 0) > 0 ? 'yellow' : null,
                note: red ? 'sent off' : off ? 'substituted' : 'on the bench',
                mood, order, up, walk: benchIn || (walkSlow && !finish),
            });
        });
    }

    // Substitution: the player coming off walks to the touchline at halfway and slaps hands with the sub
    // waiting there; then the sub runs on to take their place and they go and sit on the bench. How they
    // take it shows over their head (and the angry ones go the long way, past the coach).
    if (sub) {
        const dir = sub.side === 'home' ? -1 : 1;
        const icon = { applauded: '👏', angry: '😠', hurt: '🤕', fine: '🤝' }[sub.reaction ?? 'fine'];
        for (const d of dots) {
            if (d.side !== sub.side) continue;
            // Waiting for the ball to go dead: the sub stands ready at halfway, the player plays on
            if (sub.waiting) {
                if (d.name === sub.on) { d.x = 525 + dir * 10; d.y = 504; d.note = 'waiting to come on'; }
                continue;
            }
            if (d.name === sub.off) {
                if (!sub.done) { d.x = 525 + dir * 24; d.y = 492; d.onBall = false; d.stroll = true; }
                d.react = icon;
                if (sub.done && sub.reaction === 'angry') { d.x = AREA_X[sub.side] + dir * 30; d.y = BENCH_Y - 22; }
            }
            if (d.name === sub.on) {
                if (!sub.done) { d.x = 525 + dir * 10; d.y = 504; }
                d.note = 'coming on';
            }
        }
    }

    // Offside: the picture has to match the call. Defenders (not the keeper) hold a line no deeper than
    // the offside line, the deepest of them right on it; the flagged attacker is clearly beyond it and
    // every teammate is onside. The free-kick taker stays on the ball where the offence happened.
    if (offside) {
        const dir = attacksRight(offside.side, flipped) ? 1 : -1;
        const beyond = (x: number) => (x - offside.line) * dir; // > 0: nearer the goal being attacked
        const onField = (d: PlayerDot) => !d.off && d.y < PITCH_H && !(setPiece && d.key === `${setPiece.side}:${setPiece.taker}`);
        const defenders = dots.filter(d => d.side !== offside.side && !d.keeper && onField(d));
        for (const d of defenders) if (beyond(d.x) > 0) d.x = offside.line - dir * (8 + seeded(seed + d.name, 13) * 22);
        const deepest = defenders.reduce<PlayerDot | undefined>((a, b) => (!a || beyond(b.x) > beyond(a.x) ? b : a), undefined);
        if (deepest) deepest.x = offside.line;
        for (const d of dots) {
            if (d.side !== offside.side || !onField(d)) continue;
            if (d.name === offside.player) {
                if (beyond(d.x) < OFFSIDE_GAP - 10) d.x = offside.line + dir * OFFSIDE_GAP;
                // Free kick being set up where they were caught: they step aside, still beyond the line
                if (setPiece && Math.abs(d.y - by) < 34 && Math.abs(d.x - bx) < 40) d.y = by + (by > 380 ? -40 : 40);
            }
            else if (!d.keeper && beyond(d.x) > -10) d.x = offside.line - dir * (12 + seeded(seed + d.name, 14) * 24);
        }
    }

    // Between events nobody is named, so the nearest outfield player goes to the ball.
    // Dribbling (carry = direction of travel): the side heading that way has it, the carrier runs
    // just behind the ball, and the nearest opponent comes across to press.
    // (not after a shot from a set piece: that ball is in the keeper's arms, the net or the stands)
    if (!rest && !shot && !run && !setPiece?.chance && !dots.some(d => d.onBall)) {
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

const Pitch: React.FC<PitchProps> = ({ state }) => {
    const status = getMatchStatus(state);
    const resting = status === 'ht' || status === 'ft' || status === 'pre' || status === 'toss';
    const secondHalf = state.gameTime > 45;
    const hr = state.homeRightFirst;
    // FLBK attacking left right now (toss + half-time switch)
    const flipped = isFlipped(state.gameTime, hr);
    const halfStart = secondHalf ? 46 : 0;

    // Outbursts (moods, team talks) don't move the ball or stop play, so play is followed without them
    // (a booking for over-celebrating is shown during the celebration, not as a stop in play)
    const playActions = useMemo(() => state.actions.filter(a => a.type !== 'outburst' && a.type !== 'tactics' && !a.celebrating), [state.actions]);
    // Each side's shape right now
    const formations = useMemo(() => ({ home: formationOf(state.actions, 'home'), away: formationOf(state.actions, 'away') }), [state.actions]);
    const last = playActions[playActions.length - 1];
    const stoppage = state.pendingStoppage;
    const find = useMemo<Find>(() => {
        const byId = new Map(state.actions.map(a => [a.id, a]));
        return (id: string) => byId.get(id);
    }, [state.actions]);
    const pending = stoppage && setPieceSpot(stoppage, hr, find) ? stoppage : null;
    // Shot in open play: first the ball comes to whoever's hitting it, then it's struck (and may go to VAR)
    const shotStop = stoppage?.spot ? stoppage : null;
    const windUp = !!shotStop && !shotStop.struck;
    const varCheck = stoppage?.varCheck && !windUp ? stoppage : null;
    // Solo run being shown: the ball moves on one player every SOLO_STEP_MS
    const runStop = stoppage?.type === 'solo_run' ? stoppage : null;
    const [runStep, setRunStep] = useState<{ id: string; k: number } | null>(null);
    useEffect(() => {
        if (!runStop) return;
        const id = runStop.id;
        const timers = (runStop.beat ?? []).map((_, i) => setTimeout(() => setRunStep({ id, k: i + 1 }), SOLO_STEP_MS * (i + 1)));
        return () => timers.forEach(clearTimeout);
    }, [runStop]);
    const runK = runStop ? (runStep?.id === runStop.id ? runStep.k : 0) : 0;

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
    // Free kick with a wall: the referee gets the vanishing spray out (see SPRAY_MS)
    const sprayId = pending && freeKickHasWall(pending, state.actions, hr) ? pending.id : null;
    const [sprayAt, setSprayAt] = useState<{ id: string; step: 'walk' | 'line' | 'clear' } | null>(null);
    useEffect(() => {
        if (!sprayId) return;
        const timers = (['walk', 'line', 'clear'] as const).map(step =>
            setTimeout(() => setSprayAt({ id: sprayId, step }), SPRAY_MS[step]));
        return () => timers.forEach(clearTimeout);
    }, [sprayId]);
    const sprayStep = !sprayId ? null : sprayAt?.id === sprayId ? sprayAt.step : 'arc';
    const outSpot = pending && placedId !== pending.id ? outOfPlaySpot(pending, setPieceSpot(pending, hr, find)!, hr, find) : null;
    const pendingSub = stoppage?.replacementPlayer
        ? { side: stoppage.team, off: stoppage.player, on: stoppage.replacementPlayer, reaction: stoppage.reaction, done: false } : undefined;

    // Events of the current half, newest last
    const events = useMemo<TrailPoint[]>(() => {
        if (resting) return [];
        return playActions
            .filter(a => (secondHalf ? a.minute > 45 : a.minute <= 45))
            .slice(-TRAIL_LEN)
            .map(a => {
                const [x, y] = ballFor(a, hr, find);
                return { id: a.id, x, y, team: a.team, minute: a.minute, goal: isGoal(a) };
            });
    }, [playActions, secondHalf, resting, find, hr]);

    const lastEvent = events[events.length - 1];
    // An event at minute m is shown once the clock reads m + 1; every minute after that the ball moves on
    const driftSteps = resting ? 0 : Math.max(0, state.gameTime - (lastEvent ? lastEvent.minute + 1 : halfStart));
    // The latest event is still what's being shown: play hasn't moved on, and nobody's lining up a shot
    const onLast = driftSteps === 0 && !shotStop && !runStop;
    const anchor = lastEvent?.id ?? `kickoff-${halfStart}`;
    // After a goal play restarts from the centre spot
    const driftFrom: [number, number] = !lastEvent || lastEvent.goal ? CENTER : [lastEvent.x, lastEvent.y];

    // Goal just scored: celebrate while play is held, then line up for the kick-off
    const lastIsGoal = !!lastEvent?.goal && last?.id === lastEvent.id && onLast;
    const celebrating = lastIsGoal && state.stoppageDone && !state.kickoffSetup;
    const goalRestart = lastIsGoal && !celebrating;

    // The corner or free kick that the latest shot came from
    const shotFrom = driftSteps === 0 && !lastIsGoal && !stoppage && last?.from
        ? playActions.findLast(a => a.next?.id === last.id) ?? null : null;
    // A restart being set up, or just taken and not yet played on from
    const spAction = pending
        ?? (onLast && !lastIsGoal && last && setPieceSpot(last, hr, find) && last.id === lastEvent?.id ? last : null)
        // ...and while a header or shot from it plays out, everyone holds their place
        ?? shotFrom;
    const chance = spAction?.next?.from ? spAction.next : undefined;
    const setPiece: SetPiece | undefined = spAction
        ? {
            type: spAction.type, side: spAction.team, taker: spAction.player, spot: setPieceSpot(spAction, hr, find)!, taken: !pending, keeperUp: spAction.keeperUp,
            chance: chance && {
                header: chance.header ? { side: chance.ownGoal ? otherSide(chance.team) : chance.team, name: chance.player, at: ballFor(spAction, hr, find) } : undefined,
                done: last?.id === chance.id, saved: chance.type === 'shot_on_target',
            },
        }
        : undefined;

    // The foam starts to fade as soon as the kick is taken
    const foam = useMemo(() => {
        if (resting) return null;
        const fk = sprayId ? pending : playActions.findLast(a => a.type === 'free_kick');
        if (!fk || (fk.minute > 45) !== secondHalf || state.gameTime - fk.minute > FOAM_MINUTES
            || !freeKickHasWall(fk, state.actions, hr)) return null;
        const right = attacksRight(fk.team, isFlipped(fk.minute, hr));
        return { id: fk.id, puffs: foamPuffs(fk.id, right, setPieceSpot(fk, hr, find)!) };
    }, [resting, sprayId, pending, playActions, secondHalf, state.gameTime, state.actions, hr, find]);
    const foamFading = !!foam && foam.id !== sprayId;

    // Full time: the referee has the match ball, tucked under the arm
    const driftAt = driftSteps > 0 ? driftBall(driftFrom, anchor, driftSteps, state.possessionHome, flipped) : null;
    const ball: [number, number] =
        status === 'ft' ? FT_BALL
        : runStop ? runPoint(runStop, runK, hr)
        : shotStop && windUp ? shotSpot(shotStop, hr)
        : outSpot ? outSpot
        : pending ? setPieceSpot(pending, hr, find)!
        : varCheck ? ballFor(varCheck, hr)
        : goalRestart ? CENTER
        : driftAt ? driftAt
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
            a?.path?.slice(0, -1).forEach((_, k) => {
                const [x, y] = runPoint(a, k, hr);
                pts.push({ ...p, id: `${p.id}-run${k}`, x, y, team: null, goal: false });
            });
            if (a?.spot) {
                const [x, y] = shotSpot(a, hr);
                pts.push({ ...p, id: `${p.id}-shot`, x, y, team: null, goal: false });
            }
            pts.push(p);
            const more = i < events.length - 1 || driftSteps > 0 || !!shotStop;
            if (p.goal && more) pts.push({ ...p, id: `${p.id}-restart`, x: CENTER[0], y: CENTER[1], team: null, goal: false });
        });
        if (runStop) {
            if (driftAt) pts.push({ id: `drift-${state.gameTime}`, x: driftAt[0], y: driftAt[1], team: null, minute: state.gameTime, goal: false });
            for (let k = 0; k <= runK; k++) {
                const [x, y] = runPoint(runStop, k, hr);
                pts.push({ id: k === (runStop.path?.length ?? 1) - 1 ? runStop.id : `${runStop.id}-run${k}`, x, y, team: null, minute: runStop.minute, goal: false });
            }
        } else if (shotStop) {
            if (driftAt) pts.push({ id: `drift-${state.gameTime}`, x: driftAt[0], y: driftAt[1], team: null, minute: state.gameTime, goal: false });
            const [x, y] = shotSpot(shotStop, hr);
            pts.push({ id: `${shotStop.id}-shot`, x, y, team: null, minute: shotStop.minute, goal: false });
            if (!windUp) pts.push({ id: shotStop.id, x: ball[0], y: ball[1], team: null, minute: shotStop.minute, goal: false });
        } else if (pending) pts.push({ id: `${pending.id}-spot`, x: ball[0], y: ball[1], team: null, minute: pending.minute, goal: false });
        else if (driftSteps > 0) pts.push({ id: `drift-${state.gameTime}`, x: ball[0], y: ball[1], team: null, minute: state.gameTime, goal: false });
        return pts.slice(-TRAIL_LEN);
        // ball is derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [events, state.actions, resting, halfStart, driftSteps, pending, shotStop, runStop, runK, ball[0], ball[1], state.gameTime]);

    // How the ball got here from the previous point: long balls and big restarts are lofted (the ball
    // rises and its shadow stays on the grass); shorter moves in open play are dribbled
    const prevPt = trail[trail.length - 2];
    const mdx = prevPt ? ball[0] - prevPt.x : 0, mdy = prevPt ? ball[1] - prevPt.y : 0;
    const moveLen = Math.hypot(mdx, mdy);
    const lofted = !!prevPt && !outSpot && !runStop && (moveLen > 280 || (windUp && !!shotStop?.header && moveLen > 60)
        || (!!setPiece?.taken && !setPiece.chance?.done && (setPiece.type === 'corner' || setPiece.type === 'goal_kick' || !!setPiece.chance)));
    const carry: [number, number] | undefined = driftSteps > 0 && !lofted && moveLen > 8 && !stoppage
        ? [mdx / moveLen, mdy / moveLen] : undefined;
    const moveKey = `${trail[trail.length - 1]?.id ?? 'start'}-${ball[0]}-${ball[1]}`;

    // The player named in the latest event is on the ball until play moves on
    // (a shot: whoever hit it, until play moves on from the result)
    const shotAct = shotStop ?? (onLast && !pending && last?.spot && last.id === lastEvent?.id && !goalRestart ? last : null);
    const shot: Shot | undefined = shotAct ? (() => {
        const at = shotSpot(shotAct, hr), facing = otherSide(shotAct.team);
        const [nx, ny] = ballFor(shotAct, hr, find);
        const deflected = shotAct.ownGoal === 'deflection';
        const own = !!shotAct.ownGoal && !deflected;
        return {
            side: own ? facing : shotAct.team, name: deflected ? shotAct.assist! : shotAct.player, at, struck: !windUp,
            header: shotAct.header, saved: shotAct.type === 'shot_on_target', facing,
            keeperOff: shotAct.ownGoal === 'backpass' || shotAct.spot![0] < 0.7,
            presser: shotAct.ownGoal === 'backpass' ? shotAct.assist : undefined,
            off: deflected ? { name: shotAct.player, at: [at[0] + (nx - at[0]) * 0.4, at[1] + (ny - at[1]) * 0.4] } : undefined,
        };
    })() : undefined;
    // (a solo run: the star, and everyone they've met, while it's on and as it ends)
    const runAct = runStop ?? (onLast && last?.type === 'solo_run' && last.id === lastEvent?.id ? last : null);
    const run: Run | undefined = runAct ? (() => {
        const done = runStop ? runK : (runAct.beat?.length ?? 0);
        const dir = attacksRight(runAct.team, isFlipped(runAct.minute, hr)) ? 1 : -1;
        const end = runPoint(runAct, runAct.path!.length, hr);
        return {
            side: runAct.team, name: runAct.player, at: ball,
            beaten: (runAct.beat ?? []).map((name, j) => {
                // Met between one jink and the next, on the side the star goes round
                const [ax, ay] = runPoint(runAct, j, hr), [bx2, by2] = runPoint(runAct, j + 1, hr);
                return { name, done: j < done, at: [(ax + bx2) / 2 + (j < done ? -dir * 10 : dir * 6), (ay + by2) / 2 + (by2 > ay ? -18 : 18)] as [number, number] };
            }),
            // The one who stops it closes in during the run, and makes the challenge at the end
            stopper: runAct.opponent ? { name: runAct.opponent, at: runStop ? [end[0] + dir * 70, end[1] + 20] : [end[0] + dir * 12, end[1] - 8] } : undefined,
        };
    })() : undefined;
    const actor = !setPiece && !shot && !run && onLast && lastEvent && last && last.id === lastEvent.id
        ? {
            side: last.team, name: last.player, header: last.header,
            ...(last.type === 'sweep' ? { rival: last.opponent, beaten: last.beaten } : {}),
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
    const waitingSub = state.subsWaiting.find(w => w.replacementPlayer);
    // Substitution: waiting for a stoppage, being set up, or just made (the sub runs on, the player goes to the bench)
    const subShown = pendingSub ?? (onLast && last?.replacementPlayer && last.id === lastEvent?.id && state.stoppageDone
        ? { side: last.team, off: last.player, on: last.replacementPlayer, reaction: last.reaction, done: true }
        : waitingSub && !pre && !finish ? { side: waitingSub.team, off: waitingSub.player, on: waitingSub.replacementPlayer!, done: false, waiting: true } : undefined);
    const benchUp = driftSteps === 0 && (last?.type === 'altercation' || last?.type === 'coach_clash') && last.id === lastEvent?.id && state.stoppageDone;

    // The goal lights up in the scorer's colour through the celebration and kick-off reset (~5 s)
    const goalGlow = lastIsGoal && state.stoppageDone && lastEvent && last
        ? { end: (lastEvent.x > 525 ? 'right' : 'left') as 'left' | 'right', team: last.team } : null;
    // Which net the ball is in (it bulges while the goal is celebrated)
    const netHit: 'left' | 'right' | null = celebrating && lastEvent ? (lastEvent.x > 525 ? 'right' : 'left') : null;

    const celebration = celebrating && last && lastEvent ? (() => {
        const style: Celebration = last.celebration ?? 'corner';
        const flag: [number, number] = [lastEvent.x > 525 ? 1000 : 50, lastEvent.y < 260 ? 50 : 470];
        // Bench: to the touchline by their coach. Knee slide: skids to a stop short of the flag.
        const corner: [number, number] = style === 'bench' ? [AREA_X[last.team], 480]
            : style === 'slide' ? [flag[0] + (flag[0] > 525 ? -120 : 120), flag[1] + (flag[1] < 260 ? 46 : -46)] : flag;
        return { side: last.team, scorer: last.player, corner, style,
        // Own goal: the attacker who forced it leads the celebrations
        ...(last.ownGoal ? {
            scorer: last.assist ?? '',
            ownGoal: { name: last.player, at: shot?.off?.at ?? (last.spot ? shotSpot(last, hr) : [lastEvent.x > 525 ? 960 : 90, 250] as [number, number]) },
        } : {}),
        };
    })() : undefined;
    // Shirt off: the referee comes over with a card (a red if it's their second)
    const shirtCard: 'yellow' | 'red' | null = celebration?.style === 'shirt' && last
        ? (state.actions.filter(a => a.type === 'yellow_card' && a.team === last.team && a.player === last.player).length >= 2 ? 'red' : 'yellow') : null;

    // Offside: the flagged attacker was caught beyond the second-last defender (the keeper being the last).
    // The line is drawn level with the deepest outfield defender, a clear gap behind the attacker, while
    // the flag is up and the free kick is set up; the players are placed around it (see layoutPlayers).
    const flagUp = onLast && last?.type === 'offside' && last.id === lastEvent?.id;
    const offsideAction = pending?.type === 'free_kick' && pending.restartOf ? find(pending.restartOf) : flagUp ? last : undefined;
    const offsideLine = offsideAction?.type === 'offside'
        ? ballFor(offsideAction, hr)[0] - (attacksRight(offsideAction.team, isFlipped(offsideAction.minute, hr)) ? 1 : -1) * OFFSIDE_GAP
        : null;
    const offside = offsideAction && offsideLine !== null
        ? { side: offsideAction.team, player: offsideAction.player, line: offsideLine } : undefined;

    const moods = useMemo(() => buildMoods(state.players, state.actions, state.gameTime), [state.players, state.actions, state.gameTime]);
    // Final whistle of a draw: who squares up, who walks off alone, which coach skips the handshake
    const ftScene = useMemo(() => (finish ? fullTimeScene(moods) : null), [finish, moods]);
    // Win or lose: the full-time scene plays out in steps (see FT_STEPS)
    const ftKey = finish ? `${finish}-${state.actions.length}` : null;
    const [ftAt, setFtAt] = useState<{ key: string; step: FtStep } | null>(null);
    useEffect(() => {
        if (!ftKey) return;
        const timers = (Object.keys(FT_STEPS) as (keyof typeof FT_STEPS)[]).map(step => setTimeout(() => setFtAt({ key: ftKey, step }), FT_STEPS[step]));
        return () => timers.forEach(clearTimeout);
    }, [ftKey]);
    const ftStep: FtStep | null = !ftKey ? null : ftAt?.key === ftKey ? ftAt.step : 'huddle';
    const ftAt_ = ftStep ? FT_ORDER.indexOf(ftStep) : -1;
    // Before kick-off: a hothead who won't shake hands
    const snub = useMemo(() => handshakeSnub(state.players, state.actions), [state.players, state.actions]);
    const snubbing = pre === 'handshake' || pre === 'settle' || pre === 'scuffle' ? snub?.snub ?? null : null;
    // ...and it kicks off: the two square up between the lines while the referee steps in
    const scuffle = pre === 'scuffle' ? snub : null;

    const dots = useMemo(() => {
        const lineups = {
            home: buildLineup(state.players, state.actions, 'home'),
            away: buildLineup(state.players, state.actions, 'away'),
        };
        // At full time the layout seed comes from the match's last event, so each final whistle looks different
        // (a shot keeps the same one from before it's hit until after, so nobody else shuffles about)
        const layoutSeed = finish ? `ft-${state.actions[state.actions.length - 1]?.id ?? ''}` : `${run ? runAct!.id : shot ? shotAct!.id : shotFrom?.id ?? anchor}-${shot || run ? 0 : driftSteps}`;
        const placed = layoutPlayers(lineups, ball, !setPiece && (resting || atKickoff), layoutSeed, actor, kicker, finish, flipped, setPiece, subShown, celebration, carry, pre, benchUp, walkSlow, inDressingRoom, offside, formations, shot, run);
        if (ftScene) {
            const byKey = new Map(placed.map(d => [d.key, d]));
            // Hotheads: chest to chest inside the circle of groups, clear of the officials at the centre
            ftScene.pairs.forEach(([homeKey, awayKey], i) => {
                const [px, py] = (finish === 'draw' ? FT_CLASH_SPOTS : FT_RESULT_CLASH_SPOTS)[i];
                const h = byKey.get(homeKey), a = byKey.get(awayKey);
                if (!h || !a) return;
                h.x = px - 10; h.y = py; a.x = px + 10; a.y = py;
                h.clash = a.clash = true; h.mood = a.mood = undefined; h.off = a.off = false;
                h.card = ftScene.cards[homeKey] ?? h.card; a.card = ftScene.cards[awayKey] ?? a.card;
            });
            // Loners: straight down the tunnel on their own, one after another
            ftScene.loners.forEach((k, i) => {
                const d = byKey.get(k);
                if (!d) return;
                d.x = 525 + (d.side === 'home' ? -1 : 1) * (18 + (i % 3) * 8); d.y = 640;
                d.mood = 'leave'; d.order = i; d.off = false;
            });
        }
        // Win or lose: the full-time scene, step by step (see FT_STEPS)
        if (ftStep && finish) {
            const losing: Side = finish === 'home' ? 'away' : finish === 'away' ? 'home' : 'away';
            const loners = new Set(ftScene?.loners ?? []);
            const fighting = new Set(ftScene?.pairs.flat() ?? []);
            const team = (side: Side) => placed.filter(d => d.side === side && d.note !== 'sent off' && !loners.has(d.key));
            const onField = (side: Side) => team(side).filter(d => d.playing && !fighting.has(d.key))
                .sort((a, b) => seeded(layoutSeed + a.key, 81) - seeded(layoutSeed + b.key, 81));
            // Off to the tunnel, nearest first, each a moment after the last; returns when the last one's in
            // start: when the first may set off; notBefore: when the first may reach the mouth.
            // Returns when the last one reaches it. (Seconds from the start of the step that sends them.)
            const walkOff = (side: Side, start = 0, notBefore = 0) => {
                let at = notBefore - WALK_OFF_GAP, left = start;
                team(side).map(d => ({ d, dist: Math.hypot(d.x - TUNNEL_MOUTH[0], d.y - TUNNEL_MOUTH[1]) }))
                    .sort((a, b) => a.dist - b.dist)
                    .forEach(({ d, dist }) => {
                        const walk = (dist + TUNNEL_IN - TUNNEL_MOUTH[1]) / WALK_SPEED;
                        // reach the tunnel mouth no sooner than WALK_OFF_GAP after the one in front
                        // nobody sets off before the one in front (so nobody walks through a team-mate who's waiting)
                        left = Math.max(left, at + WALK_OFF_GAP - dist / WALK_SPEED);
                        at = left + dist / WALK_SPEED;
                        d.exitDelay = left; d.exit = walk;
                        d.x = TUNNEL_MOUTH[0] + (seeded(layoutSeed + d.key, 86) - 0.5) * 10; d.y = TUNNEL_IN;
                        d.mood = undefined; d.off = false; d.stroll = false; d.clap = false; d.swap = undefined; d.clash = false;
                    });
                return at;
            };
            if (finish === 'draw') {
                // A draw: the mixed groups break up, FLBK go off first and DOM follow once they're in
                const fansToOff = (FT_STEPS.winnersOff - FT_STEPS.fans) / 1000;
                const lastHome = ftAt_ >= 2 ? walkOff('home') : 0;
                if (ftAt_ >= 3) walkOff('away', 0, lastHome + WALK_OFF_GAP - fansToOff);
            } else {
                const R = attacksRight(losing, flipped);
                const benchAt = (d: PlayerDot, n: number) => { d.x = BENCH_X[d.side] + ((d.order ?? 11) - 11 - (n - 1) / 2) * 24; d.y = BENCH_Y; };
                if (ftAt_ <= 1) {
                    // The losers stay where they are, heads down (their bench stays sat)
                    const lb = team(losing).filter(d => !d.playing);
                    lb.forEach(d => { benchAt(d, lb.length); d.mood = undefined; d.off = false; });
                }
                if (ftAt_ === 0) {
                    onField(losing).forEach(d => {
                        d.x = 525 + (R ? -1 : 1) * (50 + seeded(layoutSeed + d.key, 82) * 230); d.y = 70 + seeded(layoutSeed + d.key, 83) * 370;
                        d.mood = 'beaten';
                    });
                }
                // (from here on each step starts from where the last one left them, so the walk-off order is right)
                if (ftAt_ >= 1) {
                    // Handshakes wherever people find each other: loose pairs dotted round the middle of the pitch
                    // (a handshake, a hug or a swap of shirts). A couple from the losing side are still down on
                    // the grass, and the winners left over embrace each other.
                    const w = onField(finish), l = onField(losing);
                    const down = l.slice(0, Math.min(2, Math.max(0, l.length - 3)));
                    const ls = l.slice(down.length), n = Math.min(w.length, ls.length);
                    // A jittered 4 x 3 grid over the middle third, cells shuffled per match, so nobody's in a line
                    const cells = Array.from({ length: 12 }, (_, c) => c)
                        .sort((a, b) => seeded(layoutSeed + 'cell' + a, 87) - seeded(layoutSeed + 'cell' + b, 87));
                    const spot = (c: number, k: string): [number, number] => [
                        330 + (c % 4) * 130 + (seeded(layoutSeed + k, 88) - 0.5) * 60,
                        95 + Math.floor(c / 4) * 165 + (seeded(layoutSeed + k, 89) - 0.5) * 70,
                    ];
                    const pairUp = (a: PlayerDot, b: PlayerDot, [px, py]: [number, number], k: string) => {
                        const t = (seeded(layoutSeed + k, 90) - 0.5) * 1.4, dx = Math.cos(t) * 9, dy = Math.sin(t) * 9;
                        a.x = px - dx; a.y = py - dy; b.x = px + dx; b.y = py + dy;
                        [a, b].forEach(d => { d.mood = undefined; d.off = false; d.stroll = true; d.clap = false; });
                    };
                    for (let i = 0; i < n; i++) {
                        pairUp(w[i], ls[i], spot(cells[i], w[i].key), w[i].key);
                        w[i].swap = ls[i].swap = i < SHIRT_SWAPS ? 'shirt' : 'hands';
                    }
                    // Left-over winners: arms round each other in twos (or join the nearest pair)
                    const extra = w.slice(n);
                    for (let i = 0; i < extra.length; i += 2) {
                        const at = spot(cells[n + i / 2] ?? cells[i], extra[i].key);
                        if (extra[i + 1]) { pairUp(extra[i], extra[i + 1], at, extra[i].key); extra[i].mood = extra[i + 1].mood = 'celebrate'; }
                        else { extra[i].x = at[0]; extra[i].y = at[1]; extra[i].mood = 'celebrate'; extra[i].stroll = true; }
                    }
                    // Still down where they fell at the whistle (as in the huddle step)
                    down.forEach(d => {
                        d.x = 525 + (R ? -1 : 1) * (50 + seeded(layoutSeed + d.key, 82) * 230); d.y = 70 + seeded(layoutSeed + d.key, 83) * 370;
                        d.mood = 'beaten'; d.stroll = true;
                    });
                }
                if (ftAt_ >= 2) {
                    // The winners go over to the main stand and applaud the fans
                    const fans = team(finish);
                    fans.forEach((d, i) => {
                        const t = fans.length > 1 ? i / (fans.length - 1) : 0.5;
                        // a loose crowd in front of the stand, not a row: some right up by the hoardings, some hanging back
                        d.x = 200 + t * 650 + (seeded(layoutSeed + d.key, 84) - 0.5) * 70;
                        d.y = 50 + seeded(layoutSeed + d.key, 85) * 75;
                        d.mood = undefined; d.clap = true; d.stroll = true; d.off = false; d.walk = false; d.clash = false; d.swap = undefined;
                    });
                }
                // The losers wait for the winners to stroll clear of halfway (STROLL_S), so nobody walks through anybody;
                // the winners then follow once the last loser is in (times here are from the start of the fans step)
                const fansToOff = (FT_STEPS.winnersOff - FT_STEPS.fans) / 1000;
                const lastLoser = ftAt_ >= 2 ? walkOff(losing, STROLL_S) : 0;
                if (ftAt_ >= 3) walkOff(finish, 0, lastLoser + WALK_OFF_GAP - fansToOff);
            }
        }
        // Handshakes: the snub steps back out of the line (a DOM player just walks past glaring)
        const snubDot = snubbing ? placed.find(d => d.key === snubbing) : undefined;
        if (snubDot?.side === 'home' && !scuffle) snubDot.y -= 16;
        if (scuffle) {
            const pair = [scuffle.snub, scuffle.rival].map(k => placed.find(d => d.key === k));
            const h = pair.find(d => d?.side === 'home'), a = pair.find(d => d?.side === 'away');
            if (h && a) { h.x = 513; h.y = 336; a.x = 537; a.y = 336; h.clash = a.clash = true; }
        }
        return placed;
        // ball and actor are derived from the listed values
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state.players, state.actions, ball[0], ball[1], resting, atKickoff, anchor, driftSteps, kicker, finish, flipped, setPiece?.type, setPiece?.side, setPiece?.taker, setPiece?.taken, setPiece?.chance?.done, chance?.id, shotFrom?.id, subShown?.off, subShown?.done, subShown && "waiting" in subShown, celebrating, carry?.[0], carry?.[1], pre, benchUp, walkSlow, inDressingRoom, offside?.line, offside?.player, formations, ftScene, snubbing, scuffle, ftStep, shotAct?.id, windUp, runAct?.id, runK]);

    // Referee: trails play from a few yards off the ball, comes in to show cards,
    // stands by the box for penalties, and waits by the centre circle at kick-off and the breaks
    const ref = useMemo(() => {
        const justHappened = onLast && lastEvent && last && last.id === lastEvent.id ? last : undefined;
        if (pre === 'tunnel') return { x: 525, y: 640, card: null };
        if (pre === 'walkout') return { x: 525, y: 296, card: null };   // leads the teams out
        if (pre === 'scuffle') return { x: 525, y: 308, card: null }; // between them
        if (pre === 'lineup' || pre === 'regroup' || pre === 'stepforward' || pre === 'handshake' || pre === 'settle') return { x: 525, y: 330, card: null }; // above the lines, out of DOM's path
        if (pre === 'toss' || pre === 'choice') return { x: 525, y: 238, card: null }; // with the captains
        // After the whistle: off to a scuffle with a card, if there is one
        const ftCard = ftScene?.pairs.findIndex(([h, a]) => ftScene.cards[h] || ftScene.cards[a]) ?? -1;
        if (status === 'ft' && ftScene && ftCard >= 0) {
            const [px, py] = (finish === 'draw' ? FT_CLASH_SPOTS : FT_RESULT_CLASH_SPOTS)[ftCard];
            const [h, a] = ftScene.pairs[ftCard];
            return { x: px, y: py + 30, card: ftScene.cards[h] === 'red' || ftScene.cards[a] === 'red' ? 'red' as const : 'yellow' as const };
        }
        if (status === 'ft' && ftAt_ >= OFFICIALS_OFF) return { x: 525, y: TUNNEL_IN, card: null }; // last off, after both teams
        if (status === 'ft') return { x: FT_REF[0], y: FT_REF[1], card: null }; // officials meet off to one side, clear of the teams
        if (status === 'ht') return inDressingRoom ? { x: 525, y: 640, card: null } : { x: 600, y: 336, card: null };
        if (celebrating && celebration && shirtCard) {
            const [cx, cy] = celebration.corner;
            return { x: cx + (cx > 525 ? -34 : 34), y: cy + (cy < 260 ? 30 : -30), card: shirtCard };
        }
        if (celebrating) return { x: 560, y: 330, card: null };
        if (varPhase === 'check') return { x: clamp(ball[0] + (ball[0] > 525 ? -90 : 90), 60, 990), y: 330, card: null }; // listening in
        if (varPhase === 'review') return { x: MONITOR[0] + 24, y: MONITOR[1] + 2, card: null };                           // at the monitor
        if (varPhase === 'decision') return { x: MONITOR[0], y: 440, card: null };                                          // back on, signalling
        if (resting || atKickoff) return { x: 600, y: 336, card: null };
        // Drop ball: the referee drops it right by the player
        if (setPiece?.type === 'drop_ball' && !setPiece.taken) return { x: setPiece.spot[0] + 10, y: setPiece.spot[1] - 12, card: null };
        if (setPiece?.type === 'penalty') {
            const R = attacksRight(setPiece.side, flipped);
            return { x: penaltySpot(R)[0] + (R ? -70 : 70), y: 350, card: null };
        }
        if (sprayStep && setPiece) {
            const [sx, sy] = setPiece.spot;
            const { ux, uy, size } = wallFrom(attacksRight(setPiece.side, flipped), setPiece.spot);
            const end = sprayEnd(ux, sy), half = ((size - 1) / 2) * WALL_GAP + 13;
            // `out` yards toward goal from the ball, `across` along the wall
            const at = (out: number, across: number) => ({ x: sx + ux * out - uy * across * end, y: sy + uy * out + ux * across * end, card: null });
            if (sprayStep === 'arc') return at(36, 0);
            if (sprayStep === 'walk') return at(SPRAY_LINE_DIST - 15, -half);
            if (sprayStep === 'line') return at(SPRAY_LINE_DIST - 15, half);
            return at(40, half + 45); // whistle in hand, out of the way of the kick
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
    }, [status, pre, inDressingRoom, resting, atKickoff, celebrating, varPhase, sprayStep, setPiece?.type, setPiece?.side, setPiece?.taken, flipped, onLast, lastEvent?.id, last?.id, ftScene, ftAt_, ball[0], ball[1], anchor, state.playerYellowCards]);

    // Linesmen: one on each touchline, each running the line for one half and keeping up with play.
    // The one nearest an offside raises the flag.
    // Where the ball went out for the restart being set up (marked until it's taken); the linesman flags it
    // Full time: the referee takes the match ball off with them
    const officialsOff = status === 'ft' && ftAt_ >= OFFICIALS_OFF;
    const outMark = pending ? outOfPlaySpot(pending, setPieceSpot(pending, hr, find)!, hr, find) : null;
    const outFlag = !!outSpot;

    const linesmen = [
        { key: 'ar-top', x: pre === 'tunnel' ? 540 : pre === 'walkout' ? 567 : pre ? 828 : status === 'ft' ? (ftAt_ >= OFFICIALS_OFF ? 510 : FT_REF[0] - 35) : resting || atKickoff ? 770 : clamp(ball[0], 560, 1010), y: pre === 'tunnel' ? 640 : pre === 'walkout' ? 300 : pre ? 372 : status === 'ft' ? (ftAt_ >= OFFICIALS_OFF ? TUNNEL_IN : 300) : 13, flag: (flagUp || outFlag) && ball[0] >= 525 },
        { key: 'ar-bottom', x: pre === 'tunnel' ? 510 : pre === 'walkout' ? 483 : pre ? 222 : status === 'ft' ? (ftAt_ >= OFFICIALS_OFF ? 540 : FT_REF[0] + 35) : resting || atKickoff ? 280 : clamp(ball[0], 40, 490), y: pre === 'tunnel' ? 640 : pre === 'walkout' ? 300 : pre ? 372 : status === 'ft' ? (ftAt_ >= OFFICIALS_OFF ? TUNNEL_IN : 300) : 507, flag: (flagUp || outFlag) && ball[0] < 525 },
    ];

    // Moods: replayed from the events, like the lineups. Shown while the match is on.
    const showMoods = !pre && !finish && (status === 'live' || status === 'paused');
    // Names under the players, left off where they'd overlap
    const names = useMemo(() => {
        const short = { home: shortNames(rosterFor(state.players, 'home')), away: shortNames(rosterFor(state.players, 'away')) };
        const label = (d: PlayerDot) => short[d.side][d.name] ?? surname(d.name);
        const playing = dots.filter(d => d.playing);
        const visible = visibleNames(playing.map(d => ({ key: d.key, x: d.x, y: d.y, label: label(d), onBall: d.onBall })));
        return new Map(playing.filter(d => visible.has(d.key)).map(d => [d.key, label(d)]));
    }, [dots, state.players]);
    // What just happened (outbursts included), while play hasn't moved on from it
    const latest = state.actions[state.actions.length - 1];
    // (a coach's own outburst first, then the play event, then a player's outburst)
    const playFresh = onLast && last && last.id === lastEvent?.id ? last : undefined;
    const fresh = (latest?.type === 'outburst' && latest.player === 'coach') || (latest?.type === 'tactics' && latest.reason !== 'start') ? latest
        : playFresh ?? (latest?.type === 'outburst' ? latest : undefined);

    // Speech bubble for the latest outburst, shown for a few seconds
    const lastOutburst = useMemo(() => {
        for (let i = state.actions.length - 1; i >= 0; i--) {
            const a = state.actions[i];
            if (a.type === 'outburst') return a.outburst === 'teamtalk' ? undefined : a;
        }
        return undefined;
    }, [state.actions]);
    const [bubbleDone, setBubbleDone] = useState<string | null>(null);
    useEffect(() => {
        if (!lastOutburst) return;
        const id = lastOutburst.id;
        const t = setTimeout(() => setBubbleDone(id), 3200);
        return () => clearTimeout(t);
    }, [lastOutburst]);
    const outburst = showMoods && lastOutburst && bubbleDone !== lastOutburst.id ? lastOutburst : undefined;

    // Coaches: in the technical area beside their bench. Calm coaches sit, stressed ones pace, they shout
    // instructions, argue with the fourth official, celebrate goals and slump when they concede.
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
    type CoachDot = { side: Side; x: number; y: number; cheer: boolean; leave: boolean; clash?: boolean; stroll?: boolean; exit?: number; exitDelay?: number; stance?: CoachStance; say?: string | null };
    const coaches: CoachDot[] = SIDES.map(side => {
        if (coachClash) return { side, x: 525 + (side === 'home' ? -9 : 9), y: 524, cheer: false, leave: false, clash: true };
        if (coachCard(side) === 'red' && !finish) return { side, x: 525 + (side === 'home' ? -30 : 30), y: 640, cheer: false, leave: true };
        // Draw: the coaches meet near the centre and shake hands
        // Draw: the coaches meet near the centre and shake hands, unless one of them is too wound up
        if (finish === 'draw' && ftScene?.coachRefuses === side) return { side, x: 525 + (side === 'home' ? -30 : 30), y: 640, cheer: false, leave: true };
        // Full time: the winning coach runs on to the huddle too, the losing coach heads down the tunnel
        // (out in front of the team applauding the fans, then at the back of the file going off)
        if (finish && ftAt_ >= 0) {
            // Last of their team off: after the last player has reached the tunnel mouth
            const lastIn = Math.max(0, ...dots.filter(d => d.side === side && d.exit !== undefined)
                .map(d => (d.exitDelay ?? 0) + d.exit! - (TUNNEL_IN - TUNNEL_MOUTH[1]) / WALK_SPEED));
            const drawSpot_: [number, number] = [525 + (side === 'home' ? -11 : 11), 350];
            const from: [number, number] = finish === 'draw' ? drawSpot_ : finish === side ? [525, 104] : [AREA_X[side], COACH_Y];
            const dist = Math.hypot(from[0] - TUNNEL_MOUTH[0], from[1] - TUNNEL_MOUTH[1]);
            const off: CoachDot = { side, x: TUNNEL_MOUTH[0], y: TUNNEL_IN, cheer: false, leave: true,
                exit: (dist + TUNNEL_IN - TUNNEL_MOUTH[1]) / WALK_SPEED, exitDelay: Math.max(0, lastIn + WALK_OFF_GAP - dist / WALK_SPEED) };
            if (finish === 'draw') {
                // each coach follows their team off (FLBK go first)
                if (ftAt_ >= (side === 'home' ? 2 : 3)) return off;
                return { side, x: drawSpot_[0], y: drawSpot_[1], cheer: false, leave: false };
            }
            if (finish === side) {
                if (ftAt_ >= 3) return off;
                if (ftAt_ === 2) return { side, x: 525, y: 104, cheer: true, leave: false, stroll: true };
            } else {
                if (ftAt_ >= 2) return off;
                return { side, x: AREA_X[side], y: COACH_Y, cheer: false, leave: false, stance: 'dejected' };
            }
        }
        if (finish === side) return { side, x: attackX(attacksRight(side, flipped), 0.4), y: 260, cheer: true, leave: false };
        if (finish) return { side, x: 525 + (side === 'home' ? -30 : 30), y: 640, cheer: false, leave: true };
        if (inDressingRoom) return { side, x: 525 + (side === 'home' ? -40 : 40), y: 640, cheer: false, leave: false };
        const cx = AREA_X[side], dir = side === 'home' ? 1 : -1;
        if (benchUp) return { side, x: cx, y: COACH_Y, cheer: false, leave: false, stance: 'stand' };
        // Goal celebrated at the bench: the coach comes to the touchline to meet the scorer
        if (celebration?.style === 'bench' && celebration.side === side) return { side, x: cx, y: COACH_Y - 12, cheer: true, leave: false, stance: 'celebrate' };
        if (!showMoods) return { side, x: cx, y: COACH_Y, cheer: goalFor === side, leave: false, stance: 'stand' };
        const feeling = moods.coaches[side];
        const stance = coachStance(feeling, fresh);
        const jitter = (seeded(anchor, side === 'home' ? 21 : 22) - 0.5) * 30;
        // Bubble: their own outburst gets the main bubble; otherwise a line for a strong reaction to what just happened
        const say = fresh && !(outburst && outburst.player === 'coach' && outburst.team === side)
            ? stanceSpeech(stance, `${fresh.id}-${side}`) : null;
        const at = (x: number, y: number, cheer = false): CoachDot => ({ side, x, y, cheer, leave: false, stance, say });
        switch (stance) {
            case 'sit': return at(cx - dir * 30, COACH_Y + 2);                            // settled, at the bench end
            case 'pace': return at(cx, COACH_Y);                                          // walks the box (CSS)
            case 'shout': return at(clamp(ball[0], cx - 36, cx + 36), COACH_Y - 2);               // at the touchline edge, toward play
            case 'argue': return at(cx + dir * 36, COACH_Y - 2);                                  // at the fourth official's end
            case 'dejected': return at(cx + jitter * 0.5, COACH_Y + 2);
            case 'celebrate':
                return at(cx, COACH_Y, true);
            default: return at(cx + jitter, COACH_Y);
        }
    });

    // Where an outburst's speaker is, for the bubble
    const bubble = (() => {
        if (!outburst) return null;
        const text = speechFor(outburst);
        if (!text) return null;
        if (outburst.player === 'coach') {
            const c = coaches.find(k => k.side === outburst.team);
            return c && !c.leave ? { x: c.x, y: c.y, text, side: outburst.team } : null;
        }
        const d = dots.find(k => k.key === `${outburst.team}:${outburst.player}`);
        return d ? { x: d.x, y: d.y, text, side: outburst.team } : null;
    })();

    return (
        <div className="pitch-box">
            {/* Which way each side is attacking, and its shape right now (flashes when the coach changes it):
                above the pitch, so it never covers a player */}
            <div className="pitch-ends">
                {(['left', 'right'] as const).map(end => {
                    const side: Side = (end === 'left') === homeRight ? 'home' : 'away';
                    return (
                        <div key={end} className={`end-tag ${end}`}>
                            <span className={`dir-pill ${side}`}>{end === 'left' ? `${TEAMS[side].code} →` : `← ${TEAMS[side].code}`}</span>
                            <span key={formations[side]} className="formation-tag">{formations[side]}</span>
                        </div>
                    );
                })}
            </div>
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
                {/* Pitch surface: a raised slab of sunlit turf on a dark surround, lit from the top left,
                    so the turf, the lines, the goals and the corner flags all cast shadows down and right */}
                <defs>
                    <linearGradient id="pt-stripe-shade" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#062512" stopOpacity=".45" />
                        <stop offset="1" stopColor="#062512" stopOpacity="0" />
                    </linearGradient>
                    {/* Mowing stripes: each light stripe catches the sun on its left edge and shades the next one */}
                    <pattern id="pt-mow" width="200" height={PITCH_H} patternUnits="userSpaceOnUse" x="25">
                        <rect width="100" height={PITCH_H} fill="var(--turf)" />
                        <rect x="100" width="100" height={PITCH_H} fill="var(--turf-2)" />
                        <rect width="2" height={PITCH_H} fill="#f2ffd8" opacity=".22" />
                        <rect x="100" width="14" height={PITCH_H} fill="url(#pt-stripe-shade)" />
                    </pattern>
                    <linearGradient id="pt-sun" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#fff6c8" stopOpacity=".28" />
                        <stop offset=".45" stopColor="#fff6c8" stopOpacity="0" />
                        <stop offset="1" stopColor="#002010" stopOpacity=".35" />
                    </linearGradient>
                    <filter id="pt-slab" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="9" /></filter>
                    {/* Lines: a crisp shadow straight under them plus a soft one, so they sit on top of the grass */}
                    <filter id="pt-line" x="-5%" y="-5%" width="110%" height="115%">
                        <feDropShadow dx="2" dy="4" stdDeviation="0" floodColor="#1d6b35" floodOpacity=".95" />
                        <feDropShadow dx="4" dy="7" stdDeviation="3" floodColor="#062512" floodOpacity=".35" />
                    </filter>
                    <filter id="pt-drop" x="-80%" y="-80%" width="260%" height="260%">
                        <feDropShadow dx="7" dy="9" stdDeviation="3.5" floodColor="#062512" floodOpacity=".55" />
                    </filter>
                    <filter id="pt-soft" x="-10%" y="-10%" width="120%" height="140%">
                        <feDropShadow dx="3" dy="4" stdDeviation="1.2" floodColor="#062512" floodOpacity=".7" />
                        <feDropShadow dx="6" dy="9" stdDeviation="5" floodColor="#000" floodOpacity=".35" />
                    </filter>
                    <filter id="pt-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.3" /></filter>
                    {/* Net mesh: a fine square knot, soft enough that the grass shows through */}
                    <pattern id="net" width="4" height="4" patternUnits="userSpaceOnUse">
                        <path d="M0 0 H4 M0 0 V4" stroke="#fff" strokeOpacity=".45" strokeWidth=".55" />
                    </pattern>
                    <linearGradient id="net-shade-left" x1="1" x2="0" y1="0" y2="0">
                        <stop offset="0" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".4" />
                    </linearGradient>
                    <linearGradient id="net-shade-right" x1="0" x2="1" y1="0" y2="0">
                        <stop offset="0" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".4" />
                    </linearGradient>
                </defs>
                <rect width={W} height={PITCH_H} fill="var(--surround)" />
                <rect x="26" y="30" width="1018" height="488" rx="22" fill="#000" opacity=".8" filter="url(#pt-slab)" />
                <rect x="20" y="25" width="1018" height="488" rx="20" fill="#0f3d1d" />
                <rect x="18" y="20" width="1018" height="488" rx="19" fill="#165027" />
                <rect x="16" y="16" width="1018" height="488" rx="18" fill="#1f6a35" />
                <rect x="25" y="25" width="1000" height="470" rx="14" fill="url(#pt-mow)" />
                <rect x="25" y="25" width="1000" height="470" rx="14" fill="url(#pt-sun)" />
                <path d="M17 486 L17 34 Q17 17 34 17 L1016 17" fill="none" stroke="#e8ffd0" strokeOpacity=".5" strokeWidth="2" />

                <g fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" filter="url(#pt-line)">
                    <rect x="25" y="25" width="1000" height="470" rx="14" />
                    <line x1="525" y1="25" x2="525" y2="495" />
                    <circle cx="525" cy="260" r="70" />
                    <rect x="25" y="130" width="125" height="260" rx="8" />
                    <rect x="900" y="130" width="125" height="260" rx="8" />
                    <rect x="25" y="205" width="45" height="110" rx="6" />
                    <rect x="980" y="205" width="45" height="110" rx="6" />
                    <path d="M150 210 A70 70 0 0 1 150 310" />
                    <path d="M900 210 A70 70 0 0 0 900 310" />
                    {/* Corner arcs */}
                    <path d="M25 47 A22 22 0 0 0 47 25" />
                    <path d="M1003 25 A22 22 0 0 0 1025 47" />
                    <path d="M25 473 A22 22 0 0 1 47 495" />
                    <path d="M1003 495 A22 22 0 0 1 1025 473" />
                </g>
                <g fill="#fff" filter="url(#pt-line)">
                    <circle cx="525" cy="260" r="7" />
                    <circle cx={penaltySpot(false)[0]} cy="260" r="6" />
                    <circle cx={penaltySpot(true)[0]} cy="260" r="6" />
                </g>

                {/* Goals: posts on the goal line, the net running back into the surround; the net bulges when
                    the ball goes in and glows in the scorer's colour */}
                {(['left', 'right'] as const).map(end => {
                    // Top-down: the crossbar on the goal line, the net sagging back to a narrower back bar
                    const m = end === 'left' ? -1 : 1, gx = end === 'left' ? 25 : 1025, bx = gx + m * 19, sag = bx + m * 3;
                    const net = `M${gx} 224 L${bx} 231 Q${sag} 260 ${bx} 289 L${gx} 296 Z`;
                    const sides = `M${gx} 224 L${bx} 231 Q${sag} 260 ${bx} 289 L${gx} 296`;
                    return (
                        <g key={end} className={`goal ${end}${netHit === end ? ' hit' : ''}${goalGlow?.end === end ? ` glow ${goalGlow.team}` : ''}`} filter="url(#pt-drop)">
                            <path d={net} fill={`url(#net-shade-${end})`} />
                            <path className="net" d={net} fill="url(#net)" />
                            <path className="net-tint" d={net} />
                            <path className="frame" d={sides} fill="none" stroke="#dfe7e2" strokeOpacity=".85" strokeWidth="1.2" strokeLinejoin="round" />
                            <line className="post" x1={gx} y1="224" x2={gx} y2="296" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
                            <circle className="post" cx={gx} cy="224" r="3" fill="#fff" />
                            <circle className="post" cx={gx} cy="296" r="3" fill="#fff" />
                        </g>
                    );
                })}

                {/* Corner flags: standing up, each casting its shadow along the grass */}
                {[[25, 25], [1025, 25], [25, 495], [1025, 495]].map(([fx, fy]) => {
                    const m = fx < 525 ? 1 : -1;
                    const pennant = `M${m} -26 Q${8 * m} -28.5 ${15 * m} -22 Q${8 * m} -16.5 ${m} -16 Z`;
                    return (
                        // Scaled to fit: the far touchline is only 25 px from the top of the frame
                        <g key={`${fx}-${fy}`} className="corner-flag" transform={`translate(${fx}, ${fy}) scale(.8)`} aria-hidden="true">
                            <g transform="matrix(1 0 -0.6 -0.35 0 0)" fill="#062512" opacity=".5" filter="url(#pt-blur)">
                                <rect x="-1.2" y="-26" width="2.4" height="26" />
                                <path d={`M0 -26 Q${7 * m} -28 ${14 * m} -22 Q${7 * m} -17 0 -16 Z`} />
                            </g>
                            <ellipse rx="4" ry="1.8" fill="#062512" opacity=".55" />
                            <rect x="-1.3" y="-26" width="2.6" height="26" rx="1.3" fill="#fff" />
                            <rect x=".2" y="-26" width="1.1" height="26" fill="#000" opacity=".2" />
                            <path d={pennant} fill="var(--flash)" />
                            <path d={`M${m} -26 Q${8 * m} -28.5 ${15 * m} -22 Q${8 * m} -24 ${m} -22 Z`} fill="#fff" opacity=".4" />
                            <circle cy="-27" r="2" fill="#fff" />
                        </g>
                    );
                })}

                {/* Bench strip with possession in the middle */}
                <rect x="0" y={PITCH_H} width={W} height={H - PITCH_H} fill="rgba(0,0,0,.25)" />
                <text className="bench-label" x={BENCH_X.home} y="533" textAnchor="middle">FLBK bench · {subsLeft(state.homeSubsUsed)}</text>
                <text className="bench-label" x={BENCH_X.away} y="533" textAnchor="middle">DOM bench · {subsLeft(state.awaySubsUsed)}</text>
                {SIDES.map(side => (
                    <rect key={`area-${side}`} className={`tech-area ${side}`} x={AREA_X[side] - 48} y="521" width="96" height="58" rx="3" />
                ))}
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

                {/* Vanishing spray: the arc round the ball and the line the wall has to stay behind */}
                {foam && (
                    <g key={foam.id} className={`foam${foamFading ? ' fading' : ''}`} aria-hidden="true">
                        {foam.puffs.map((p, i) => (
                            <circle key={i} cx={p.x} cy={p.y} r={p.r} style={{ animationDelay: `${p.at}ms` }} />
                        ))}
                    </g>
                )}

                {/* Players, on the pitch and on the bench. Keyed by name so they glide between spots. */}
                <g>
                    {dots.map(d => {
                        const f = showMoods ? moods.players[moodKey(d.side, d.name)] : undefined;
                        const emo = ftScene?.emoji[d.key] ?? (snubbing === d.key || scuffle?.rival === d.key ? 'aggressive' : null) ?? (f?.emotion && !d.mood ? f.emotion : null);
                        return (
                        <g key={d.key}
                            className={`player ${d.side}${d.keeper ? ' keeper' : ''}${d.keeper && showMoods && !inOwnBox(attacksRight(d.side, flipped), d.x, d.y) ? ' out' : ''}${d.onBall ? ' on-ball' : ''}${d.clash ? ' clash' : ''}${d.up ? ' up' : ''}${d.off ? ' off' : ''}${d.card ? ` card-${d.card}` : ''}${d.mood ? ` ${d.mood}` : ''}${d.heading ? ` heading-${d.heading}` : ''}${d.wall ? ` wall wall-${d.wall}` : ''}${d.running ? ' running' : ''}${d.stumble ? ' stumble' : ''}${d.cel ? ` cel-${d.cel}` : ''}${d.clap ? ' clap' : ''}${d.stroll ? ' stroll' : ''}${d.exit !== undefined ? ' leave' : ''}`}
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
                                // Full time: an easy walk into place, or off in single file at a steady pace
                                ...(d.exit !== undefined ? { transition: walkOffTransition(d.exit, d.exitDelay) }
                                    : d.stroll ? { transition: 'transform 2.6s ease-in-out' } : {}),
                            }}>
                            <title>{`${d.number} ${d.name} (${d.pos ? `${d.pos}, ` : ''}${TEAMS[d.side].code}${d.note ? `, ${d.note}` : ''}${emo ? `, ${EMOTION_LABEL[emo]}` : ''})`}</title>
                            <ellipse className="shadow" cx="2" cy="9" rx="10" ry="4" />
                            {/* Inner group so celebration hops don't fight the position transform */}
                            <g className="body" style={d.mood === 'celebrate' ? { animationDelay: `${(d.order ?? 0) >= 11 ? 4.5 + ((d.order ?? 11) - 11) * 0.35 : 1.2 + (d.order ?? 0) * 0.07}s` } : undefined}>
                                <circle r="10" />
                                <text>{d.number}</text>
                                {showMoods && d.pos && <text className={`pos${d.playing ? ' field' : ''}`} y="17">{d.pos}</text>}
                                {showMoods && names.has(d.key) && <text className="nm" y="18">{names.get(d.key)}</text>}
                                <rect className="card" x="5" y="-17" width="7" height="10" rx="1" />
                                {d.cel === 'shirt' && <text className="shirt-off" y="-16">👕</text>}
                                {d.swap && <text className="ft-icon" y="-15">{d.swap === 'shirt' ? '👕' : '🤝'}</text>}
                                {d.clap && <text className="ft-icon" y="-15">👏</text>}
                                {d.react && <text className="ft-icon react" y="-15">{d.react}</text>}
                                {emo && <text className={`emo emo-${emo}${d.playing ? '' : ' bench'}`} x={d.playing ? -11 : -8} y={d.playing ? -17 : -14}>{EMOTION_ICON[emo]}</text>}
                            </g>
                        </g>
                        );
                    })}
                </g>

                {coaches.map(c => {
                    const name = coachOf(state.actions, c.side);
                    const icon = c.stance ? COACH_STANCE_ICON[c.stance] : undefined;
                    return (
                        <g key={`coach-${c.side}`} className={`coach ${c.side}${c.stance ? ` ${c.stance}` : ''}${c.cheer ? ' cheer' : ''}${c.leave ? ' leave' : ''}${c.clash ? ' clash' : ''}${c.stroll ? ' stroll' : ''}${coachCard(c.side) === 'yellow' ? ' card-yellow' : ''}`}
                            style={{ transform: `translate(${c.x}px, ${c.y}px)`, ...(c.exit !== undefined ? { transition: walkOffTransition(c.exit, c.exitDelay) } : {}) }}>
                            <title>{`${name ? `${name}, ` : ''}${TEAMS[c.side].name} coach${c.stance ? `, ${COACH_STANCE_LABEL[c.stance]}` : ''}${showMoods ? ` (stress ${Math.round(moods.coaches[c.side].mood.stress)})` : ''}`}</title>
                            <ellipse className="shadow" cx="2" cy="8" rx="9" ry="3.5" />
                            <g className="body">
                                <circle r="9" />
                                <text>C</text>
                                {/* First name only: a full one would run into the bench */}
                                {showMoods && name && <text className="pos" y="16">{name.split(' ')[0]}</text>}
                                <rect className="card" x="5" y="-16" width="7" height="10" rx="1" />
                                {icon && <text className="emo" x="-11" y="-16">{icon}</text>}
                            </g>
                            {c.say && (
                                <g className="bubble coach-say" transform="translate(0, -32)">
                                    <rect x={-(c.say.length * 3.3 + 8)} y="-16" width={c.say.length * 6.6 + 16} height="18" rx="9" />
                                    <text y="-7">{c.say}</text>
                                </g>
                            )}
                        </g>
                    );
                })}

                {/* Outburst: what the player or coach said */}
                {bubble && (() => {
                    const w = bubble.text.length * 6.6 + 18;
                    const bx = clamp(bubble.x, w / 2 + 4, W - w / 2 - 4);
                    const below = bubble.y < 60;
                    const by = below ? bubble.y + 40 : bubble.y - 36;
                    return (
                        <g key={outburst?.id} className={`bubble shout-bubble ${bubble.side}`} transform={`translate(${bx}, ${by})`} role="status">
                            <path d={below ? `M${bubble.x - bx - 5} -14 L${bubble.x - bx} -24 L${bubble.x - bx + 5} -14 Z` : `M${bubble.x - bx - 5} 4 L${bubble.x - bx} 12 L${bubble.x - bx + 5} 4 Z`} />
                            <rect x={-w / 2} y="-16" width={w} height="21" rx="10" />
                            <text y="-5">{bubble.text}</text>
                        </g>
                    );
                })()}

                {linesmen.map(a => (
                    <g key={a.key} className={`linesman${a.flag ? ' flag-up' : ''}`} style={{ transform: `translate(${a.x}px, ${a.y}px)`, ...(snap ? { transition: 'none' } : officialsOff ? { transition: 'transform 5s linear' } : {}) }}>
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

                <g className={`ref${varPhase ? ` var-${varPhase}` : ''}${sprayStep === 'line' ? ' spraying' : ''}`} style={{ transform: `translate(${ref.x}px, ${ref.y}px)`, ...(snap ? { transition: 'none' } : officialsOff ? { transition: 'transform 5s linear' } : {}) }}>
                    <title>{sprayStep && sprayStep !== 'clear' ? 'Referee: marking the free kick with vanishing spray' : 'Referee'}</title>
                    {/* Decision: draws the TV rectangle in the air */}
                    {varPhase === 'decision' && <rect className="tv-sign" x="-14" y="-34" width="28" height="18" rx="2" />}
                    {varPhase === 'check' && <circle className="earpiece" cx="9" cy="-7" r="3" />}
                    <ellipse className="shadow" cx="2" cy="8" rx="9" ry="3.5" />
                    <circle r="9" />
                    <text>R</text>
                    {sprayStep && sprayStep !== 'clear' && (
                        <g className="spray-can">
                            <rect x="8" y="-5" width="5" height="10" rx="1.2" />
                            <rect className="cap" x="9" y="-8" width="3" height="3" />
                        </g>
                    )}
                    {ref.card && <rect className={`ref-card ${ref.card}`} x="6" y="-24" width="8" height="12" rx="1" />}
                </g>

                <g className={`ball${lofted ? ' lofted' : ''}${runStop ? ' running' : ''}${officialsOff ? ' officials-off' : ''}`}
                    style={{ transform: officialsOff ? `translate(${ref.x + 16}px, ${ref.y + 14}px)` : `translate(${ball[0]}px, ${ball[1]}px)` }}>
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
                    <span className="tk-team">{last.ownGoal ? 'Goal for ' : ''}{TEAMS[last.team].name}</span>
                    <strong className={`tk-big${last.ownGoal ? ' tk-long' : ''}`}>{last.ownGoal ? 'Own goal' : 'Goal'}</strong>
                    <span className="tk-who">{surname(last.player)} <small>{last.minute}&apos;{last.type === 'penalty' ? ' · pen' : last.ownGoal ? ' · og' : ''}</small></span>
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
                    <div className="toss-label">{TEAMS[state.tossWinner].code} win the toss</div>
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
