import { GameAction, OutburstKind } from '../types/game';
import { Side, TEAMS, isGoal, otherSide, rosterFor, seeded, surname } from './gameUtils';
import { XI_SIZE, buildLineup } from './lineup';
import { coachOf } from './squads';
import { DEFENSIVE, FORMATIONS, formationOf, isDefender, roleOf } from './formations';
import type { FormationName } from '../types/game';

/**
 * Emotions: every player and coach has a fixed personality (seeded from their name) and a mood that
 * the match pushes around. Like buildLineup, moods are worked out by replaying the events in order,
 * so they're the same on every render and need nothing extra in the game state.
 */

const SIDES: Side[] = ['home', 'away'];
const clamp100 = (v: number) => Math.max(0, Math.min(100, v));
/** Eases a value back toward its resting level over `dt` minutes (`keep` = share left after one minute). */
const settle = (v: number, rest: number, keep: number, dt: number) => rest + (v - rest) * keep ** dt;

// ── Players ──

export type Emotion = 'tired' | 'cocky' | 'aggressive' | 'jealous' | 'sad' | 'joker' | 'bully';

export const EMOTION_ICON: Record<Emotion, string> = {
    tired: '💤', cocky: '😏', aggressive: '😡', jealous: '😒', sad: '😢', joker: '😜', bully: '😈',
};
export const EMOTION_LABEL: Record<Emotion, string> = {
    tired: 'exhausted', cocky: 'cocky', aggressive: 'fuming', jealous: 'jealous', sad: 'down', joker: 'joking around', bully: 'bullying',
};

/** Fixed traits, 0–1. */
export type Personality = {
    ego: number; temper: number; humor: number; dominance: number; sensitivity: number; stamina: number;
};
/** Changes through the match, 0–100. `jealousOf` = the teammate they're jealous of. */
export type Mood = {
    energy: number; confidence: number; frustration: number; happiness: number; jealousy: number; jealousOf?: string;
};
export type PlayerFeeling = {
    side: Side; name: string; personality: Personality; mood: Mood;
    emotion: Emotion | null; intensity: number; onPitch: boolean;
};

/** How a goal is celebrated, picked by the scorer's personality: show-offs slide on their knees or take the shirt off (a booking). */
export type Celebration = NonNullable<GameAction['celebration']>;
export const celebrationFor = (goal: GameAction, keeper: boolean): Celebration => {
    const p = personalityFor((goal.ownGoal ? goal.assist : goal.player) ?? goal.player);
    const options: [Celebration, number][] = [
        ['corner', 4], ['bench', 3],
        ['slide', keeper ? 0 : 1 + p.ego * 2],
        ['shirt', keeper || goal.ownGoal ? 0 : 0.3 + p.ego * 0.7],
    ];
    let r = seeded(goal.id, 51) * options.reduce((t, [, w]) => t + w, 0);
    return (options.find(([, w]) => (r -= w) < 0) ?? options[0])[0];
};
/**
 * How a player takes being substituted: clapped off after a goal or a good game; livid if they've a big
 * ego or a temper and aren't enjoying it; otherwise a handshake with the coach.
 */
export const subReaction = (players: string[], actions: GameAction[], side: Side, player: string, minute: number): NonNullable<GameAction['reaction']> => {
    if (actions.some(a => a.team === side && a.player === player && isGoal(a) && !a.ownGoal)) return 'applauded';
    const f = buildMoods(players, actions, minute).players[moodKey(side, player)];
    if (!f) return 'fine';
    if (f.mood.confidence > 72) return 'applauded';
    if ((f.personality.ego > 0.6 || f.personality.temper > 0.65) && f.mood.happiness < 62) return 'angry';
    return 'fine';
};

/** Booked for taking the shirt off. */
export const SHIRT_OFF_REASON = 'taking the shirt off in celebration';

export const personalityFor = (name: string): Personality => ({
    ego: seeded(name, 101), temper: seeded(name, 102), humor: seeded(name, 103),
    dominance: seeded(name, 104), sensitivity: seeded(name, 105), stamina: seeded(name, 106),
});

/** Where confidence, frustration and happiness start and drift back to. */
const restFor = (p: Personality) => ({ confidence: 45 + p.ego * 30, frustration: p.temper * 15, happiness: 48 + p.humor * 22 });

/** The strongest emotion showing right now, if any, with how strongly (roughly 0–100). */
export const emotionOf = (p: Personality, m: Mood, onPitch = true): { emotion: Emotion; intensity: number } | null => {
    const options: [Emotion, number][] = [];
    if (onPitch && m.energy < 30) options.push(['tired', 100 - m.energy]);
    if (m.frustration > 60 && p.temper > 0.45) options.push(['aggressive', m.frustration + p.temper * 10]);
    if (m.jealousy > 35 && m.jealousOf) options.push(['jealous', m.jealousy + 20]);
    if (m.confidence > 76 && p.ego > 0.55) options.push(['cocky', m.confidence]);
    if (m.happiness < 30) options.push(['sad', 100 - m.happiness]);
    if (onPitch && p.dominance > 0.7 && m.confidence > 60 && m.frustration > 25) options.push(['bully', 50 + m.frustration / 2]);
    if (m.happiness > 68 && p.humor > 0.65) options.push(['joker', m.happiness]);
    if (options.length === 0) return null;
    const [emotion, intensity] = options.reduce((a, b) => (b[1] > a[1] ? b : a));
    return { emotion, intensity };
};

// ── Coaches ──

export type CoachPersonality = {
    temper: number; calm: number; ego: number; motivator: number; tactician: number; showman: number;
};
export type CoachMood = { stress: number; confidence: number; frustration: number; happiness: number };
export type CoachFeeling = { side: Side; personality: CoachPersonality; mood: CoachMood; sentOff: boolean };

/** Seeded from the coach's name, so they're the same person whichever team they're given (or from the club, if not drawn yet). */
export const coachPersonalityFor = (players: string[], side: Side, name?: string): CoachPersonality => {
    const id = name ? `coach:${name}` : `coach:${TEAMS[side].code}:${rosterFor(players, side)[0] ?? ''}`;
    return {
        temper: seeded(id, 201), calm: seeded(id, 202), ego: seeded(id, 203),
        motivator: seeded(id, 204), tactician: seeded(id, 205), showman: seeded(id, 206),
    };
};
const coachRest = (p: CoachPersonality) => ({ stress: 15 + (1 - p.calm) * 15, frustration: p.temper * 10 });

/** Where the coach is in the technical area, and what they're doing. */
export type CoachStance = 'sit' | 'stand' | 'pace' | 'shout' | 'argue' | 'celebrate' | 'dejected';

export const COACH_STANCE_LABEL: Record<CoachStance, string> = {
    sit: 'sitting calmly', stand: 'watching from the line', pace: 'pacing the technical area', shout: 'shouting instructions',
    argue: 'arguing with the fourth official', celebrate: 'celebrating', dejected: 'head in hands',
};
export const COACH_STANCE_ICON: Partial<Record<CoachStance, string>> = {
    pace: '😬', shout: '📣', argue: '😡', celebrate: '🙌', dejected: '😩',
};

export const coachSentOff = (actions: GameAction[], side: Side) => {
    const shown: ('yellow' | 'red')[] = [];
    for (const a of actions) {
        if (a.type === 'bench_card' && a.team === side && a.player === 'coach' && a.benchCard) shown.push(a.benchCard);
        if (a.type === 'coach_clash') for (const c of a.cards ?? []) if (c.team === side) shown.push(c.card);
    }
    return shown.includes('red') || shown.filter(c => c === 'yellow').length >= 2;
};

// ── Replay ──

export type MoodBook = { players: Record<string, PlayerFeeling>; coaches: Record<Side, CoachFeeling> };
export const moodKey = (side: Side, name: string) => `${side}:${name}`;

type Entry = { side: Side; name: string; p: Personality; m: Mood; enteredAt: number | null; leftAt: number | null };
type Delta = Partial<Record<'confidence' | 'frustration' | 'happiness' | 'jealousy', number>>;
type CoachDelta = Partial<Record<keyof CoachMood, number>>;

/** A mistake the coach (or a teammate) might yell about. */
const isMistake = (a: GameAction) =>
    a.type === 'shot_off_target' || a.type === 'offside' || a.type === 'foul' || a.type === 'yellow_card'
    || (a.type === 'penalty' && a.subAction !== 'scored') || (a.type === 'goal' && !!a.disallowed);

/** Replays the match up to minute `now` and returns every player's and coach's feelings. */
export const buildMoods = (players: string[], actions: GameAction[], now: number): MoodBook => {
    const book: Record<string, Entry> = {};
    for (const side of SIDES) {
        rosterFor(players, side).forEach((name, i) => {
            const p = personalityFor(name);
            const r = restFor(p);
            book[moodKey(side, name)] = {
                side, name, p, enteredAt: i < XI_SIZE ? 0 : null, leftAt: null,
                m: { energy: 100, confidence: r.confidence, frustration: r.frustration, happiness: r.happiness, jealousy: 0 },
            };
        });
    }
    const coaches = {} as Record<Side, { p: CoachPersonality; m: CoachMood }>;
    for (const side of SIDES) {
        const p = coachPersonalityFor(players, side, coachOf(actions, side));
        const r = coachRest(p);
        coaches[side] = { p, m: { stress: r.stress, confidence: 50, frustration: r.frustration, happiness: 50 } };
    }

    const get = (side: Side, name: string | undefined) => (name ? book[moodKey(side, name)] : undefined);
    const add = (e: Entry | undefined, d: Delta) => {
        if (!e) return;
        for (const k of Object.keys(d) as (keyof Delta)[]) e.m[k] = clamp100(e.m[k] + (d[k] ?? 0));
    };
    const addCoach = (side: Side, d: CoachDelta) => {
        const m = coaches[side].m;
        for (const k of Object.keys(d) as (keyof CoachMood)[]) m[k] = clamp100(m[k] + (d[k] ?? 0));
    };
    const onPitch = (side: Side, upTo: number) =>
        buildLineup(players, actions.slice(0, upTo), side).onPitch.map(n => get(side, n)).filter((e): e is Entry => !!e);

    const decay = (dt: number) => {
        if (dt <= 0) return;
        for (const e of Object.values(book)) {
            const r = restFor(e.p);
            e.m.confidence = settle(e.m.confidence, r.confidence, 0.985, dt);
            e.m.happiness = settle(e.m.happiness, r.happiness, 0.985, dt);
            e.m.frustration = settle(e.m.frustration, r.frustration, 0.95, dt);
            e.m.jealousy = settle(e.m.jealousy, 0, 0.96, dt);
            if (e.m.jealousy < 5) e.m.jealousOf = undefined;
        }
        for (const side of SIDES) {
            const { p, m } = coaches[side];
            const r = coachRest(p);
            m.stress = settle(m.stress, r.stress, 0.97, dt);
            m.frustration = settle(m.frustration, r.frustration, 0.95, dt);
            m.happiness = settle(m.happiness, 50, 0.985, dt);
            m.confidence = settle(m.confidence, 50, 0.985, dt);
        }
    };

    const score: Record<Side, number> = { home: 0, away: 0 };
    let clock = 0;
    actions.forEach((a, i) => {
        if (a.minute > clock) { decay(a.minute - clock); clock = a.minute; }
        const side = a.team, other = otherSide(side);
        const me = get(side, a.player);

        // Who's on the pitch changes: subs start their clock, players going off stop theirs
        if (a.replacementPlayer) {
            const sub = get(side, a.replacementPlayer);
            if (sub) { sub.enteredAt = a.minute; add(sub, { happiness: 15, confidence: 5 }); }
            if (me) me.leftAt = a.minute;
        }

        if (isGoal(a)) {
            score[side]++;
            // Own goal: whoever put it in is crushed, and there's no scorer on the other side to envy
            if (a.ownGoal) add(get(other, a.player), { confidence: -35, happiness: -30, frustration: 10 });
            else add(me, { confidence: 25, happiness: 20, frustration: -15 });
            for (const t of onPitch(side, i)) {
                if (t === me) continue;
                add(t, { happiness: 12, frustration: -8 });
                if (a.ownGoal) continue;
                // Big egos and sensitive types don't love someone else getting the glory
                const envy = t.p.ego > 0.6 || t.p.sensitivity > 0.65 ? 12 + t.p.ego * 20 : 0;
                if (envy && t.m.jealousy + envy > 20) { add(t, { jealousy: envy }); t.m.jealousOf = a.player; }
            }
            for (const o of onPitch(other, i)) add(o, { happiness: -12, frustration: 14, confidence: -5 });
            // The beaten keeper takes it personally
            add(get(other, buildLineup(players, actions.slice(0, i), other).goalkeeper), { confidence: -15, frustration: 25 });
            addCoach(side, { happiness: 22, stress: -12, confidence: 10, frustration: -10 });
            addCoach(other, { happiness: -18, stress: 18, frustration: 12, confidence: -10 });
        }

        switch (a.type) {
            case 'goal':
                if (a.disallowed) {
                    add(me, { frustration: 25, confidence: -5 });
                    for (const t of onPitch(side, i)) add(t, { frustration: 8 });
                    addCoach(side, { frustration: 25, stress: 8 });
                    addCoach(other, { happiness: 10, stress: -8 });
                }
                break;
            case 'penalty':
                addCoach(other, { frustration: 15, stress: 10 });
                if (a.subAction !== 'scored') {
                    add(me, { confidence: -20, frustration: 15, happiness: -8 });
                    addCoach(side, { frustration: 10 });
                }
                if (a.subAction === 'blocked') add(get(other, buildLineup(players, actions.slice(0, i), other).goalkeeper), { confidence: 20 });
                break;
            case 'shot_on_target': add(me, { confidence: 3 }); break;
            case 'shot_off_target':
                add(me, { confidence: me && me.p.ego > 0.6 ? -2 : -6, frustration: 8 });
                addCoach(side, { frustration: 4 });
                break;
            case 'save': add(me, { confidence: 12 }); break;
            case 'solo_run': {
                // The star's buzzing; everyone they went past is fuming (and more likely to foul next time)
                const n = a.beat?.length ?? 0;
                add(me, { confidence: 8 + n * 3, happiness: 6 + n * 2 });
                for (const b of a.beat ?? []) add(get(other, b), { frustration: 10, confidence: -5 });
                addCoach(other, { frustration: 4 + n * 2, stress: 3 + n });
                break;
            }
            case 'sweep': add(me, a.beaten ? { confidence: -10, frustration: 10 } : { confidence: 8 }); break;
            case 'possession_change': add(me, { confidence: 4 }); break;
            case 'offside': add(me, { frustration: 9 }); addCoach(side, { frustration: 4 }); break;
            case 'foul': add(me, { frustration: 10 }); break;
            case 'yellow_card': add(me, { frustration: 14, happiness: -5 }); addCoach(side, { frustration: 10 }); break;
            case 'red_card':
                add(me, { frustration: 25, happiness: -25 });
                if (me) me.leftAt = a.minute;
                addCoach(side, { frustration: 20, stress: 12 });
                break;
            case 'altercation':
                add(me, { frustration: 22 });
                add(get(other, a.opponent), { frustration: 22 });
                for (const c of a.cards ?? []) {
                    add(get(c.team, c.player), { frustration: 10 });
                    addCoach(c.team, { frustration: c.card === 'red' ? 20 : 10 });
                }
                break;
            case 'substitution':
                // Hooked: clapped off after a good game, otherwise nobody likes it, and some are livid
                if (a.reaction === 'applauded') add(me, { happiness: 5 });
                else if (a.reaction === 'angry') { add(me, { happiness: -22, frustration: 25 }); addCoach(side, { frustration: 6 }); }
                else add(me, { happiness: -18, frustration: me && me.p.ego > 0.6 ? 15 : 0 });
                break;
            case 'injury': add(me, { happiness: -25 }); if (me) me.leftAt = a.minute; break;
            case 'coach_clash': addCoach('home', { frustration: 15 }); addCoach('away', { frustration: 15 }); break;
            case 'bench_card': if (a.player === 'coach') addCoach(side, { frustration: 12 }); break;
            case 'outburst': {
                const tSide = a.targetTeam ?? side;
                const t = get(tSide, a.target);
                switch (a.outburst) {
                    case 'yell':
                    case 'blame':
                        add(t, t && t.p.temper > 0.6 ? { confidence: -10, frustration: 15 }
                            : t && t.p.sensitivity > 0.6 ? { confidence: -10, happiness: -12 } : { confidence: -10 });
                        add(me, { frustration: -10 }); // got it off their chest
                        break;
                    case 'trash': add(t, { frustration: 8 + (t?.p.temper ?? 0) * 10 }); add(me, { confidence: 4 }); break;
                    case 'joke':
                        add(t, { frustration: 5 });
                        for (const m of onPitch(side, i)) if (m !== me) add(m, { happiness: 5 });
                        break;
                    case 'bully': add(t, { confidence: -16, happiness: -10 }); add(me, { confidence: 5 }); break;
                    case 'sulk': add(me, { happiness: -5 }); break;
                    case 'showboat':
                        add(me, { confidence: 6 });
                        for (const o of onPitch(other, i)) add(o, { frustration: 6 });
                        break;
                    case 'rant':
                        add(t, t && t.p.temper > 0.6 ? { confidence: -12, frustration: 12 }
                            : t && t.p.sensitivity > 0.6 ? { confidence: -12, happiness: -12 } : { confidence: -12 });
                        addCoach(side, { frustration: -15, stress: -5 });
                        break;
                    case 'encourage': add(t, { confidence: 15, happiness: 10, frustration: -10 }); break;
                    case 'protest': addCoach(side, { frustration: -10 }); break;
                    case 'teamtalk':
                        for (const m of onPitch(side, i)) {
                            if (a.tone === 'rant') add(m, m.p.sensitivity > 0.6 ? { confidence: -12, happiness: -10, frustration: 8 } : { confidence: -6, frustration: 8 });
                            else if (a.tone === 'inspire') add(m, { confidence: 12, happiness: 12, frustration: -12 });
                            else add(m, { frustration: -25 });
                        }
                        break;
                }
                break;
            }
        }
    });
    decay(now - clock);

    const players_: Record<string, PlayerFeeling> = {};
    const lineups = { home: buildLineup(players, actions, 'home'), away: buildLineup(players, actions, 'away') };
    for (const e of Object.values(book)) {
        // Tiredness: minutes on the pitch, faster for low stamina; half-time gives a little back
        if (e.enteredAt !== null) {
            const end = Math.min(now, e.leftAt ?? now);
            const played = Math.max(0, end - e.enteredAt);
            const recovery = e.enteredAt <= 45 && end > 45 ? 12 : 0;
            e.m.energy = clamp100(100 - played * (0.5 + (1 - e.p.stamina) * 0.55) + recovery);
        }
        const on = lineups[e.side].onPitch.includes(e.name);
        const em = emotionOf(e.p, e.m, on);
        players_[moodKey(e.side, e.name)] = {
            side: e.side, name: e.name, personality: e.p, mood: { ...e.m }, onPitch: on,
            emotion: em?.emotion ?? null, intensity: em?.intensity ?? 0,
        };
    }

    const coachOut = {} as Record<Side, CoachFeeling>;
    for (const side of SIDES) {
        const { p, m } = coaches[side];
        const diff = score[side] - score[otherSide(side)];
        // The scoreline and the clock weigh on top of what's happened
        let stress = m.stress;
        if (diff < 0) stress += 14 * Math.min(3, -diff);
        if (Math.abs(diff) <= 1 && now >= 70) stress += (Math.min(now, 90) - 70) * 1.3;
        if (diff >= 2) stress -= 15;
        stress *= 1.2 - p.calm * 0.4;
        coachOut[side] = {
            side, personality: p, sentOff: coachSentOff(actions, side),
            mood: { ...m, stress: clamp100(stress), happiness: clamp100(m.happiness + (diff < 0 ? 10 * diff : 0)) },
        };
    }
    return { players: players_, coaches: coachOut };
};

/** How the coach is behaving, given their mood and what just happened (if it just happened). */
export const coachStance = (c: CoachFeeling, recent?: GameAction): CoachStance => {
    const { personality: p, mood: m, side } = c;
    if (recent) {
        if (isGoal(recent)) return recent.team === side ? 'celebrate' : 'dejected';
        // Changing the shape: out on the touchline, waving the players into position
        if (recent.type === 'tactics' && recent.team === side && recent.reason !== 'start') return 'shout';
        if (recent.type === 'outburst' && recent.player === 'coach' && recent.team === side) {
            return recent.outburst === 'protest' ? 'argue' : recent.outburst === 'teamtalk' ? 'stand' : 'shout';
        }
        if (recent.type === 'goal' && recent.disallowed) return recent.team === side ? 'argue' : 'celebrate';
        const againstUs = (recent.team === side && (recent.type === 'yellow_card' || recent.type === 'red_card'))
            || (recent.team !== side && recent.type === 'penalty')
            || (recent.type === 'altercation' && (recent.cards ?? []).some(k => k.team === side));
        if (againstUs) return m.frustration > 35 && p.temper > 0.45 ? 'argue' : 'shout';
        if (recent.team === side && isMistake(recent)) return p.temper > 0.6 ? 'shout' : 'stand';
    }
    if (m.happiness < 20) return 'dejected';
    if (m.stress >= 55) return 'pace';
    if (m.stress < 30 && p.calm > 0.45) return 'sit';
    return 'stand';
};

// ── Generating outbursts ──

const newId = () => Math.random().toString(36).slice(2, 11);
type Rand = () => number;
const pick = <T,>(list: T[], rand: Rand) => list[Math.floor(rand() * list.length)];
/** Weighted random pick: higher weight, more likely. */
export const weightedPick = <T,>(list: T[], weight: (t: T) => number, rand: Rand = Math.random): T | undefined => {
    const ws = list.map(t => Math.max(0, weight(t)));
    let r = rand() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0 && ws[i] > 0) return list[i]; }
    return list[list.length - 1];
};

/**
 * An emotional moment for one side, from whoever is feeling the most: a player acting on their
 * emotion, or the coach reacting from the touchline. Null if nobody's feeling much.
 */
export const pickOutburst = (players: string[], actions: GameAction[], minute: number, side: Side, rand: Rand = Math.random): GameAction | null => {
    const book = buildMoods(players, actions, minute);
    const other = otherSide(side);
    const L = buildLineup(players, actions, side), O = buildLineup(players, actions, other);
    const feel = (s: Side, n: string) => book.players[moodKey(s, n)];
    const mates = L.onPitch.map(n => feel(side, n)).filter(Boolean);
    const opps = O.onPitch.map(n => feel(other, n)).filter(Boolean);
    const base = { id: newId(), type: 'outburst' as const, team: side, minute };
    const make = (player: string, outburst: OutburstKind, target?: PlayerFeeling): GameAction =>
        ({ ...base, player, outburst, ...(target ? { target: target.name, targetTeam: target.side } : {}) });

    // The coach's options
    const coach = book.coaches[side];
    const mistake = [...actions].reverse().find(a => a.team === side && a.minute >= minute - 3 && isMistake(a) && L.onPitch.includes(a.player));
    const shaky = mates.filter(f => f.mood.confidence < 40).sort((a, b) => a.mood.confidence - b.mood.confidence)[0];
    type Option = { weight: number; make: () => GameAction };
    const options: Option[] = [];
    if (!coach.sentOff) {
        const cp = coach.personality, cm = coach.mood;
        if (mistake && cp.temper > 0.5) options.push({ weight: cm.frustration + cp.temper * 40, make: () => make('coach', 'rant', feel(side, mistake.player)) });
        if (cm.frustration > 45 && cp.temper > 0.4) options.push({ weight: cm.frustration, make: () => make('coach', 'protest') });
        if (shaky && cp.motivator > 0.55) options.push({ weight: 40 + cp.motivator * 30, make: () => make('coach', 'encourage', shaky) });
    }

    // Each player with a strong enough emotion acts on it
    for (const f of mates) {
        if (!f.emotion) continue;
        const others = mates.filter(m => m !== f);
        const mistakeBy = mistake && mistake.player !== f.name ? feel(side, mistake.player) : undefined;
        const act = (): GameAction => {
            switch (f.emotion) {
                case 'aggressive':
                    return rand() < 0.6 && others.length ? make(f.name, 'yell', mistakeBy ?? pick(others, rand)) : make(f.name, 'trash', pick(opps, rand));
                case 'cocky': return make(f.name, rand() < 0.5 ? 'trash' : 'showboat', pick(opps, rand));
                case 'joker': return make(f.name, 'joke', pick(opps, rand));
                case 'bully': {
                    const victims = rand() < 0.5 && others.length ? others : opps;
                    return make(f.name, 'bully', [...victims].sort((a, b) => a.mood.confidence - b.mood.confidence)[0]);
                }
                case 'jealous': return make(f.name, 'sulk', f.mood.jealousOf ? feel(side, f.mood.jealousOf) : undefined);
                case 'sad': return make(f.name, 'sulk');
                default: return make(f.name, 'tired');
            }
        };
        options.push({ weight: f.intensity, make: act });
    }

    // Characters act up even when calm: natural jokers, big egos, enforcers and hotheads
    for (const f of mates) {
        if (f.emotion) continue;
        const { humor, ego, dominance, temper } = f.personality;
        const others = mates.filter(m => m !== f);
        if (humor > 0.75) options.push({ weight: 12 + humor * 10, make: () => make(f.name, 'joke', pick(opps, rand)) });
        if (ego > 0.8) options.push({ weight: 10 + ego * 10, make: () => make(f.name, 'trash', pick(opps, rand)) });
        if (dominance > 0.85 && others.length) options.push({ weight: 8, make: () => make(f.name, 'bully', pick(others, rand)) });
        if (temper > 0.8 && mistake && mistake.player !== f.name) options.push({ weight: 15, make: () => make(f.name, 'yell', feel(side, mistake.player)) });
    }
    // A coach barking at a player who just made a mistake, even a calm one now and then
    if (!coach.sentOff && mistake && coach.personality.temper <= 0.5) {
        options.push({ weight: 8, make: () => make('coach', coach.personality.motivator > 0.5 ? 'encourage' : 'rant', feel(side, mistake.player)) });
    }
    if (options.length === 0) return null;
    return weightedPick(options, o => o.weight, rand)!.make();
};

/**
 * The keeper who's just been beaten loses it with the defenders in front of them. Seeded from the goal,
 * so the reducer can add it (penalties, VAR) as well as the event generator.
 */
export const keeperRage = (players: string[], actions: GameAction[], goal: GameAction): GameAction | null => {
    const side = otherSide(goal.team);
    const L = buildLineup(players, actions, side);
    if (!L.goalkeeper) return null;
    const shape = formationOf(actions, side);
    const defenders = L.onPitch.filter(n => n !== L.goalkeeper && (isDefender(roleOf(shape, L.slot[n])) || roleOf(shape, L.slot[n]) === 'DM'));
    const pool = defenders.length ? defenders : L.onPitch.filter(n => n !== L.goalkeeper);
    // After an own goal there's no doubt whose fault it was
    const target = goal.ownGoal ? goal.player : pool[Math.floor(seeded(goal.id, 41) * pool.length)];
    return {
        id: `${goal.id}-gk`, type: 'outburst', outburst: 'blame', team: side, player: L.goalkeeper, minute: goal.minute,
        ...(target ? { target, targetTeam: side } : {}),
    };
};

/** Half-time team talk: a rant if they're losing and the coach has a temper, a lift from a motivator, otherwise calm. */
export const teamTalk = (players: string[], actions: GameAction[], side: Side): GameAction => {
    const book = buildMoods(players, actions, 45);
    const c = book.coaches[side];
    const scored = (s: Side) => actions.filter(a => a.team === s && isGoal(a)).length;
    const losing = scored(side) < scored(otherSide(side));
    const tone = losing && c.personality.temper > 0.55 ? 'rant'
        : c.personality.motivator > 0.5 ? 'inspire' : 'calm';
    return { id: newId(), type: 'outburst', outburst: 'teamtalk', tone, team: side, player: 'coach', minute: 45 };
};

// ── What they say (speech bubbles) ──

const SPEECH: Record<OutburstKind, string[]> = {
    yell: ['PASS THE BALL!', 'Wake up, {t}!', 'What was that?!', 'Track back, {t}!'],
    trash: ['Is that all you got?', "You're in my pocket.", 'Too slow, {t}!', "Can't even see you."],
    joke: ['Nice touch… for a goalkeeper 😂', 'Did you get those boots today?', 'Mind the grass, {t}!'],
    bully: ['Out of my way.', 'Do your job, {t}!', "Don't look at me, {t}."],
    sulk: ['…', 'Whatever.', 'Oh, give it to {t} again then.'],
    tired: ['*gasp*', "I'm done…", 'Legs have gone…'],
    showboat: ['Watch this.', 'Olé!'],
    rant: ['{t}! What are you doing?!', 'TRACK BACK!', 'Concentrate, {t}!'],
    encourage: ['Head up, {t}!', 'Go again!', "Keep going, you've got this!"],
    protest: ['Are you blind?!', "That's never a card!", 'Come on, ref!'],
    teamtalk: [''],
    blame: ['WHO WAS MARKING?!', 'Wake up, {t}!', 'Do your job, {t}!', '{t}! Where were you?!'],
};
const STANCE_SPEECH: Partial<Record<CoachStance, string[]>> = {
    argue: ['Ref!? Come on!', 'Never!', 'Look at the replay!'],
    shout: ['Push up!', 'Keep it tight!', 'Switch it!'],
    celebrate: ['YES!', 'Get in!', 'Come on!'],
};

/** What the speaker says in their bubble. */
export const speechFor = (a: GameAction) => {
    const lines = SPEECH[a.outburst ?? 'sulk'];
    // Lines naming someone need a target; sulks with a target are jealousy
    const usable = a.outburst === 'sulk'
        ? lines.filter(l => l.includes('{t}') === !!a.target)
        : lines.filter(l => !l.includes('{t}') || a.target);
    const line = usable[Math.floor(seeded(a.id, 31) * usable.length)] ?? '';
    return line.replace('{t}', a.target ? surname(a.target) : '');
};
export const stanceSpeech = (stance: CoachStance, seed: string) => {
    const lines = STANCE_SPEECH[stance];
    return lines ? lines[Math.floor(seeded(seed, 33) * lines.length)] : null;
};

// ── Formations ──

/**
 * A change of shape during the match: losing after the hour, a coach throws bodies forward (sooner
 * when stressed or tactically minded); winning late, a calm coach shuts up shop with a back five.
 * Each is a small chance per roll, so it happens once in a while, not on the minute.
 */
export const tacticalChange = (players: string[], actions: GameAction[], minute: number, side: Side, rand: Rand = Math.random): GameAction | null => {
    if (minute < 55) return null;
    const current = formationOf(actions, side);
    const scored = (s: Side) => actions.filter(a => a.team === s && isGoal(a)).length;
    const diff = scored(side) - scored(otherSide(side));
    const coach = buildMoods(players, actions, minute).coaches[side];
    const { personality: p, mood: m } = coach;
    let target: FormationName | null = null, reason = '', chance = 0;
    if (diff < 0 && current !== '3-4-3') {
        target = current === '4-3-3' || rand() < 0.5 ? '3-4-3' : '4-3-3';
        reason = 'chasing';
        chance = 0.08 + (m.stress / 100) * 0.25 + p.tactician * 0.1;
    } else if (diff > 0 && minute >= 75 && !DEFENSIVE.includes(current)) {
        target = '5-3-2';
        reason = 'protecting';
        chance = 0.06 + p.calm * 0.15;
    }
    if (!target || !(target in FORMATIONS) || rand() > chance) return null;
    return { id: newId(), type: 'tactics', team: side, player: 'coach', minute, formation: target, reason };
};

// ── Full time ──

export type FullTimeScene = {
    /** Hotheads squaring up with an opponent: [FLBK player key, DOM player key]. */
    pairs: [string, string][];
    /** Players too down or too jealous to hang around: they walk off alone. */
    loners: string[];
    /** The emoji each of those shows (and the jokers, who stay in the groups laughing). */
    emoji: Record<string, Emotion>;
    /** A stressed, short-tempered coach refuses the handshake. */
    coachRefuses: Side | null;
    /** The referee isn't done at the whistle: cards for squaring up (by player key). */
    cards: Record<string, 'yellow' | 'red'>;
};

/**
 * Who does what at the final whistle of a draw, from how everyone feels: most mingle and shake
 * hands, but hotheads square up with an opponent (up to two pairs), down or jealous players walk
 * off alone, and a coach at the end of their tether skips the handshake.
 */
export const fullTimeScene = (book: MoodBook): FullTimeScene => {
    const on = Object.values(book.players).filter(f => f.onPitch);
    const key = (f: PlayerFeeling) => moodKey(f.side, f.name);
    const used = new Set<string>();
    const emoji: Record<string, Emotion> = {};
    const pairs: [string, string][] = [];

    const hotheads = on.filter(f => f.emotion === 'aggressive' || f.emotion === 'bully').sort((a, b) => b.intensity - a.intensity);
    for (const h of hotheads) {
        if (pairs.length >= 2 || used.has(key(h))) continue;
        // The most wound-up opponent still free takes the bait
        const rival = on.filter(f => f.side !== h.side && !used.has(key(f)))
            .sort((a, b) => b.mood.frustration - a.mood.frustration)[0];
        if (!rival) continue;
        used.add(key(h)); used.add(key(rival));
        const [home, away] = h.side === 'home' ? [h, rival] : [rival, h];
        pairs.push([key(home), key(away)]);
        emoji[key(h)] = h.emotion!;
        emoji[key(rival)] = rival.emotion ?? 'aggressive';
    }

    // Anyone in the squad who's down or jealous (subs who came off included) leaves on their own
    const loners = Object.values(book.players)
        .filter(f => (f.emotion === 'sad' || f.emotion === 'jealous') && !used.has(key(f)))
        .map(f => { emoji[key(f)] = f.emotion!; return key(f); });

    for (const f of on) if (f.emotion === 'joker' && !used.has(key(f))) emoji[key(f)] = 'joker';

    const fuming = (['home', 'away'] as Side[])
        .map(s => book.coaches[s])
        .filter(c => !c.sentOff && c.mood.stress >= 55 && c.personality.temper > 0.55)
        .sort((a, b) => b.mood.stress - a.mood.stress)[0];

    // The referee can still show cards after the whistle: usually to whoever started it
    const cards: Record<string, 'yellow' | 'red'> = {};
    for (const pair of pairs) {
        const [starter, other] = hotheads.some(h => key(h) === pair[0]) ? pair : [pair[1], pair[0]];
        const r = seeded(starter, 61);
        if (r < 0.12) cards[starter] = 'red';
        else if (r < 0.55) cards[starter] = 'yellow';
        if (seeded(other, 62) < 0.25) cards[other] = 'yellow';
    }

    return { pairs, loners, emoji, coachRefuses: fuming?.side ?? null, cards };
};

/** What happened after the final whistle, for the commentary, e.g. "Ramos and Messi square up after the final whistle. Ramos is booked." */
export const fullTimeLine = (scene: FullTimeScene): string | null => {
    if (!scene.pairs.length) return null;
    const nm = (k: string) => surname(k.slice(k.indexOf(':') + 1));
    const fights = scene.pairs.map(([h, a]) => `${nm(h)} and ${nm(a)}`).join(', and ');
    const cards = Object.entries(scene.cards).map(([k, c]) => `${nm(k)} is ${c === 'red' ? 'shown a red card' : 'booked'}`);
    return `${fights} square up after the final whistle.${cards.length ? ` ${cards.join('; ')}.` : ' The referee calms it down.'}`;
};

/**
 * Before kick-off, now and then a player with a temper and a big presence won't shake hands down the
 * line, and an opponent with a temper of their own squares up to them over it. Seeded from the match's
 * first entries, so it's the same all match. Both player keys, or null.
 */
export const handshakeSnub = (players: string[], actions: GameAction[]): { snub: string; rival: string } | null => {
    const start = actions.filter(a => a.type === 'tactics' && a.reason === 'start').map(a => a.id).join();
    if (!start || seeded(start, 71) > 0.35) return null;
    const xi = SIDES.flatMap(side => buildLineup(players, [], side).onPitch.map(name => ({ side, name, p: personalityFor(name) })));
    // One of the three hottest heads
    const top = xi.sort((a, b) => b.p.temper * b.p.dominance - a.p.temper * a.p.dominance)[Math.floor(seeded(start, 72) * 3)];
    const rival = xi.filter(x => x.side !== top?.side).sort((a, b) => b.p.temper - a.p.temper)[Math.floor(seeded(start, 73) * 2)];
    return top && rival ? { snub: moodKey(top.side, top.name), rival: moodKey(rival.side, rival.name) } : null;
};
