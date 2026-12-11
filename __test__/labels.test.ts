import { shortNames, visibleNames } from '@/utils/labels';

const dot = (key: string, x: number, y: number, onBall = false) => ({ key, x, y, label: 'Espinoza', onBall });

describe('shortNames', () => {
    it('uses last names, with an initial only for shared ones', () => {
        expect(shortNames(['Victor Espinoza', 'Connie Espinoza', 'Michael Jordan', 'Dennis Jr', 'Pelé'])).toEqual({
            'Victor Espinoza': 'V. Espinoza', 'Connie Espinoza': 'C. Espinoza', 'Michael Jordan': 'Jordan', 'Dennis Jr': 'Dennis Jr', 'Pelé': 'Pelé',
        });
    });
});

describe('visibleNames', () => {
    it('shows everyone when there is room', () => {
        expect(visibleNames([dot('a', 100, 100), dot('b', 300, 100), dot('c', 100, 200)]).size).toBe(3);
    });
    it('drops a name that would collide, but never the one on the ball', () => {
        expect([...visibleNames([dot('a', 100, 100), dot('b', 120, 102, true)])]).toEqual(['b']);
        // no name written across a teammate
        expect(visibleNames([dot('a', 100, 100), dot('b', 100, 120)]).has('a')).toBe(false);
    });
});
