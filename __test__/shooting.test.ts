import { OWN_GOAL_CHANCE, planOwnGoal, planShot, shotYards } from '@/utils/shooting';
import { SET_PIECE_ODDS, planSetPiece } from '@/utils/setPieces';
import { buildCommentary, computeStats, scorersFor } from '@/utils/gameUtils';
import { buildMoods, keeperRage } from '@/utils/emotions';
import { positionOf } from '@/utils/formations';
import { buildLineup } from '@/utils/lineup';
import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction, GameState } from '@/types/game';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
/** Same random numbers every run. */
const dice = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const home = buildLineup(players, [], 'home');
const posOf = (name: string) => positionOf('4-3-3', home.slot[name]);
const goals = (() => { const rand = dice(); return Array.from({ length: 6000 }, () => planShot('goal', players, [], 'home', () => 1, rand)!); })();
const own: GameAction = { id: 'og', type: 'goal', team: 'away', player: 'Home 5', assist: 'Away 9', minute: 34, ownGoal: 'cross', spot: [0.93, 0.5] };

describe('shooting', () => {
    it('most goals come from in and around the box, very few from far out', () => {
        const share = (lo: number, hi: number) => goals.filter(g => g.spot![0] >= lo && g.spot![0] < hi).length / goals.length;
        expect(share(0.8, 1)).toBeGreaterThan(0.8);
        expect(share(0.7, 0.8)).toBeGreaterThan(0.06);
        expect(share(0, 0.7)).toBeLessThan(0.07);
        expect(share(0, 0.5)).toBeGreaterThan(0);
        expect(share(0, 0.5)).toBeLessThan(0.03);
    });

    it('forwards score most, then midfielders, then defenders, and never the keeper', () => {
        const per = (...ps: string[]) => goals.filter(g => ps.includes(posOf(g.player))).length;
        const fwd = per('ST', 'RW', 'LW'), mid = per('AM', 'CM', 'DM'), def = per('RB', 'CB', 'LB');
        expect(fwd).toBeGreaterThan(mid);
        expect(mid).toBeGreaterThan(def);
        expect(def).toBeGreaterThan(0);
        expect(fwd + mid + def).toBe(goals.length);
    });

    it('headers only happen close in', () => {
        const headers = goals.filter(g => g.header);
        expect(headers.length).toBeGreaterThan(0);
        expect(headers.every(g => g.spot![0] >= 0.88)).toBe(true);
    });

    it('makes a fuss of long-range goals, and never calls them close range', () => {
        const text = (spot: [number, number]) => buildCommentary([{ id: 'g', type: 'goal', team: 'home', player: 'Home 9', minute: 5, spot }])[0].text;
        expect(shotYards([0.65, 0.5])).toBe(40);
        expect(text([0.65, 0.5])).toMatch(/^From 40 yards!/);
        expect(text([0.45, 0.5])).toMatch(/inside their own half/);
        for (const g of goals.filter(g => !g.header && shotYards(g.spot!) > 10).slice(0, 300)) expect(text(g.spot!)).not.toMatch(/close range|taps in/);
    });

    it('with VAR, the shot is hit before the review and counts once', () => {
        const goal: GameAction = { id: 'v', type: 'goal', team: 'home', player: 'Home 9', minute: 5, spot: [0.9, 0.5], varCheck: { reason: 'offside', overturned: false } };
        let s: GameState = gameReducer({ ...initialState, players }, { type: 'STOP_PLAY', payload: goal });
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        expect(s.pendingStoppage).toMatchObject({ id: 'v', struck: true });
        expect([s.homeScore, s.actions.length]).toEqual([0, 0]);
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        expect(s.homeScore).toBe(1);
        expect(s.actions.filter(a => a.type === 'goal')).toHaveLength(1);
    });
});

describe('own goals', () => {
    it('are put in by the defending side, usually a defender', () => {
        const rand = dice(), all = Array.from({ length: 500 }, () => planOwnGoal(players, [], 'away', rand)!);
        expect(all.every(o => home.onPitch.includes(o.player) && o.player !== home.goalkeeper && o.assist!.startsWith('Away'))).toBe(true);
        expect(all.filter(o => ['CB', 'RB', 'LB'].includes(posOf(o.player))).length).toBeGreaterThan(400);
        expect(new Set(all.map(o => o.ownGoal))).toEqual(new Set(['cross', 'deflection', 'backpass']));
        expect(OWN_GOAL_CHANCE).toBeLessThan(0.05);
    });

    it('count for the other team, marked (OG), without being a shot', () => {
        let s: GameState = gameReducer({ ...initialState, players }, { type: 'STOP_PLAY', payload: own });
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        expect([s.homeScore, s.awayScore]).toEqual([0, 1]);
        expect(scorersFor(s.actions, 'away')).toEqual(["5 34' (OG)"]);
        expect(scorersFor(s.actions, 'home')).toEqual([]);
        const lines = buildCommentary(s.actions);
        expect(lines[0].text).toMatch(/Oh no!.*Own goal\. DOM lead 1–0/);
        for (const ownGoal of ['cross', 'deflection', 'backpass'] as const)
            expect(buildCommentary([{ ...own, ownGoal }])[0].text).not.toMatch(/\b(his|her|he|she)\b/i);
        const twoDown = ['a', 'b'].map((id): GameAction => ({ id, type: 'goal', team: 'home', player: 'Home 9', minute: 3 }));
        expect(buildCommentary([...twoDown, own])[2].text).toMatch(/DOM pull one back\. FLBK lead 2–1\.$/);
        expect(computeStats(lines).away).toMatchObject({ goals: 1, shots: 0, onTarget: 0 });
    });

    it('crush the player, and the keeper turns on them', () => {
        const before = buildMoods(players, [], 34).players['home:Home 5'].mood;
        const book = buildMoods(players, [own], 34);
        expect(book.players['home:Home 5'].mood.confidence).toBeLessThan(before.confidence - 25);
        // Whoever it is, they look it
        for (const name of home.onPitch.filter(n => n !== home.goalkeeper))
            expect(buildMoods(players, [{ ...own, player: name }], 34).players[`home:${name}`].emotion).toBe('sad');
        expect(Object.values(book.players).every(p => p.mood.jealousOf !== 'Home 5')).toBe(true);
        expect(keeperRage(players, [own], own)).toMatchObject({ team: 'home', player: 'Home 1', target: 'Home 5' });
    });

    it('can come from a corner', () => {
        const o = SET_PIECE_ODDS.corner;
        const rolls = [o.headerGoal + o.headerSaved + o.headerWide + o.directGoal + o.ownGoal / 2];
        const kick = planSetPiece({ id: 'c', type: 'corner', team: 'away', player: 'Away 8', minute: 20 }, players, [], true, () => rolls.shift() ?? 0.2);
        expect(kick.next).toMatchObject({ type: 'goal', team: 'away', ownGoal: 'cross', assist: 'Away 8' });
        expect(kick.next!.player).toMatch(/^Home/);
        expect(buildCommentary([kick.next!])[0].text).toMatch(/corner and heads it into the wrong net/);
    });
});

describe('commentary tells the story', () => {
    const g = (id: string, team: 'home' | 'away', player: string, minute: number): GameAction => ({ id, type: 'goal', team, player, minute, spot: [0.9, 0.5] });
    it('counts a player\'s goals, remembers misses, and knows what a goal means', () => {
        const lines = buildCommentary([
            { id: 'm', type: 'shot_off_target', team: 'home', player: 'Home 9', minute: 3 },
            g('a', 'home', 'Home 9', 10), g('b', 'away', 'Away 9', 20), g('c', 'home', 'Home 9', 30),
            g('d', 'away', 'Away 9', 70), g('e', 'home', 'Home 9', 88),
        ]).map(l => l.text);
        expect(lines[1]).toMatch(/Makes up for that miss earlier\. FLBK lead 1–0\.$/);
        expect(lines[2]).toMatch(/All square at 1–1\.$/);
        expect(lines[3]).toMatch(/Their second of the day\. FLBK back in front, 2–1\.$/);
        expect(lines[4]).toMatch(/All square at 2–2\.$/);
        expect(lines[5]).toMatch(/Hat-trick! FLBK lead 3–2\. Surely that's the winner!$/);
        expect(lines.join(' ')).not.toMatch(/\b(his|her|he|she)\b/i);
    });
});
