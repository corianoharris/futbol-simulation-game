import type { GameAction } from '../types/game';
import { Position, formationOf, positionOf } from './formations';
import { Side, otherSide } from './gameUtils';
import { buildLineup } from './lineup';

/**
 * Players who can pick the ball up and take on the whole defence on their own. Add or remove names
 * here (they must match the squad lists in squads.ts).
 */
export const STARS = ['Maradona', 'Coriano', 'Messi', 'Pelé', 'Ronaldinho', 'Cristiano Ronaldo', 'Barry Sanders'];
export const isStar = (name: string) => STARS.includes(name);

/** How often solo runs happen: never, now and then (one or two a match), or lots. */
export type SoloRuns = 'off' | 'on' | 'lots';
export const SOLO_RUN_WEIGHT: Record<SoloRuns, number> = { off: 0, on: 10, lots: 30 };

/** Solo run: how long it takes to beat each player, in ms. */
export const SOLO_STEP_MS = 520;

/** How many players a run goes past, out of 100 runs: mostly one to three, seven once in a blue moon. */
const BEATEN_ODDS = [0, 32, 26, 19, 11, 7, 3.5, 1.5];
/** Who comes to meet the run: defenders and holding midfielders most. */
const CHALLENGES: Record<Position, number> = { GK: 0, CB: 4, RB: 3, LB: 3, DM: 3, CM: 2, AM: 1, RW: 0.6, LW: 0.6, ST: 0.4 };
/** Each player beaten is this far further up the pitch (0–1, along it). */
const STEP = 0.06;

export type RunEnd = 'goal' | 'shot_on_target' | 'shot_off_target' | 'fouled' | 'tackled' | 'pass';

/** How it ends: the more players beaten, the more likely it ends in a goal. */
export const runEndOdds = (beaten: number): Record<RunEnd, number> => ({
    goal: 0.1 + beaten * 0.05, shot_on_target: 0.15, shot_off_target: 0.12, fouled: 0.2, tackled: 0.25, pass: 0.15,
});

type Rand = () => number;
const pick = <T,>(list: T[], weight: (t: T) => number, rand: Rand): T | undefined => {
    const ws = list.map(weight);
    let r = rand() * ws.reduce((a, b) => a + b, 0);
    return list.find((_, i) => (r -= ws[i]) < 0) ?? list[list.length - 1];
};

/**
 * A star player runs at the defence: who they go past (in order), the path of the ball (where they
 * start, then where they are after beating each one: depth up the pitch for `side`, then across it), how
 * it ends, and who stops them if somebody does. Shots and goals end close enough to score from.
 */
export const planSoloRun = (
    players: string[], actions: GameAction[], side: Side, star: string, minute: number, id: string, rand: Rand = Math.random
): GameAction | null => {
    const theirs = buildLineup(players, actions, otherSide(side));
    const shape = formationOf(actions, otherSide(side));
    const pool = theirs.onPitch.filter(n => n !== theirs.goalkeeper).map(name => ({ name, w: CHALLENGES[positionOf(shape, theirs.slot[name])] }));
    const want = pick(BEATEN_ODDS.map((_, n) => n), n => BEATEN_ODDS[n], rand)!;
    const beat: string[] = [];
    while (beat.length < Math.min(want, pool.length - 1)) {
        const next = pick(pool.filter(p => !beat.includes(p.name)), p => p.w, rand);
        if (!next) break;
        beat.push(next.name);
    }
    if (!beat.length) return null;
    const ends = runEndOdds(beat.length);
    const runEnd = pick(Object.keys(ends) as RunEnd[], k => ends[k], rand)!;
    const shoots = runEnd === 'goal' || runEnd.startsWith('shot');
    // Shots finish in or around the box; otherwise anywhere in the attacking half
    const end = shoots ? 0.82 + rand() * 0.1 : 0.55 + rand() * 0.3;
    const start = Math.max(0.15, end - beat.length * STEP);
    const step = (end - start) / beat.length;
    let lane = 0.3 + rand() * 0.4;
    const path: [number, number][] = [[start, lane]];
    for (let k = 1; k <= beat.length; k++) {
        // Jinks one way then the other past each player, drifting toward the middle
        lane = Math.min(0.85, Math.max(0.15, lane + (k % 2 ? 1 : -1) * (0.05 + rand() * 0.07) + (0.5 - lane) * 0.25));
        path.push([start + step * k, lane]);
    }
    // Whoever's left to make the challenge (or takes the pass)
    const stopper = runEnd === 'fouled' || runEnd === 'tackled' ? pick(pool.filter(p => !beat.includes(p.name)), p => p.w, rand)?.name : undefined;
    const mates = buildLineup(players, actions, side).onPitch.filter(n => n !== star);
    const receiver = runEnd === 'pass' ? mates[Math.floor(rand() * mates.length)] : undefined;
    return {
        id, type: 'solo_run', team: side, player: star, minute, beat, path, runEnd,
        ...(stopper ? { opponent: stopper } : {}), ...(receiver ? { target: receiver, targetTeam: side } : {}),
    };
};

/** Fouled in the box: it's a penalty. */
export const inTheBox = ([depth, lane]: [number, number]) => depth >= 0.84 && lane > 0.2 && lane < 0.8;
