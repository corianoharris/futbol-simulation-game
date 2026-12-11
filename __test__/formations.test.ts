import { FORMATIONS, FORMATION_NAMES, formationOf, isDefender, isForward, positionLabel, positionOf, roleOf } from '@/utils/formations';
import { keeperRage, tacticalChange } from '@/utils/emotions';
import { buildCommentary } from '@/utils/gameUtils';
import { gameReducer, initialState } from '@/store/GameReducer';
import { GameAction } from '@/types/game';

const players = [
    ...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`),
];
let n = 0;
const act = (a: Partial<GameAction> & Pick<GameAction, 'type' | 'team' | 'player'>): GameAction =>
    ({ id: `f${n++}`, minute: 10, ...a });

describe('formations', () => {
    it('each has a keeper and ten outfield spots on the pitch', () => {
        for (const f of FORMATION_NAMES) {
            const spots = FORMATIONS[f];
            expect(spots).toHaveLength(11);
            expect(spots[0].role).toBe('GK');
            expect(spots.slice(1).every(s => s.role !== 'GK')).toBe(true);
            for (const { at: [d, l] } of spots) {
                expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(1);
                expect(l).toBeGreaterThan(0); expect(l).toBeLessThan(1);
            }
            // A back four has two centre-backs; a back three or five has three
            const centreBacks = spots.filter(s => s.role === 'CB').length;
            expect(centreBacks).toBe(f.startsWith('4') ? 2 : 3);
            expect(spots.filter(s => isDefender(s.role)).length).toBeGreaterThanOrEqual(4);
            // ...and someone up front to be caught offside
            expect(spots.some(s => isForward(s.role))).toBe(true);
        }
    });

    it('reads the current shape from the match diary, latest first', () => {
        expect(formationOf([], 'home')).toBe('4-3-3');
        const actions = [
            act({ type: 'tactics', team: 'home', player: 'coach', formation: '4-4-2', reason: 'start', minute: 0 }),
            act({ type: 'tactics', team: 'away', player: 'coach', formation: '3-5-2', reason: 'start', minute: 0 }),
            act({ type: 'tactics', team: 'home', player: 'coach', formation: '3-4-3', reason: 'chasing', minute: 70 }),
        ];
        expect(formationOf(actions, 'home')).toBe('3-4-3');
        expect(formationOf(actions, 'away')).toBe('3-5-2');
        expect(roleOf('4-3-3', 8)).toBe('W');
        expect(roleOf('3-5-2', 1)).toBe('WB');
    });

    it('logs both starting shapes at the toss, with commentary', () => {
        const s = gameReducer({ ...initialState, players }, {
            type: 'START_TOSS',
            payload: { winner: 'home', choice: 'kickoff', homeRightFirst: true, formations: { home: '4-3-3', away: '5-3-2' } },
        });
        expect(s.actions.map(a => [a.team, a.formation])).toEqual([['home', '4-3-3'], ['away', '5-3-2']]);
        expect(buildCommentary(s.actions)[0].text).toBe('FLBK line up in a 4-3-3.');
    });

    it('names positions with their flank', () => {
        const labels = (f: (typeof FORMATION_NAMES)[number]) => FORMATIONS[f].map((_, i) => positionLabel(f, i));
        expect(labels('4-3-3')).toEqual(['GK', 'RB', 'RCB', 'LCB', 'LB', 'DM', 'RCM', 'LCM', 'RW', 'ST', 'LW']);
        expect(labels('5-3-2')).toEqual(['GK', 'RWB', 'RCB', 'LCB', 'LWB', 'CB', 'RCM', 'LCM', 'ST', 'CM', 'ST']);
        expect(positionOf('3-4-3', 4)).toBe('LB');
        expect(positionOf('4-4-2', 7)).toBe('LW');
    });

    it('changes shape when chasing the game late on, never early', () => {
        const goal = act({ type: 'goal', team: 'away', player: 'Away 9', minute: 20 });
        const always = () => 0; // the dice always land on "yes"
        expect(tacticalChange(players, [goal], 40, 'home', always)).toBeNull();
        const change = tacticalChange(players, [goal], 70, 'home', always)!;
        expect(change.type).toBe('tactics');
        expect(change.formation).toBe('3-4-3');
        expect(change.reason).toBe('chasing');
        // Winning late: shut up shop
        const lead = tacticalChange(players, [goal], 80, 'away', always)!;
        expect(lead.formation).toBe('5-3-2');
        expect(buildCommentary([goal, lead]).at(-1)!.text).toMatch(/protect the lead/);
    });

    it('has the beaten keeper blame a defender in a back three too', () => {
        const start = act({ type: 'tactics', team: 'away', player: 'coach', formation: '3-5-2', reason: 'start', minute: 0 });
        const goal = act({ type: 'goal', team: 'home', player: 'Home 9' });
        const rage = keeperRage(players, [start, goal], goal)!;
        const slot = players.slice(18).indexOf(rage.target!);
        expect(['CB', 'WB', 'DM']).toContain(roleOf('3-5-2', slot));
    });
});
