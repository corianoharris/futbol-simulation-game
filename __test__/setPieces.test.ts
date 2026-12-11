import { SET_PIECE_ODDS, planSetPiece } from '@/utils/setPieces';
import { buildCommentary, computeStats } from '@/utils/gameUtils';
import { buildLineup } from '@/utils/lineup';
import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction, GameState } from '@/types/game';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
const corner: GameAction = { id: 'c', type: 'corner', team: 'home', player: 'Home 8', minute: 20 };
const freeKick: GameAction = { ...corner, id: 'f', type: 'free_kick' };
/** First roll picks the outcome, later ones who heads it. */
const roll = (...r: number[]) => () => r.shift() ?? 0.5;
/** Plays a kick and everything after it through the reducer, like the scoreboard's timers do. */
const playOut = (kick: GameAction) => {
    let s: GameState = { ...initialState, players };
    s = gameReducer(s, { type: 'STOP_PLAY', payload: kick });
    for (let i = 0; i < 6 && s.pendingStoppage; i++) {
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        s = gameReducer(s, { type: 'PLAY_ON' });
    }
    return s;
};

describe('set pieces', () => {
    it('can be headed in from a corner, and it counts', () => {
        const s = playOut(planSetPiece(corner, players, [], true, roll(0)));
        expect([s.homeScore, s.awayScore]).toEqual([1, 0]);
        const goal = s.actions.find(a => a.type === 'goal')!;
        expect(goal).toMatchObject({ header: true, from: 'corner', assist: 'Home 8', team: 'home' });
        expect(['Home 1', 'Home 8']).not.toContain(goal.player);
        const lines = buildCommentary(s.actions);
        expect(lines.find(l => l.kind === 'goal')!.text).toMatch(/corner/);
        expect(computeStats(lines).home).toMatchObject({ goals: 1, shots: 1, corners: 1 });
    });

    it('can go straight in from a free kick, scored by the taker', () => {
        const o = SET_PIECE_ODDS.free_kick;
        const s = playOut(planSetPiece(freeKick, players, [], true, roll(o.headerGoal + o.headerSaved + o.headerWide + 0.01)));
        expect(s.homeScore).toBe(1);
        expect(s.actions.find(a => a.type === 'goal')).toMatchObject({ player: 'Home 8', from: 'free_kick' });
    });

    it('gives the other keeper the ball after a save', () => {
        const s = playOut(planSetPiece(corner, players, [], true, roll(SET_PIECE_ODDS.corner.headerGoal + 0.01)));
        expect(s.homeScore).toBe(0);
        expect(s.actions.map(a => a.type)).toEqual(['corner', 'shot_on_target', 'keeper_release']);
        expect(s.actions[2]).toMatchObject({ team: 'away', player: 'Away 1' });
    });

    it('leaves long-range free kicks and cleared corners alone', () => {
        expect(planSetPiece(freeKick, players, [], false, roll(0))).toBe(freeKick);
        expect(planSetPiece(corner, players, [], true, roll(0.99))).toBe(corner);
    });

    it('lets a keeper who has gone up head one in, but never one who stayed back', () => {
        const up = { ...corner, keeperUp: true };
        const shooters = (k: GameAction) => Array.from({ length: 40 }, (_, i) => planSetPiece(k, players, [], true, roll(0, i / 40)).next!);
        expect(shooters(corner).some(a => a.player === 'Home 1')).toBe(false);
        const goal = shooters(up).find(a => a.player === 'Home 1')!;
        expect(goal.keeperUp).toBe(true);
        const s = playOut({ ...up, next: goal });
        expect(s.homeScore).toBe(1);
        expect(buildCommentary(s.actions).find(l => l.kind === 'goal')!.text).toMatch(/goalkeeper has scored/);
    });

    it('never involves a player who has been sent off', () => {
        const off: GameAction[] = ['Home 9', 'Home 10', 'Home 3'].map((player, i) => ({ id: `r${i}`, type: 'red_card', team: 'home', player, minute: 5 }));
        const on = buildLineup(players, off, 'home').onPitch;
        for (let i = 0; i < 50; i++) expect(on).toContain(planSetPiece(corner, players, off, true, roll(0, i / 50)).next!.player);
    });
});

describe('keeper out of the box', () => {
    it('is punished with an empty-net goal when the attacker gets there first', () => {
        const goal: GameAction = { id: 'g', type: 'goal', team: 'away', player: 'Away 10', minute: 30, from: 'sweep' };
        const sweep: GameAction = { id: 's', type: 'sweep', team: 'home', player: 'Home 1', opponent: 'Away 10', beaten: true, next: goal, minute: 30 };
        let s: GameState = { ...initialState, players };
        s = gameReducer(s, { type: 'ADD_ACTION', payload: sweep });
        s = gameReducer(s, { type: 'HOLD_PLAY', payload: goal });
        s = gameReducer(s, { type: 'PLAY_ON' });
        s = gameReducer(s, { type: 'COMPLETE_STOPPAGE' });
        expect([s.homeScore, s.awayScore]).toEqual([0, 1]);
        expect(buildCommentary(s.actions).map(l => l.text).join(' ')).toMatch(/races out .* empty net/);
    });

    it('is sent off for a second yellow, and the backup takes over', () => {
        const card = (id: string): GameAction => ({ id, type: 'yellow_card', team: 'home', player: 'Home 1', minute: 40, outOfBox: true, reason: 'handling the ball outside the box' });
        const sub: GameAction = { id: 'b', type: 'substitution', team: 'home', player: 'Home 9', replacementPlayer: 'Home 12', newGoalkeeper: 'Home 12', minute: 40 };
        const L = buildLineup(players, [card('1'), card('2'), sub], 'home');
        expect(L.sentOff.has('Home 1')).toBe(true);
        expect(L.goalkeeper).toBe('Home 12');
        expect(L.onPitch).toHaveLength(10);
    });
});
