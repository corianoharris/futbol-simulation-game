import type { FormationName, GameAction } from '../types/game';
import type { Side } from './gameUtils';

/**
 * Formations: each is 11 spots, one per squad slot (0 = keeper, 1–10 outfield), so a player keeps
 * their slot and the formation decides where that slot stands and what job it does.
 * Spots are [depth from own goal 0→1, lane across the pitch 0→1]. Lane 0 is the team's own
 * right touchline and 1 its left (as they face the goal they're attacking), so slot 1 is the right back
 * and slot 4 the left back, matching the squad order in utils/squads.
 */
export type Role = 'GK' | 'FB' | 'WB' | 'CB' | 'DM' | 'CM' | 'AM' | 'W' | 'ST';
/** Where a player plays, with the flank: what squads list and substitutions are matched on. */
export type Position = 'GK' | 'RB' | 'CB' | 'LB' | 'DM' | 'CM' | 'AM' | 'RW' | 'LW' | 'ST';
type Spot = { at: [number, number]; role: Role };

export const FORMATIONS: Record<FormationName, Spot[]> = {
    // Diamond: back four, a holding #6, two shuttlers, a #10 and two strikers
    '4-1-2-1-2': [
        { at: [.04, .5], role: 'GK' },
        { at: [.22, .16], role: 'FB' }, { at: [.19, .38], role: 'CB' }, { at: [.19, .62], role: 'CB' }, { at: [.22, .84], role: 'FB' },
        { at: [.34, .5], role: 'DM' },
        { at: [.45, .28], role: 'CM' }, { at: [.45, .72], role: 'CM' },
        { at: [.68, .36], role: 'ST' }, { at: [.56, .5], role: 'AM' }, { at: [.68, .64], role: 'ST' },
    ],
    // Front three with wingers high and wide
    '4-3-3': [
        { at: [.04, .5], role: 'GK' },
        { at: [.22, .16], role: 'FB' }, { at: [.19, .38], role: 'CB' }, { at: [.19, .62], role: 'CB' }, { at: [.22, .84], role: 'FB' },
        { at: [.34, .5], role: 'DM' },
        { at: [.46, .3], role: 'CM' }, { at: [.46, .7], role: 'CM' },
        { at: [.68, .16], role: 'W' }, { at: [.72, .5], role: 'ST' }, { at: [.68, .84], role: 'W' },
    ],
    // Two banks of four
    '4-4-2': [
        { at: [.04, .5], role: 'GK' },
        { at: [.22, .16], role: 'FB' }, { at: [.19, .38], role: 'CB' }, { at: [.19, .62], role: 'CB' }, { at: [.22, .84], role: 'FB' },
        { at: [.42, .38], role: 'CM' },
        { at: [.45, .14], role: 'W' }, { at: [.45, .86], role: 'W' },
        { at: [.68, .38], role: 'ST' }, { at: [.42, .62], role: 'CM' }, { at: [.68, .62], role: 'ST' },
    ],
    // Back three, wing-backs pushed on, a #10 behind two strikers
    '3-5-2': [
        { at: [.04, .5], role: 'GK' },
        { at: [.36, .1], role: 'WB' }, { at: [.18, .3], role: 'CB' }, { at: [.18, .7], role: 'CB' }, { at: [.36, .9], role: 'WB' },
        { at: [.16, .5], role: 'CB' },
        { at: [.44, .3], role: 'CM' }, { at: [.44, .7], role: 'CM' },
        { at: [.68, .38], role: 'ST' }, { at: [.55, .5], role: 'AM' }, { at: [.68, .62], role: 'ST' },
    ],
    // Back five: protecting a lead
    '5-3-2': [
        { at: [.04, .5], role: 'GK' },
        { at: [.26, .1], role: 'WB' }, { at: [.17, .3], role: 'CB' }, { at: [.17, .7], role: 'CB' }, { at: [.26, .9], role: 'WB' },
        { at: [.15, .5], role: 'CB' },
        { at: [.42, .3], role: 'CM' }, { at: [.42, .7], role: 'CM' },
        { at: [.64, .38], role: 'ST' }, { at: [.40, .5], role: 'CM' }, { at: [.64, .62], role: 'ST' },
    ],
    // All-out attack: back three, wing-backs high, front three
    '3-4-3': [
        { at: [.04, .5], role: 'GK' },
        { at: [.42, .1], role: 'WB' }, { at: [.18, .3], role: 'CB' }, { at: [.18, .7], role: 'CB' }, { at: [.42, .9], role: 'WB' },
        { at: [.16, .5], role: 'CB' },
        { at: [.44, .38], role: 'CM' }, { at: [.44, .62], role: 'CM' },
        { at: [.7, .18], role: 'W' }, { at: [.74, .5], role: 'ST' }, { at: [.7, .82], role: 'W' },
    ],
};

export const FORMATION_NAMES = Object.keys(FORMATIONS) as FormationName[];
export const DEFAULT_FORMATION: FormationName = '4-3-3';
/** Shapes a coach goes to to protect a lead. */
export const DEFENSIVE: FormationName[] = ['5-3-2'];

/** The side's formation right now: the latest tactics entry in the match diary. */
export const formationOf = (actions: GameAction[], side: Side): FormationName => {
    for (let i = actions.length - 1; i >= 0; i--) {
        const a = actions[i];
        if (a.type === 'tactics' && a.team === side && a.formation) return a.formation;
    }
    return DEFAULT_FORMATION;
};

export const spotOf = (f: FormationName, slot: number): [number, number] =>
    (FORMATIONS[f][slot] ?? FORMATIONS[f][6]).at;
export const roleOf = (f: FormationName, slot: number | undefined): Role =>
    (FORMATIONS[f][slot ?? 6] ?? FORMATIONS[f][6]).role;

/** The position a slot plays in this shape, flank included. */
export const positionOf = (f: FormationName, slot: number | undefined): Position => {
    const role = roleOf(f, slot), right = spotOf(f, slot ?? 6)[1] < 0.5;
    if (role === 'FB' || role === 'WB') return right ? 'RB' : 'LB';
    if (role === 'W') return right ? 'RW' : 'LW';
    return role;
};
/** Short name shown under a player: the flank for wide players and pairs (RB, LCB, RCM, LWB, RM…). */
export const positionLabel = (f: FormationName, slot: number | undefined): string => {
    const role = roleOf(f, slot), [depth, lane] = spotOf(f, slot ?? 6);
    const flank = lane < 0.5 ? 'R' : 'L';
    if (role === 'FB') return `${flank}B`;
    if (role === 'W') return depth < 0.5 ? `${flank}M` : `${flank}W`; // wide in a midfield four, or up front
    if (role === 'WB') return `${flank}WB`;
    return (role === 'CB' || role === 'CM') && lane !== 0.5 ? `${flank}${role}` : role;
};

/** Defenders stay back for set pieces; full backs and wing-backs make overlapping runs. */
export const isDefender = (r: Role) => r === 'CB' || r === 'FB' || r === 'WB';
export const isWideBack = (r: Role) => r === 'FB' || r === 'WB';
/** Players far enough forward to be caught offside. */
export const isForward = (r: Role) => r === 'ST' || r === 'W' || r === 'AM' || r === 'CM';
/** Who lines up in a free-kick wall, first choice first. */
export const WALL_ORDER: Role[] = ['DM', 'CM', 'AM', 'W', 'ST'];
/** Who takes the kick-off, first choice first. */
export const KICKOFF_ORDER: Role[] = ['ST', 'AM', 'W', 'CM'];
