import { GameAction, GameState } from '../types/game';

export type Side = 'home' | 'away';

export const TEAMS: Record<Side, { code: string; name: string }> = {
    home: { code: 'FLBK', name: 'Fallbrook Athletic' },
    away: { code: 'DOM', name: 'Dominion City' },
};

export const otherSide = (side: Side): Side => (side === 'home' ? 'away' : 'home');

/** Last word of a player's name, used in compact commentary. */
export const surname = (name: string) => name.trim().split(/\s+/).slice(-1)[0] ?? name;

/** Squad split used by the Mirage roster: first 26 names are FLBK, the rest DOM. */
export const SQUAD_SIZE = 26;
export const rosterFor = (players: string[], side: Side) =>
{
    const roster = side === 'home' ? players.slice(0, SQUAD_SIZE) : players.slice(SQUAD_SIZE);
    return roster.length > 0 ? roster : players;
};

export const isGoal = (a: GameAction) =>
    a.type === 'goal' || (a.type === 'penalty' && a.subAction === 'scored');

/** Stable 0–1 value derived from an action id, so text and positions don't change between renders. */
export const seeded = (id: string, salt = 0) =>
{
    let h = 2166136261 ^ salt;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) % 10000) / 10000;
};
const choose = <T,>(id: string, items: T[], salt = 0) => items[Math.floor(seeded(id, salt) * items.length)];

export type EventKind =
    'goal' | 'yellow' | 'red' | 'shot' | 'save' | 'sub' | 'injury' | 'corner' | 'foul' | 'offside' | 'poss' | 'altercation';

/** A card from an altercation, with second yellows already worked out. */
export type LineCard = { team: Side; player: string; red: boolean; secondYellow: boolean };

export type CommentaryLine = {
    id: string;
    minute: number;
    team: Side;
    kind: EventKind;
    text: string;
    /** Shot that reached the keeper without going in (counts as a save for the other side). */
    saved?: boolean;
    secondYellow?: boolean;
    /** Altercation cards, for stats and the timeline. */
    cards?: LineCard[];
};

export const formatMinute = (minute: number) => `${minute}'`;

/**
 * Walks the actions in order and turns each into a broadcast-style line.
 * Tracks the running score and bookings so lines can say "lead 2–1" or "second yellow".
 */
export const buildCommentary = (actions: GameAction[]): CommentaryLine[] =>
{
    const score = { home: 0, away: 0 };
    const yellows: Record<string, number> = {};

    const scoreLine = (team: Side) =>
    {
        const h = score.home, a = score.away;
        if (h === a) return `All square at ${h}–${a}.`;
        const leader: Side = h > a ? 'home' : 'away';
        const verb = leader === team ? 'lead' : 'pull one back,';
        return `${TEAMS[leader].code} ${verb} ${Math.max(h, a)}–${Math.min(h, a)}.`;
    };

    return actions.map((a) =>
    {
        const team = a.team as Side;
        const code = TEAMS[team].code;
        const p = surname(a.player);
        const r = a.replacementPlayer ? surname(a.replacementPlayer) : '';
        const gk = a.newGoalkeeper && a.newGoalkeeper !== a.replacementPlayer ? surname(a.newGoalkeeper) : '';
        const line = (kind: EventKind, text: string, extra: Partial<CommentaryLine> = {}): CommentaryLine =>
            ({ id: a.id, minute: a.minute, team, kind, text, ...extra });

        switch (a.type)
        {
            case 'goal':
                score[team]++;
                return line('goal', `Goal! ${p} ${choose(a.id, ['finishes low into the corner', 'heads it in at the back post', 'smashes it into the roof of the net', 'taps in from close range'])}. ${scoreLine(team)}`);
            case 'penalty':
                if (a.subAction === 'scored')
                {
                    score[team]++;
                    return line('goal', `Penalty scored. ${p} sends the keeper the wrong way. ${scoreLine(team)}`);
                }
                if (a.subAction === 'blocked') return line('shot', `Penalty saved! ${p} is denied from the spot.`, { saved: true });
                return line('shot', `${p} blazes the penalty over the bar.`);
            case 'shot_on_target':
                return line('shot', `${p} tests the keeper from ${choose(a.id, ['20 yards', 'the edge of the box', 'a tight angle', 'close range'])}. Held.`, { saved: true });
            case 'shot_off_target':
                return line('shot', `${p} ${choose(a.id, ['drags it wide', 'fires over', 'curls it just past the post', 'skies it'])}.`);
            case 'save':
                return line('save', `Big save from ${p} to keep ${TEAMS[otherSide(team)].code} out.`);
            case 'corner':
                return line('corner', `Corner to ${code}, won by ${p}.`);
            case 'foul':
                return line('foul', `Foul by ${p}.`);
            case 'offside':
                return line('offside', `Flag up. ${p} strays offside.`);
            case 'possession_change':
                return line('poss', `${code} win it back through ${p}.`);
            case 'substitution':
                return line('sub', r ? `${code} change: ${r} on, ${p} off.` : `${code} make a change. ${p} comes off.`);
            case 'yellow_card':
            {
                const key = `${team}:${a.player}`;
                yellows[key] = (yellows[key] ?? 0) + 1;
                if (yellows[key] >= 2) return line('red', `Second yellow for ${p}. ${code} are down a man.`, { secondYellow: true });
                return line('yellow', `${p} is booked for a late challenge.`);
            }
            case 'altercation':
            {
                const opp = a.opponent ? surname(a.opponent) : 'an opponent';
                const cards: LineCard[] = (a.cards ?? []).map(c => {
                    if (c.card === 'red') return { team: c.team, player: c.player, red: true, secondYellow: false };
                    const key = `${c.team}:${c.player}`;
                    yellows[key] = (yellows[key] ?? 0) + 1;
                    return { team: c.team, player: c.player, red: false, secondYellow: yellows[key] >= 2 };
                });
                const said = cards.map(c => {
                    const who = surname(c.player);
                    if (c.red) return `${who} is sent off!`;
                    if (c.secondYellow) return `That's a second yellow for ${who}, who is sent off!`;
                    return `${who} is booked.`;
                });
                const outcome = said.length ? said.join(' ') : 'The referee calms things down without a card.';
                return line('altercation', `Tempers flare! ${p} and ${opp} square up after the challenge. ${outcome}`, { cards });
            }
            case 'red_card':
                return line('red', `Straight red for ${p}! ${code} are down a man.${gk ? ` ${gk} goes in goal.` : ''}`);
            case 'injury':
                return line('injury', r
                    ? `${p} can't continue. ${r} replaces him.`
                    : `${p} limps off and ${code} have no changes left.${gk ? ` ${gk} goes in goal.` : ''}`);
            default:
                return line('foul', `${p}.`);
        }
    });
};

export type TeamStats = {
    goals: number; shots: number; onTarget: number; saves: number; corners: number;
    fouls: number; offsides: number; yellow: number; red: number; altercations: number;
};

export const computeStats = (lines: CommentaryLine[]): Record<Side, TeamStats> =>
{
    const blank = (): TeamStats => ({ goals: 0, shots: 0, onTarget: 0, saves: 0, corners: 0, fouls: 0, offsides: 0, yellow: 0, red: 0, altercations: 0 });
    const s = { home: blank(), away: blank() };
    lines.forEach((l) =>
    {
        const T = s[l.team], O = s[otherSide(l.team)];
        switch (l.kind)
        {
            case 'goal': T.goals++; T.shots++; T.onTarget++; break;
            case 'shot': T.shots++; if (l.saved) { T.onTarget++; O.saves++; } break;
            case 'save': T.saves++; O.shots++; O.onTarget++; break;
            case 'corner': T.corners++; break;
            case 'foul': T.fouls++; break;
            case 'offside': T.offsides++; break;
            case 'yellow': T.yellow++; break;
            case 'red': T.red++; if (l.secondYellow) T.yellow++; break;
            case 'altercation': T.altercations++; break;
        }
        for (const c of l.cards ?? []) {
            const C = s[c.team];
            if (c.red) C.red++;
            else { C.yellow++; if (c.secondYellow) C.red++; }
        }
    });
    return s;
};

/** Goalscorer labels for the scoreboard, e.g. "Okafor 23'" or "Rial 61' (pen)". */
export const scorersFor = (actions: GameAction[], side: Side) =>
    actions
        .filter(a => a.team === side && isGoal(a))
        .map(a => `${surname(a.player)} ${a.minute}'${a.type === 'penalty' ? ' (pen)' : ''}`);

export type MatchStatus = 'pre' | 'toss' | 'live' | 'paused' | 'ht' | 'ft';

export const getMatchStatus = (state: GameState): MatchStatus =>
{
    if (state.isGameOver) return 'ft';
    if (state.isHalftime) return 'ht';
    if (state.isTossing) return 'toss';
    if (state.isPlaying) return 'live';
    if (state.gameTime === 0 && state.actions.length === 0) return 'pre';
    return 'paused';
};

export const STATUS_LABEL: Record<MatchStatus, string> = {
    pre: 'Pre-match',
    toss: 'Coin toss',
    live: 'Live',
    paused: 'Paused',
    ht: 'Half-time',
    ft: 'Full-time',
};
