import { GameAction } from '../types/game';
import { Side, rosterFor } from './gameUtils';
import { profileOf } from './squads';

export const XI_SIZE = 11;
export const BENCH_SIZE = 7;

export type Lineup = {
    /** Players currently on the pitch. */
    onPitch: string[];
    goalkeeper: string;
    /** Unused substitutes. */
    bench: string[];
    /** Players who have left the pitch (subbed off, injured, sent off), in order. */
    off: string[];
    /** Formation slot (0 = keeper, 1–10 outfield) for everyone who has played. */
    slot: Record<string, number>;
    /** Shirt number (see utils/squads); anyone not listed there gets their place in the squad list. */
    number: Record<string, number>;
    yellows: Record<string, number>;
    sentOff: Set<string>;
    /** Minute each sent-off player got their red (a second yellow counts) */
    sentOffAt: Record<string, number>;
};

/**
 * Replays a team's events to work out who is on the pitch, on the bench and off.
 * The first 11 names in the squad start, the next 7 are substitutes.
 */
export const buildLineup = (players: string[], actions: GameAction[], side: Side): Lineup => {
    const roster = rosterFor(players, side);
    const number: Record<string, number> = {};
    roster.forEach((name, i) => { number[name] = profileOf(name)?.number ?? i + 1; });

    const onPitch = roster.slice(0, XI_SIZE);
    const bench = roster.slice(XI_SIZE, XI_SIZE + BENCH_SIZE);
    const off: string[] = [];
    const slot: Record<string, number> = {};
    onPitch.forEach((name, i) => { slot[name] = i; });
    const yellows: Record<string, number> = {};
    const sentOff = new Set<string>();
    const sentOffAt: Record<string, number> = {};
    let minute = 0;
    let goalkeeper = onPitch[0] ?? '';

    const leave = (name: string) => {
        const i = onPitch.indexOf(name);
        if (i >= 0) { onPitch.splice(i, 1); off.push(name); }
    };
    const enter = (name: string, replacing: string) => {
        const i = bench.indexOf(name);
        if (i >= 0) bench.splice(i, 1);
        if (!onPitch.includes(name)) { onPitch.push(name); slot[name] = slot[replacing] ?? 6; }
    };

    const card = (name: string, colour: 'yellow' | 'red') => {
        if (colour === 'yellow') {
            yellows[name] = (yellows[name] ?? 0) + 1;
            if (yellows[name] < 2) return;
        }
        sentOff.add(name);
        sentOffAt[name] ??= minute;
        leave(name);
    };

    for (const a of actions) {
        minute = a.minute;
        // Altercations can card players on both sides, so check them before filtering by team
        if (a.type === 'altercation') {
            for (const c of a.cards ?? []) if (c.team === side) card(c.player, c.card);
            continue;
        }
        if (a.team !== side) continue;
        switch (a.type) {
            case 'substitution':
            case 'injury':
                if (!onPitch.includes(a.player)) break;
                if (a.replacementPlayer) enter(a.replacementPlayer, a.player);
                leave(a.player);
                break;
            case 'red_card':
                card(a.player, 'red');
                break;
            case 'bench_card':
                // A substitute sent to the stands can't come on; the coach isn't in the squad list
                if (a.player === 'coach') break;
                if (a.benchCard === 'red') {
                    const b = bench.indexOf(a.player);
                    if (b >= 0) { bench.splice(b, 1); off.push(a.player); sentOff.add(a.player); sentOffAt[a.player] ??= a.minute; }
                } else {
                    yellows[a.player] = (yellows[a.player] ?? 0) + 1;
                }
                break;
            case 'yellow_card':
                card(a.player, 'yellow');
                break;
        }
        if (a.newGoalkeeper) {
            // An outfielder going in goal while a substitute comes on: the sub takes over their old spot
            if (a.replacementPlayer && a.replacementPlayer !== a.newGoalkeeper) slot[a.replacementPlayer] = slot[a.newGoalkeeper] ?? 6;
            goalkeeper = a.newGoalkeeper;
            slot[goalkeeper] = 0;
        }
    }

    return { onPitch, goalkeeper, bench, off, slot, number, yellows, sentOff, sentOffAt };
};
