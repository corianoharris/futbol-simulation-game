import { GameAction } from '../types/game';
import { Position, formationOf, positionOf } from './formations';
import { Side, otherSide, seeded } from './gameUtils';
import { buildLineup } from './lineup';

type ShotType = 'goal' | 'shot_on_target' | 'shot_off_target';
type Rand = () => number;

/**
 * Where shots come from, by depth (0 = own goal line, 1 = the goal being shot at), and how many of each
 * hundred goals, saves and misses start there. Anyone can score from anywhere; far out, it's just rare.
 */
export const SHOT_ZONES = {
    close: { depth: [0.88, 0.96], spread: 0.17, goal: 62, shot_on_target: 40, shot_off_target: 30 },
    edge: { depth: [0.8, 0.88], spread: 0.24, goal: 25, shot_on_target: 32, shot_off_target: 30 },
    long: { depth: [0.7, 0.8], spread: 0.25, goal: 10, shot_on_target: 22, shot_off_target: 30 },
    veryLong: { depth: [0.55, 0.7], spread: 0.3, goal: 2.2, shot_on_target: 5, shot_off_target: 8 },
    halfway: { depth: [0.35, 0.5], spread: 0.25, goal: 0.8, shot_on_target: 1, shot_off_target: 2 },
} as const;
type Zone = keyof typeof SHOT_ZONES;

/** How often each position is the one shooting: strikers and wingers, then midfield, then defenders. */
const SHOOTS: Record<Position, number> = { GK: 0, ST: 6, RW: 4, LW: 4, AM: 4, CM: 2, DM: 1, RB: 0.8, LB: 0.8, CB: 0.6 };
/** Midfielders are the ones having a go from distance. */
const FROM_RANGE: Position[] = ['AM', 'CM', 'DM'];
/** Chance that a shot from close in is a header. */
const HEADER_CHANCE = 0.35;

/** Share of open-play goals that are own goals (with those from set pieces, about 1 goal in 30). */
export const OWN_GOAL_CHANCE = 0.035;
/** Who puts it into their own net: whoever is back defending. */
const OWN_GOAL: Record<Position, number> = { GK: 0, CB: 4, RB: 2, LB: 2, DM: 1, CM: 0.3, AM: 0.1, RW: 0.1, LW: 0.1, ST: 0.1 };

const pick = <T,>(list: T[], weight: (t: T) => number, rand: Rand): T | undefined => {
    const ws = list.map(weight);
    let r = rand() * ws.reduce((a, b) => a + b, 0);
    return list.find((_, i) => (r -= ws[i]) < 0) ?? list[list.length - 1];
};
const between = (lo: number, hi: number, rand: Rand) => lo + (hi - lo) * rand();

/** How far off their line a keeper likes to play, 0–1. It's who they are, so it never changes. */
export const keeperBoldness = (keeper: string | undefined) => (keeper ? seeded(keeper, 31) : 1);

/** Outfield players of a side with the position each is playing right now. */
const outfieldOf = (players: string[], actions: GameAction[], side: Side) => {
    const L = buildLineup(players, actions, side);
    const shape = formationOf(actions, side);
    return { keeper: L.goalkeeper, list: L.onPitch.filter(n => n !== L.goalkeeper).map(name => ({ name, pos: positionOf(shape, L.slot[name]) })) };
};

/**
 * Who shoots, and from where. `feel` nudges the choice of player by mood. A keeper who stands well off
 * the line gives long-range shots a better chance.
 */
export const planShot = (
    type: ShotType, players: string[], actions: GameAction[], side: Side,
    feel: (name: string) => number = () => 1, rand: Rand = Math.random
): Pick<GameAction, 'player' | 'spot' | 'header'> | null => {
    const bold = keeperBoldness(buildLineup(players, actions, otherSide(side)).goalkeeper);
    const far = (z: Zone) => z === 'veryLong' || z === 'halfway';
    const zone = pick(Object.keys(SHOT_ZONES) as Zone[],
        z => SHOT_ZONES[z][type] * (type === 'goal' && far(z) ? 0.5 + 1.5 * bold : 1), rand)!;
    const ranged = zone === 'long' || far(zone);
    const shooter = pick(outfieldOf(players, actions, side).list,
        p => SHOOTS[p.pos] * (ranged && FROM_RANGE.includes(p.pos) ? 2 : 1) * feel(p.name), rand);
    if (!shooter) return null;
    const { depth, spread } = SHOT_ZONES[zone];
    return {
        player: shooter.name,
        spot: [between(depth[0], depth[1], rand), between(0.5 - spread, 0.5 + spread, rand)],
        header: zone === 'close' && rand() < HEADER_CHANCE,
    };
};

/** The defender most likely to turn one into their own net. */
export const ownGoalBy = (players: string[], actions: GameAction[], defending: Side, rand: Rand = Math.random) =>
    pick(outfieldOf(players, actions, defending).list, p => OWN_GOAL[p.pos], rand)?.name;

/**
 * An own goal in open play: a low cross turned in, a shot that takes a big deflection, or (rarely) a
 * back-pass that rolls past the keeper. It counts for `side`; `player` is the defender on the other
 * team and `assist` the attacker who caused it.
 */
export const planOwnGoal = (
    players: string[], actions: GameAction[], side: Side, rand: Rand = Math.random
): Pick<GameAction, 'player' | 'assist' | 'spot' | 'ownGoal'> | null => {
    const player = ownGoalBy(players, actions, otherSide(side), rand);
    const attacker = pick(outfieldOf(players, actions, side).list, p => SHOOTS[p.pos], rand)?.name;
    if (!player || !attacker) return null;
    const roll = rand();
    const ownGoal = roll < 0.5 ? 'cross' : roll < 0.9 ? 'deflection' : 'backpass';
    const [lo, hi] = { cross: [0.91, 0.95], deflection: [0.78, 0.86], backpass: [0.7, 0.78] }[ownGoal];
    return { player, assist: attacker, ownGoal, spot: [between(lo, hi, rand), between(0.35, 0.65, rand)] };
};

/** How far out a shot was, in yards: exact up close, to the nearest five from distance. */
export const shotYards = ([depth, lane]: [number, number]) => {
    const yards = Math.hypot((1 - depth) * 115, (lane - 0.5) * 74);
    return yards < 25 ? Math.round(yards) : Math.round(yards / 5) * 5;
};
