import { buildMoods, coachStance, emotionOf, fullTimeScene, keeperRage, moodKey, pickOutburst, speechFor, teamTalk } from '@/utils/emotions';
import { gameReducer, initialState } from '@/store/GameReducer';
import { buildCommentary } from '@/utils/gameUtils';
import { GameAction } from '@/types/game';

const players = [
    ...Array.from({ length: 26 }, (_, i) => `Home ${i + 1}`),
    ...Array.from({ length: 26 }, (_, i) => `Away ${i + 1}`),
];
let n = 0;
const act = (a: Partial<GameAction> & Pick<GameAction, 'type' | 'team' | 'player'>): GameAction =>
    ({ id: `a${n++}`, minute: 10, ...a });

/** Deterministic stand-in for Math.random. */
const rng = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('buildMoods', () => {
    it('gives a scorer a confidence boost and the other side a knock', () => {
        const before = buildMoods(players, [], 10);
        const after = buildMoods(players, [act({ type: 'goal', team: 'home', player: 'Home 9' })], 10);
        const scorer = moodKey('home', 'Home 9');
        expect(after.players[scorer].mood.confidence).toBeGreaterThan(before.players[scorer].mood.confidence);
        expect(after.players[moodKey('away', 'Away 5')].mood.happiness).toBeLessThan(before.players[moodKey('away', 'Away 5')].mood.happiness);
        expect(after.coaches.away.mood.stress).toBeGreaterThan(before.coaches.away.mood.stress);
    });

    it('tires players out over the match, and subs come on fresh', () => {
        const sub = act({ type: 'substitution', team: 'home', player: 'Home 7', replacementPlayer: 'Home 14', minute: 70 });
        const m = buildMoods(players, [sub], 90);
        expect(m.players[moodKey('home', 'Home 8')].mood.energy).toBeLessThan(70);
        expect(m.players[moodKey('home', 'Home 14')].mood.energy).toBeGreaterThan(80);
        expect(m.players[moodKey('home', 'Home 14')].onPitch).toBe(true);
    });

    it('lets frustration cool off over time', () => {
        const card = act({ type: 'yellow_card', team: 'away', player: 'Away 4', minute: 20 });
        const hot = buildMoods(players, [card], 20).players[moodKey('away', 'Away 4')].mood.frustration;
        const cool = buildMoods(players, [card], 60).players[moodKey('away', 'Away 4')].mood.frustration;
        expect(cool).toBeLessThan(hot);
    });

    it('knocks the confidence of a player the coach rants at', () => {
        const rant = act({ type: 'outburst', outburst: 'rant', team: 'home', player: 'coach', target: 'Home 6', targetTeam: 'home' });
        const before = buildMoods(players, [], 10).players[moodKey('home', 'Home 6')].mood.confidence;
        const after = buildMoods(players, [rant], 10).players[moodKey('home', 'Home 6')].mood.confidence;
        expect(after).toBeLessThan(before);
    });
});

describe('emotionOf', () => {
    const p = { ego: 0.9, temper: 0.9, humor: 0.9, dominance: 0.2, sensitivity: 0.2, stamina: 0.5 };
    it('picks the strongest emotion', () => {
        expect(emotionOf(p, { energy: 90, confidence: 50, frustration: 95, happiness: 50, jealousy: 0 })?.emotion).toBe('aggressive');
        expect(emotionOf(p, { energy: 10, confidence: 50, frustration: 10, happiness: 50, jealousy: 0 })?.emotion).toBe('tired');
        expect(emotionOf(p, { energy: 90, confidence: 50, frustration: 10, happiness: 50, jealousy: 0 })).toBeNull();
    });
    it("doesn't show tiredness for players off the pitch", () => {
        expect(emotionOf(p, { energy: 10, confidence: 50, frustration: 10, happiness: 50, jealousy: 0 }, false)).toBeNull();
    });
});

describe('coachStance', () => {
    const book = buildMoods(players, [], 10);
    it('celebrates their own goal and slumps at one conceded', () => {
        const goal = act({ type: 'goal', team: 'home', player: 'Home 9' });
        expect(coachStance(book.coaches.home, goal)).toBe('celebrate');
        expect(coachStance(book.coaches.away, goal)).toBe('dejected');
    });
    it('paces when stressed', () => {
        const c = { ...book.coaches.home, mood: { ...book.coaches.home.mood, stress: 80, happiness: 50 } };
        expect(coachStance(c)).toBe('pace');
    });
});

describe('outbursts', () => {
    it('come from someone on the pitch or the coach, and read as commentary', () => {
        // Rile everyone up so someone has something to say
        const actions = Array.from({ length: 6 }, (_, i) =>
            act({ type: 'yellow_card', team: 'home', player: `Home ${i + 2}`, minute: 30 + i }));
        const ev = pickOutburst(players, actions, 36, 'home', rng(7));
        expect(ev).not.toBeNull();
        expect(ev!.type).toBe('outburst');
        expect(ev!.player === 'coach' || players.slice(0, 26).includes(ev!.player)).toBe(true);
        expect(typeof speechFor(ev!)).toBe('string');
        const line = buildCommentary([...actions, ev!]).at(-1)!;
        expect(line.kind).toBe('mood');
        expect(line.text.length).toBeGreaterThan(10);
    });

    it('gives a half-time team talk with a tone', () => {
        const talk = teamTalk(players, [], 'away');
        expect(talk.outburst).toBe('teamtalk');
        expect(['rant', 'calm', 'inspire']).toContain(talk.tone);
        expect(buildCommentary([talk])[0].text).toMatch(/^Half-time/);
    });
});

describe('keeper rage', () => {
    it('has the beaten keeper yell at a defender', () => {
        const goal = act({ type: 'goal', team: 'home', player: 'Home 9' });
        const rage = keeperRage(players, [goal], goal)!;
        expect(rage.player).toBe('Away 1');
        expect(rage.outburst).toBe('blame');
        expect(rage.targetTeam).toBe('away');
        expect(players.slice(27, 32)).toContain(rage.target);
        expect(speechFor(rage)).not.toBe('');
        expect(buildMoods(players, [goal], 10).players[moodKey('away', 'Away 1')].mood.frustration).toBeGreaterThan(25);
    });

    it('follows a scored penalty in the reducer', () => {
        const pen = act({ type: 'penalty', team: 'away', player: 'Away 9', subAction: 'scored' });
        const s = gameReducer({ ...initialState, players, pendingStoppage: pen }, { type: 'COMPLETE_STOPPAGE' });
        expect(s.awayScore).toBe(1);
        expect(s.actions.map(a => a.type)).toEqual(['penalty', 'outburst']);
        expect(s.actions[1].player).toBe('Home 1');
    });
});

describe('full time after a draw', () => {
    // Start from a calm book and set the feelings we want to see
    const scene = (tweak: (b: ReturnType<typeof buildMoods>) => void) => {
        const book = buildMoods(players, [], 90);
        for (const f of Object.values(book.players)) { f.emotion = null; f.intensity = 0; }
        for (const c of Object.values(book.coaches)) c.mood.stress = 20;
        tweak(book);
        return fullTimeScene(book);
    };

    it('is all handshakes when nobody is feeling much', () => {
        const s = scene(() => {});
        expect(s.pairs).toEqual([]);
        expect(s.loners).toEqual([]);
        expect(s.coachRefuses).toBeNull();
    });

    it('pairs a hothead with the most wound-up opponent, FLBK first', () => {
        const s = scene(b => {
            Object.assign(b.players[moodKey('away', 'Away 6')], { emotion: 'aggressive', intensity: 80 });
            b.players[moodKey('home', 'Home 3')].mood.frustration = 90;
        });
        expect(s.pairs).toEqual([[moodKey('home', 'Home 3'), moodKey('away', 'Away 6')]]);
        expect(s.emoji[moodKey('away', 'Away 6')]).toBe('aggressive');
    });

    it('sends down and jealous players off alone, and keeps jokers in the groups', () => {
        const s = scene(b => {
            b.players[moodKey('home', 'Home 9')].emotion = 'sad';
            b.players[moodKey('away', 'Away 2')].emotion = 'jealous';
            b.players[moodKey('home', 'Home 7')].emotion = 'joker';
        });
        expect(s.loners.sort()).toEqual([moodKey('away', 'Away 2'), moodKey('home', 'Home 9')]);
        expect(s.loners).not.toContain(moodKey('home', 'Home 7'));
        expect(s.emoji[moodKey('home', 'Home 7')]).toBe('joker');
    });

    it('has a stressed, short-tempered coach skip the handshake', () => {
        const s = scene(b => { b.coaches.away.mood.stress = 80; b.coaches.away.personality.temper = 0.9; });
        expect(s.coachRefuses).toBe('away');
    });
});
