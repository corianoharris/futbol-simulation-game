import { surname } from './gameUtils';

/** Names short enough for the pitch: the last name, with an initial when two in the squad share it ("V. Espinoza"). */
export const shortNames = (roster: string[]): Record<string, string> => {
    const count = new Map<string, number>();
    for (const n of roster) count.set(surname(n), (count.get(surname(n)) ?? 0) + 1);
    return Object.fromEntries(roster.map(n => {
        const last = surname(n);
        return [n, count.get(last)! > 1 && last !== n.trim() ? `${n.trim()[0]}. ${last}` : last];
    }));
};

type Labelled = { key: string; x: number; y: number; label: string; onBall: boolean };
type Box = [left: number, top: number, right: number, bottom: number];
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** A name under a player, in pitch units (matches `.player .nm` in globals.css). */
const nameBox = (d: Labelled): Box => {
    const half = d.label.length * 2.9 + 2;
    return [d.x - half, d.y + 12, d.x + half, d.y + 24];
};
const bodyBox = (d: Labelled): Box => [d.x - 9, d.y - 9, d.x + 9, d.y + 9];

/**
 * Which players have room for their name: one is left off when it would run into another name or over
 * another player (a packed box, the wall, a celebration). The player on the ball always gets theirs.
 */
export const visibleNames = (dots: Labelled[]): Set<string> => {
    const shown: Box[] = [], keys = new Set<string>();
    for (const d of [...dots].sort((a, b) => Number(b.onBall) - Number(a.onBall))) {
        const box = nameBox(d);
        const clear = !shown.some(s => overlaps(box, s)) && !dots.some(o => o !== d && overlaps(box, bodyBox(o)));
        if (!clear && !d.onBall) continue;
        shown.push(box);
        keys.add(d.key);
    }
    return keys;
};
