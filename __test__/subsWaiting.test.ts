import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction } from '@/types/game';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
const sub: GameAction = { id: 's1', type: 'substitution', team: 'home', player: 'Home 9', replacementPlayer: 'Home 15', minute: 30, reaction: 'fine' };
const base = { ...initialState, players, gameTime: 34 };

describe('substitutions wait for a stoppage', () => {
    it('waits at halfway while play goes on', () => {
        const s = gameReducer(base, { type: 'WAIT_SUB', payload: sub });
        expect(s.subsWaiting).toEqual([sub]);
        expect(s.actions).toHaveLength(0);
        expect(s.homeSubsUsed).toBe(0);
    });

    it('is made at the next dead ball, before the restart, at the minute it happens', () => {
        const foul: GameAction = { id: 'f1', type: 'foul', team: 'away', player: 'Away 5', minute: 34 };
        const freeKick: GameAction = { id: 'k1', type: 'free_kick', team: 'home', player: 'Home 10', minute: 34 };
        let s = gameReducer(base, { type: 'WAIT_SUB', payload: sub });
        s = gameReducer({ ...s, pendingStoppage: { ...foul, next: freeKick } }, { type: 'COMPLETE_STOPPAGE' });
        expect(s.subsWaiting).toEqual([]);
        expect(s.homeSubsUsed).toBe(1);
        expect(s.queuedStoppage).toMatchObject({ id: 's1', minute: 34, next: { id: 'k1' } });
    });

    it('keeps waiting through play that never stopped (a keeper rolling it out)', () => {
        const release: GameAction = { id: 'r1', type: 'keeper_release', team: 'away', player: 'Away 1', minute: 34 };
        let s = gameReducer(base, { type: 'WAIT_SUB', payload: sub });
        s = gameReducer({ ...s, pendingStoppage: release }, { type: 'COMPLETE_STOPPAGE' });
        expect(s.subsWaiting).toEqual([sub]);
        expect(s.queuedStoppage).toBeNull();
    });

    it('drops a change that no longer works (the player has already gone off)', () => {
        const red: GameAction = { id: 'c1', type: 'red_card', team: 'home', player: 'Home 9', minute: 33 };
        let s = gameReducer({ ...base, actions: [red] }, { type: 'WAIT_SUB', payload: sub });
        s = gameReducer(s, { type: 'HOLD_PLAY' });
        expect(s.subsWaiting).toEqual([]);
        expect(s.queuedStoppage).toBeNull();
        expect(s.homeSubsUsed).toBe(0);
    });
});
