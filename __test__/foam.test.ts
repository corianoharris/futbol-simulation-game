import { foamPuffs } from '../src/components/Pitch';

describe('vanishing spray', () => {
    const spots: [number, number][] = [[640, 80], [800, 260], [880, 440]];

    it.each(spots)('marks the ball then a line ten yards off, between ball and goal (%d, %d)', (x, y) => {
        for (const right of [true, false]) {
            const spot: [number, number] = [right ? x : 1050 - x, y];
            const puffs = foamPuffs('fk', right, spot);
            const dist = puffs.map(p => Math.hypot(p.x - spot[0], p.y - spot[1]));
            const line = puffs.filter((_, i) => dist[i] > 30);

            expect(dist.filter(d => d <= 30)).toHaveLength(25);
            expect(Math.min(...line.map(p => Math.hypot(p.x - spot[0], p.y - spot[1])))).toBeGreaterThan(65);
            // centred on the way to goal
            const mid = line.reduce((t, p) => t + p.x, 0) / line.length;
            expect(right ? mid > spot[0] : mid < spot[0]).toBe(true);
            // sprayed in order, and done before the kick (5 s)
            const at = puffs.map(p => p.at);
            expect([...at].sort((a, b) => a - b)).toEqual(at);
            expect(at[at.length - 1]).toBeLessThan(4500);
        }
    });

    it('is the same every render', () => {
        expect(foamPuffs('a', true, [800, 200])).toEqual(foamPuffs('a', true, [800, 200]));
    });
});
