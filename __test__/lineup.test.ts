import { buildLineup } from '@/utils/lineup';
import { buildCommentary, computeStats } from '@/utils/gameUtils';
import { GameAction } from '@/types/game';

// 18 FLBK names then 18 DOM names, like the Mirage roster
const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];

const act = (a: Partial<GameAction> & Pick<GameAction, 'type' | 'team' | 'player'>): GameAction =>
    ({ id: Math.random().toString(36).slice(2), minute: 10, ...a });

describe('buildLineup', () => {
    it('starts the first 11 and benches the next 7', () => {
        const home = buildLineup(players, [], 'home');
        expect(home.onPitch).toHaveLength(11);
        expect(home.bench).toEqual(players.slice(11, 18));
        expect(home.goalkeeper).toBe('Home 1');
        expect(home.number['Home 10']).toBe(10);
    });

    it('swaps a substitute into the departing player\'s slot', () => {
        const actions = [act({ type: 'substitution', team: 'home', player: 'Home 10', replacementPlayer: 'Home 14' })];
        const home = buildLineup(players, actions, 'home');
        expect(home.onPitch).toContain('Home 14');
        expect(home.onPitch).not.toContain('Home 10');
        expect(home.off).toEqual(['Home 10']);
        expect(home.slot['Home 14']).toBe(home.slot['Home 10']);
    });

    it('records the minute of each sending off (a second yellow counts from the second)', () => {
        const actions = [
            act({ type: 'yellow_card', team: 'away', player: 'Away 6', minute: 20 }),
            act({ type: 'red_card', team: 'home', player: 'Home 4', minute: 33 }),
            act({ type: 'yellow_card', team: 'away', player: 'Away 6', minute: 71 }),
        ];
        expect(buildLineup(players, actions, 'home').sentOffAt).toEqual({ 'Home 4': 33 });
        expect(buildLineup(players, actions, 'away').sentOffAt).toEqual({ 'Away 6': 71 });
    });

    it('applies altercation cards to both sides, including a second yellow', () => {
        const actions = [
            act({ type: 'yellow_card', team: 'away', player: 'Away 6' }),
            act({
                type: 'altercation', team: 'home', player: 'Home 9', opponent: 'Away 6',
                cards: [
                    { team: 'home', player: 'Home 9', card: 'yellow' },
                    { team: 'away', player: 'Away 6', card: 'yellow' },
                ],
            }),
        ];
        const home = buildLineup(players, actions, 'home');
        const away = buildLineup(players, actions, 'away');

        expect(home.yellows['Home 9']).toBe(1);
        expect(home.onPitch).toContain('Home 9');
        expect(away.sentOff.has('Away 6')).toBe(true);
        expect(away.onPitch).toHaveLength(10);

        const stats = computeStats(buildCommentary(actions));
        expect(stats.home).toMatchObject({ altercations: 1, yellow: 1, red: 0 });
        expect(stats.away).toMatchObject({ altercations: 0, yellow: 2, red: 1 });
    });
});
