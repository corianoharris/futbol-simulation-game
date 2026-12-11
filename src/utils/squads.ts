import type { GameAction } from '../types/game';
import type { Position } from './formations';

/** A squad member: shirt number (unique within the squad) and the positions they play, natural one first. */
export type SquadPlayer = { name: string; number: number; positions: Position[] };
const p = (name: string, number: number, ...positions: Position[]): SquadPlayer => ({ name, number, positions });

/**
 * Each squad is 18 players: the starting XI in 4-3-3 order (GK, RB, RCB, LCB, LB, DM, RCM, LCM, RW, ST,
 * LW), then the seven substitutes (always a keeper and cover for every line). To change a player, their
 * shirt number or their positions, edit them here. Anyone listed after the 18th isn't used.
 */
export const FLBK_SQUAD: SquadPlayer[] = [
    // Starting XI: back four, midfield three, front three
    p('Victor Espinoza', 1, 'GK'),
    p('Alia Guagni', 2, 'RB', 'LB'),
    p('Michael Jordan', 24, 'CB', 'RB'),
    p('Foisy', 4, 'CB'),
    p('Dennis Jr', 3, 'LB', 'CB'),
    p('Kobe Bryant', 5, 'DM', 'CM'),
    p('Maradona', 99, 'AM', 'CM', 'RW'),
    p('Coriano', 7, 'AM', 'CM'),
    p('Messi', 30, 'RW', 'AM', 'ST', 'LW', 'CM'),
    p('Pelé', 10, 'ST', 'AM'),
    p('Ronaldinho', 80, 'LW', 'AM', 'RW', 'ST'),
    // Bench
    p('Steve McNair', 25, 'GK'),
    p('Kensa', 19, 'RB', 'LB'),
    p('Damon Silva', 13, 'CB'),
    p('Xavi', 8, 'CM', 'DM'),
    p('Iniesta', 27, 'CM', 'AM', 'LW'),
    p('Connie Espinoza', 22, 'LW', 'RW', 'AM'),
    p('Mo', 9, 'ST', 'LW'),
];

export const DOM_SQUAD: SquadPlayer[] = [
    // Starting XI: back four, midfield three, front three
    p('Wembanyama', 1, 'GK'),
    p('Bo Jackson', 16, 'RB', 'LB', 'DM'),
    p('Ramos', 4, 'CB', 'RB'),
    p('Antetokounmpo', 5, 'CB'),
    p('Amanda Benjamin', 12, 'LB'),
    p('Pirlo', 21, 'DM', 'CM'),
    p('JC Smiley', 17, 'CM', 'AM'),
    p('Charlie Brown', 14, 'CM', 'DM'),
    p('Sister Tunsall', 22, 'RW', 'ST'),
    p('Cristiano Ronaldo', 7, 'ST', 'LW'),
    p('Phil Guillion', 9, 'ST', 'LW', 'RW'),

    // Bench
    p('Sandy Lewis', 33, 'GK'),
    p('Jeremy', 28, 'RB', 'LB', 'CB'),
    p('April', 3, 'CB', 'LB'),
    p('Barry Sanders', 8, 'AM', 'CM'),
    p('Beverly Yantez', 23, 'CM', 'RW', 'LW'),
    p('Mike Tyson', 29, 'LW', 'ST', 'RW'),
    p('TJ', 11, 'LW', 'AM'),
];

/** The coaches. Each match, two are drawn at random: one for each team. Add more names to widen the draw. */
export const COACHES = ['Sandra Harris', 'Dennis Harris'];

/** Who coaches which team this match. */
export const drawCoaches = (random: () => number = Math.random) => {
    const pool = [...COACHES];
    const draw = () => pool.splice(Math.floor(random() * pool.length), 1)[0];
    return { home: draw(), away: draw() };
};
/** The coach drawn for a team: noted in its first entry in the match diary. Undefined before kick-off. */
export const coachOf = (actions: GameAction[], side: 'home' | 'away') => actions.find(a => a.team === side && a.coach)?.coach;

const PROFILES = new Map([...FLBK_SQUAD, ...DOM_SQUAD].map(s => [s.name, s]));
export const profileOf = (name: string) => PROFILES.get(name);

/** Which part of the team a position belongs to: 0 defence, 1 midfield, 2 attack. */
const LINE: Record<Exclude<Position, 'GK'>, number> = { RB: 0, CB: 0, LB: 0, DM: 1, CM: 1, AM: 1, RW: 2, LW: 2, ST: 2 };
/** The same job on the other flank. */
const OTHER_FLANK: Partial<Record<Position, Position>> = { RB: 'LB', LB: 'RB', RW: 'LW', LW: 'RW' };

/**
 * How well a player suits a position: 0 natural, 1 also plays there, 2 same job on the other
 * flank, 3 same part of the team, 4 the next line along, 5 the other end. Infinity for an outfielder in goal or a keeper outfield.
 */
export const positionFit = (name: string, position: Position): number => {
    const positions = profileOf(name)?.positions;
    if (!positions?.length) return 3; // not in the squad list: assume they'll do a job
    const i = positions.indexOf(position);
    if (i >= 0) return i === 0 ? 0 : 1;
    if (position === 'GK' || positions[0] === 'GK') return Infinity;
    if (OTHER_FLANK[position] === positions[0]) return 2;
    return 3 + Math.abs(LINE[position] - LINE[positions[0] as Exclude<Position, 'GK'>]);
};
/** Worst fit a coach accepts for a change they don't have to make: someone from the same part of the team. */
export const GOOD_FIT = 3;

/** The best substitute for a position, ties broken at random. Undefined if nobody on the bench fits within `maxFit`. */
export const pickSub = (bench: string[], position: Position, maxFit = 5, random: () => number = Math.random): string | undefined => {
    const best = Math.min(...bench.map(n => positionFit(n, position)));
    if (best > maxFit) return undefined;
    const options = bench.filter(n => positionFit(n, position) === best);
    return options[Math.floor(random() * options.length)];
};

/**
 * Who takes each set piece, first choice first: the first one on the pitch takes it. If none of them is
 * on, anyone on the pitch can. A corner on the right is on the attacking team's right-hand side.
 */
export type TakerRole = 'freeKick' | 'penalty' | 'cornerRight' | 'cornerLeft';
export const SET_PIECE_TAKERS: Record<'home' | 'away', Record<TakerRole, string[]>> = {
    home: {
        freeKick: ['Coriano', 'Messi'],
        penalty: ['Coriano', 'Messi'],
        cornerRight: ['Coriano', 'Messi'],
        cornerLeft: ['Messi', 'Coriano'],
    },
    away: {
        freeKick: ['Pirlo', 'Cristiano Ronaldo'],
        penalty: ['Cristiano Ronaldo', 'Pirlo'],
        cornerRight: ['Pirlo', 'JC Smiley'],
        cornerLeft: ['JC Smiley', 'Pirlo'],
    },
};

/** The designated taker who's on the pitch, if any. */
export const takerFor = (side: 'home' | 'away', role: TakerRole, onPitch: string[]) =>
    SET_PIECE_TAKERS[side][role].find(name => onPitch.includes(name));
