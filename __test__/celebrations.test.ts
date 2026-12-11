import { SHIRT_OFF_REASON, buildMoods, celebrationFor, fullTimeLine, fullTimeScene, handshakeSnub } from '@/utils/emotions';
import { buildCommentary, computeStats } from '@/utils/gameUtils';
import { buildLineup } from '@/utils/lineup';
import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction, GameState } from '@/types/game';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
const goal = (id: string, player = 'Home 10'): GameAction => ({ id, type: 'goal', team: 'home', player, minute: 30, from: 'sweep' });
const score = (s: GameState, g: GameAction) => {
    s = gameReducer(s, { type: 'STOP_PLAY', payload: g });
    return gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
};

describe('goal celebrations', () => {
    const styles = Array.from({ length: 3000 }, (_, i) => celebrationFor(goal(`g${i}`, `Home ${2 + (i % 10)}`), false));
    const share = (c: string) => styles.filter(s => s === c).length / styles.length;

    it('are mostly the corner flag or the bench, with the odd knee slide, and the shirt off about 1 in 15', () => {
        expect(share('corner') + share('bench')).toBeGreaterThan(0.55);
        expect(share('slide')).toBeGreaterThan(0.1);
        expect(share('shirt')).toBeGreaterThan(0.03);
        expect(share('shirt')).toBeLessThan(0.1);
    });

    it('keep the shirt on for keepers and own goals', () => {
        for (let i = 0; i < 300; i++) {
            expect(celebrationFor(goal(`k${i}`, 'Home 1'), true)).not.toMatch(/shirt|slide/);
            expect(celebrationFor({ ...goal(`o${i}`), ownGoal: 'cross', assist: 'Home 9' }, false)).not.toBe('shirt');
        }
    });

    it('shirt off is a booking, and a second yellow sends them off', () => {
        const shirtIds = Array.from({ length: 400 }, (_, i) => `s${i}`).filter(id => celebrationFor(goal(id), false) === 'shirt');
        expect(shirtIds.length).toBeGreaterThan(1);
        let s: GameState = { ...initialState, players };
        s = score(s, goal(shirtIds[0]));
        expect(s.actions.find(a => a.id === shirtIds[0])?.celebration).toBe('shirt');
        expect(s.actions.find(a => a.celebrating)).toMatchObject({ type: 'yellow_card', player: 'Home 10', reason: SHIRT_OFF_REASON });
        expect(s.homeScore).toBe(1);
        s = gameReducer(s, { type: 'PLAY_ON' });
        s = score(s, goal(shirtIds[1]));
        expect(s.homeScore).toBe(2);
        expect(s.homePlayersCount).toBe(10);
        expect(buildLineup(players, s.actions, 'home').sentOff.has('Home 10')).toBe(true);
        const lines = buildCommentary(s.actions);
        expect(lines.some(l => l.text === `Second yellow for 10, for ${SHIRT_OFF_REASON}. FLBK are down a man.`)).toBe(true);
        expect(computeStats(lines).home).toMatchObject({ goals: 2, yellow: 2, red: 1 });
    });
});

describe('after the final whistle and before kick-off', () => {
    it('hotheads can square up whatever the result, and get a line in the commentary', () => {
        const fouls = Array.from({ length: 14 }, (_, i): GameAction => ({ id: `f${i}`, type: 'foul', team: i % 2 ? 'home' : 'away', player: i % 2 ? 'Home 4' : 'Away 4', minute: 80 + (i % 5) }));
        const scene = fullTimeScene(buildMoods(players, [goal('w'), ...fouls], 90));
        if (scene.pairs.length) {
            expect(fullTimeLine(scene)).toMatch(/square up after the final whistle\./);
            for (const k of Object.keys(scene.cards)) expect(scene.pairs.flat()).toContain(k);
        } else expect(fullTimeLine(scene)).toBeNull();
    });

    it('a handshake snub is the same all match, and not every match', () => {
        const starts = Array.from({ length: 60 }, (_, i): GameAction[] => (['home', 'away'] as const).map(team => ({ id: `start-${team}-${i}`, type: 'tactics', team, player: 'coach', minute: 0, reason: 'start' })));
        const snubs = starts.map(a => handshakeSnub(players, a));
        expect(snubs.filter(Boolean).length).toBeGreaterThan(5);
        expect(snubs.filter(Boolean).length).toBeLessThan(40);
        for (let i = 0; i < 60; i++) expect(handshakeSnub(players, starts[i])).toEqual(snubs[i]);
        const one = snubs.find(Boolean)!;
        expect(one.snub.split(':')[0]).not.toBe(one.rival.split(':')[0]);
        expect(handshakeSnub(players, [])).toBeNull();
    });
});
