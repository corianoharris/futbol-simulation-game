import { SET_PIECE_TAKERS, takerFor } from '@/utils/squads';
import { cornerSide } from '@/utils/setPieces';
import { COACHES, DOM_SQUAD, FLBK_SQUAD, drawCoaches, GOOD_FIT, pickSub, positionFit, profileOf } from '@/utils/squads';
import { BENCH_SIZE, XI_SIZE, buildLineup } from '@/utils/lineup';
import { buildMoods } from '@/utils/emotions';
import { positionOf } from '@/utils/formations';
import { SQUAD_SIZE, buildCommentary, surname } from '@/utils/gameUtils';
import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction } from '@/types/game';

const players = [...FLBK_SQUAD, ...DOM_SQUAD].map(p => p.name);
const act = (a: Partial<GameAction> & Pick<GameAction, 'type' | 'team' | 'player'>): GameAction =>
    ({ id: Math.random().toString(36).slice(2), minute: 10, ...a });

describe('squads', () => {
    it.each([['FLBK', FLBK_SQUAD], ['DOM', DOM_SQUAD]])('%s: unique numbers and names, and a bench that covers every line', (_, squad) => {
        expect(squad).toHaveLength(SQUAD_SIZE);
        expect(new Set(squad.map(p => p.number)).size).toBe(SQUAD_SIZE);
        expect(new Set(squad.map(p => p.name)).size).toBe(SQUAD_SIZE);
        expect(squad[0].positions).toEqual(['GK']);
        const bench = squad.slice(XI_SIZE, XI_SIZE + BENCH_SIZE).map(p => p.name);
        expect(bench.filter(n => positionFit(n, 'GK') === 0)).toHaveLength(1);
        for (const role of ['RB', 'CB', 'LB', 'CM', 'AM', 'RW', 'LW', 'ST'] as const) expect(positionFit(pickSub(bench, role)!, role)).toBeLessThanOrEqual(1);
    });

    it.each([['FLBK', FLBK_SQUAD], ['DOM', DOM_SQUAD]])('%s start in a 4-3-3 with everyone in their part of the team', (_, squad) => {
        squad.slice(0, XI_SIZE).forEach((p, slot) => expect(positionFit(p.name, positionOf('4-3-3', slot))).toBeLessThanOrEqual(GOOD_FIT));
    });

    it('shows shirt numbers', () => {
        const { number } = buildLineup(players, [], 'home');
        for (const p of FLBK_SQUAD) expect(number[p.name]).toBe(p.number);
    });
});

// Looked up from the squad list, so changing the roster doesn't break these
const starter = (slot: number) => FLBK_SQUAD[slot].name;
const natural = (name: string | undefined) => profileOf(name!)!.positions[0];

describe('pickSub', () => {
    const { bench } = buildLineup(players, [], 'home');
    it('only ever puts a keeper in goal, and never uses one outfield', () => {
        for (let i = 0; i < 30; i++) {
            expect(natural(pickSub(bench, 'GK'))).toBe('GK');
            for (const pos of ['RB', 'CB', 'LB', 'DM', 'CM', 'AM', 'RW', 'LW', 'ST'] as const) {
                expect(natural(pickSub(bench, pos))).not.toBe('GK');
            }
        }
        const keeper = bench.find(n => natural(n) === 'GK')!;
        expect(pickSub(bench.filter(n => n !== keeper), 'GK')).toBeUndefined();
        expect(pickSub([keeper], 'ST')).toBeUndefined();
        expect(pickSub([], 'ST')).toBeUndefined();
    });
    it('falls back to the nearest player only when the change is forced', () => {
        const striker = bench.find(n => natural(n) === 'ST')!, mid = bench.find(n => natural(n) === 'CM')!;
        expect(pickSub([striker, mid], 'CB', GOOD_FIT)).toBeUndefined();
        expect(pickSub([striker, mid], 'CB')).toBe(mid);
    });
});

describe('goalkeeper changes', () => {
    const { bench } = buildLineup(players, [], 'home');
    it('brings the backup keeper on for an attacker after a red card, then plays the free kick', () => {
        const backup = pickSub(bench, 'GK')!;
        const red = act({ type: 'red_card', team: 'home', player: starter(0) });
        const freeKick = act({ type: 'free_kick', team: 'away', player: DOM_SQUAD[5].name, restartOf: red.id });
        const sub = act({ type: 'substitution', team: 'home', player: starter(8), replacementPlayer: backup, newGoalkeeper: backup, next: freeKick });
        let s = { ...initialState, players, actions: [red] };
        s = gameReducer(s, { type: 'HOLD_PLAY', payload: sub });
        s = gameReducer(s, { type: 'PLAY_ON' });
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        const home = buildLineup(players, s.actions, 'home');
        expect(home.goalkeeper).toBe(backup);
        expect(home.slot[backup]).toBe(0);
        expect(home.onPitch).toHaveLength(10);
        expect(buildCommentary(s.actions).at(-1)!.text)
            .toBe(`FLBK need a keeper: ${surname(backup)} comes on in goal and ${surname(starter(8))} makes way.`);
        s = gameReducer(s, { type: 'PLAY_ON' });
        expect(s.pendingStoppage).toEqual(freeKick);
    });

    it('gives a sub the old spot of an outfielder who has to go in goal', () => {
        const sub = pickSub(bench, 'CB')!;
        const hurt = act({ type: 'injury', team: 'home', player: starter(0), replacementPlayer: sub, newGoalkeeper: starter(3) });
        const home = buildLineup(players, [hurt], 'home');
        expect(home.goalkeeper).toBe(starter(3));
        expect(home.slot[sub]).toBe(3);
        expect(home.onPitch).toHaveLength(11);
    });
});

describe('surname', () => {
    it('keeps a suffix with the name before it', () => {
        expect(['Beverly Yantez', 'Dennis Jr', 'Dennis Harris Jr.', 'Pelé'].map(surname)).toEqual(['Yantez', 'Dennis Jr', 'Harris Jr.', 'Pelé']);
    });
});

describe('coaches', () => {
    it('are drawn at random, never the same one twice', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 60; i++) {
            const { home, away } = drawCoaches();
            expect(COACHES).toContain(home);
            expect(COACHES).toContain(away);
            expect(home).not.toBe(away);
            seen.add(home);
        }
        expect(seen.size).toBeGreaterThan(1);
    });

    it('are named in the commentary, and bring their temperament to whichever team they get', () => {
        const start = (home: string, away: string) => gameReducer({ ...initialState, players }, {
            type: 'START_TOSS',
            payload: { winner: 'home', choice: 'kickoff', homeRightFirst: true, formations: { home: '4-3-3', away: '4-3-3' }, coaches: { home, away } },
        }).actions;
        const [a, b] = COACHES;
        const card = act({ type: 'bench_card', team: 'away', player: 'coach', benchCard: 'yellow', reason: 'protesting a decision' });
        const lines = buildCommentary([...start(a, b), card]);
        expect(lines[0].text).toBe(`FLBK line up in a 4-3-3 under ${a}.`);
        expect(lines[2].text).toBe(`DOM coach ${b} is booked for protesting a decision.`);
        expect(buildMoods(players, start(a, b), 0).coaches.home.personality).toEqual(buildMoods(players, start(b, a), 0).coaches.away.personality);
    });
});

describe('set-piece takers', () => {

    it('are all real squad members', () => {
        const names = [...FLBK_SQUAD, ...DOM_SQUAD].map(p => p.name);
        for (const side of ['home', 'away'] as const)
            for (const list of Object.values(SET_PIECE_TAKERS[side]) ) for (const n of list) expect(names).toContain(n);
    });

    it('go to the first choice on the pitch, then the next, then nobody in particular', () => {
        expect(takerFor('home', 'freeKick', ['Messi', 'Coriano'])).toBe('Coriano');
        expect(takerFor('home', 'penalty', ['Messi', 'Foisy'])).toBe('Messi');
        expect(takerFor('home', 'cornerLeft', ['Messi', 'Coriano'])).toBe('Messi');
        expect(takerFor('home', 'cornerRight', ['Foisy'])).toBeUndefined();
    });

    it('a corner is on the right or left of the attacking team, and swaps at half-time', () => {
        const sides = new Set<string>();
        for (let i = 0; i < 40; i++) {
            const c: GameAction = { id: `c${i}`, type: 'corner', team: 'home', player: 'x', minute: 10 };
            const first = cornerSide(c, true), second = cornerSide({ ...c, minute: 60 }, true);
            expect(first).not.toBe(second); // same flag, other end: their right is now their left
            expect(cornerSide({ ...c, team: 'away' }, true)).not.toBe(first);
            sides.add(first);
        }
        expect(sides.size).toBe(2);
    });
});
