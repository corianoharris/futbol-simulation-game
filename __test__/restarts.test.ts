import { goalKickPath, wallSize } from '@/components/Pitch';
import { GameAction } from '@/types/game';

describe('goal kicks', () => {
    it('never run the ball behind the goal, through the net', () => {
        for (let i = 0; i < 400; i++) {
            const shot: GameAction = { id: `s${i}`, type: 'shot_off_target', team: i % 2 ? 'home' : 'away', player: 'x', minute: 10 + (i % 80), spot: [0.85, 0.3 + (i % 7) * 0.06] };
            const kick: GameAction = { id: `k${i}`, type: 'goal_kick', team: i % 2 ? 'away' : 'home', player: 'gk', minute: shot.minute, restartOf: shot.id };
            const { shotEnd, out, placed } = goalKickPath(shot, kick, i % 3 === 0);
            const posts = (y: number) => y > 220 && y < 300;
            expect(posts(out[1])).toBe(false);
            // Same side of the goal as the shot went wide, so it never crosses the goal mouth behind the line
            expect(out[1] < 260).toBe(shotEnd[1] < 260);
            expect(placed[1] < 260).toBe(out[1] < 260);
            // ...and on its way back in, it crosses the line outside the posts
            const lineX = out[0] < 525 ? 25 : 1025, t = (lineX - out[0]) / (placed[0] - out[0]);
            expect(posts(out[1] + (placed[1] - out[1]) * t)).toBe(false);
        }
    });
});

describe('free-kick walls', () => {
    it('are big for close, central free kicks and small from wide or far out', () => {
        expect(wallSize(18, 5)).toBe(5);
        expect(wallSize(24, 10)).toBe(4);
        expect(wallSize(35, 10)).toBe(3);
        expect(wallSize(22, 40)).toBe(3);
        expect(wallSize(20, 55)).toBe(2);
        expect(wallSize(15, 75)).toBe(1);
    });
});

describe('fouls and drop balls', () => {
    const { buildCommentary } = jest.requireActual('../src/utils/gameUtils');
    it('say what the foul was', () => {
        const foul = (kind: GameAction['foul']): GameAction => ({ id: 'f', type: 'foul', team: 'home', player: 'Ramos', opponent: 'Messi', minute: 5, foul: kind });
        expect(buildCommentary([foul('high')])[0].text).toBe('Foul! Ramos catches Messi with a high boot.');
        expect(buildCommentary([foul('ankle')])[0].text).toBe("Foul! Ramos steps on Messi's ankle.");
        expect(buildCommentary([foul('slide')])[0].text).toMatch(/slides in from behind on Messi/);
    });
    it('a drop ball restarts play after an injury', () => {
        const drop: GameAction = { id: 'd', type: 'drop_ball', team: 'away', player: 'Pirlo', minute: 30, restartOf: 'i' };
        expect(buildCommentary([drop])[0]).toMatchObject({ kind: 'poss', text: 'Drop ball. The referee restarts play with Pirlo, and DOM keep it.' });
    });
});

describe('substitutions', () => {
    const { buildCommentary } = jest.requireActual('../src/utils/gameUtils');
    const { subReaction } = jest.requireActual('../src/utils/emotions');
    const players = [...Array.from({ length: 18 }, (_, i) => `Home ${i + 1}`), ...Array.from({ length: 18 }, (_, i) => `Away ${i + 1}`)];
    const sub = (reaction: GameAction['reaction']): GameAction => ({ id: 's', type: 'substitution', team: 'home', player: 'Home 9', replacementPlayer: 'Home 14', minute: 70, reaction });

    it('a scorer is applauded off', () => {
        const goal: GameAction = { id: 'g', type: 'goal', team: 'home', player: 'Home 9', minute: 20 };
        expect(subReaction(players, [goal], 'home', 'Home 9', 70)).toBe('applauded');
    });
    it('the commentary says how they took it', () => {
        expect(buildCommentary([sub('applauded')])[0].text).toBe('FLBK change: 9 is applauded off, 14 comes on.');
        expect(buildCommentary([sub('angry')])[0].text).toMatch(/^FLBK change: 9 is not happy about it\. .+ 14 comes on\.$/);
        expect(buildCommentary([sub('fine')])[0].text).toBe('FLBK change: 14 on, 9 off. A handshake with the coach.');
    });
});
