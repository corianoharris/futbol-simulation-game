import { STARS, isStar, planSoloRun, runEndOdds } from '@/utils/soloRuns';
import { buildCommentary } from '@/utils/gameUtils';
import { buildMoods } from '@/utils/emotions';
import { gameReducer, initialState } from '@/store/GameReducer';
import { FLBK_SQUAD, DOM_SQUAD } from '@/utils/squads';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
const dice = (seed = 11) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const runs = (() => { const rand = dice(); return Array.from({ length: 3000 }, (_, i) => planSoloRun(players, [], 'home', 'Home 10', 30, `r${i}`, rand)!); })();

describe('solo runs', () => {
    it('are for the named stars, who are all in the squads', () => {
        const names = [...FLBK_SQUAD, ...DOM_SQUAD].map(p => p.name);
        expect(STARS.every(s => names.includes(s))).toBe(true);
        expect(isStar('Messi') && !isStar('Foisy')).toBe(true);
    });

    it('beat one to seven different opponents, mostly a few, seven only rarely', () => {
        const n = (k: number) => runs.filter(r => r.beat!.length === k).length / runs.length;
        expect(runs.every(r => r.beat!.length >= 1 && r.beat!.length <= 7 && new Set(r.beat).size === r.beat!.length)).toBe(true);
        expect(runs.every(r => r.beat!.every(b => b.startsWith('Away') && b !== 'Away 1'))).toBe(true);
        expect(n(1) + n(2) + n(3)).toBeGreaterThan(0.7);
        expect(n(7)).toBeGreaterThan(0);
        expect(n(7)).toBeLessThan(0.03);
    });

    it('move up the pitch past each player, and end in range when there is a shot', () => {
        for (const r of runs) {
            expect(r.path).toHaveLength(r.beat!.length + 1);
            r.path!.slice(1).forEach(([d], k) => expect(d).toBeGreaterThan(r.path![k][0]));
            if (r.runEnd === 'goal' || r.runEnd?.startsWith('shot')) expect(r.path![r.beat!.length][0]).toBeGreaterThanOrEqual(0.82);
            if (r.runEnd === 'fouled' || r.runEnd === 'tackled') expect(r.opponent).toMatch(/^Away/);
        }
        expect(runEndOdds(7).goal).toBeGreaterThan(runEndOdds(1).goal * 2);
    });

    it('get a line that counts them off, and a buzz for the star', () => {
        const seven = { ...runs[0], beat: ['Away 2', 'Away 3', 'Away 4', 'Away 5', 'Away 6', 'Away 7', 'Away 8'], runEnd: 'goal' as const };
        expect(buildCommentary([seven])[0].text).toMatch(/^10 has gone past seven players! Unbelievable!/);
        const three = { ...seven, beat: seven.beat.slice(0, 3), runEnd: 'tackled' as const, opponent: 'Away 9' };
        expect(buildCommentary([three])[0].text).toBe('10 goes on a run! One… two… three! 9 finally gets a foot in.');
        const before = buildMoods(players, [], 30), after = buildMoods(players, [seven], 30);
        expect(after.players['home:Home 10'].mood.confidence).toBeGreaterThan(before.players['home:Home 10'].mood.confidence);
        expect(after.players['away:Away 2'].mood.frustration).toBeGreaterThan(before.players['away:Away 2'].mood.frustration);
    });

    it('can be switched off, and the setting survives a new match', () => {
        let s = gameReducer({ ...initialState, players }, { type: 'SET_SOLO_RUNS', payload: 'off' });
        s = gameReducer(s, { type: 'RESET_GAME' });
        expect(s.soloRuns).toBe('off');
    });
});
