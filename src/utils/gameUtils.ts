import { GameAction, GameState } from '../types/game';
import { DOM_SQUAD, FLBK_SQUAD, coachOf } from './squads';
import { shotYards } from './shooting';

export type Side = 'home' | 'away';

export const TEAMS: Record<Side, { code: string; name: string }> = {
    home: { code: 'FLBK', name: 'Fallbrook Athletic' },
    away: { code: 'DOM', name: 'Dominion City' },
};

export const otherSide = (side: Side): Side => (side === 'home' ? 'away' : 'home');

/** Last word of a player's name, used in compact commentary ("Dennis Jr" keeps both: "Jr" alone isn't a name). */
const lastName = (name: string) => {
    const words = name.trim().split(/\s+/);
    return words.slice(/^(jr|sr|ii|iii|iv)\.?$/i.test(words[words.length - 1]) ? -2 : -1).join(' ');
};
/** Surnames shared by more than one player in the squads (e.g. Victor and Connie Espinoza) */
const SHARED_SURNAMES = (() => {
    const seen = new Map<string, number>();
    [...FLBK_SQUAD, ...DOM_SQUAD].forEach(p => seen.set(lastName(p.name), (seen.get(lastName(p.name)) ?? 0) + 1));
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
})();
/** How the commentary names someone: the surname, with a first initial when two players share it ("V. Espinoza"). */
export const surname = (name: string) => {
    const last = lastName(name);
    const first = name.trim().split(/\s+/)[0];
    return SHARED_SURNAMES.has(last) && first !== last ? `${first[0]}. ${last}` : last;
};

/** Squad split used by the Mirage roster: first 18 names (XI plus bench) are FLBK, the rest DOM. */
export const SQUAD_SIZE = 18;
export const rosterFor = (players: string[], side: Side) =>
{
    const roster = side === 'home' ? players.slice(0, SQUAD_SIZE) : players.slice(SQUAD_SIZE);
    return roster.length > 0 ? roster : players;
};

export const isGoal = (a: GameAction) =>
    (a.type === 'goal' && !a.disallowed) || (a.type === 'penalty' && a.subAction === 'scored');

/** Stable 0–1 value derived from an action id, so text and positions don't change between renders. */
export const seeded = (id: string, salt = 0) =>
{
    let h = 2166136261 ^ salt;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return ((h >>> 0) % 10000) / 10000;
};
const choose = <T,>(id: string, items: T[], salt = 0) => items[Math.floor(seeded(id, salt) * items.length)];

export type EventKind =
    'goal' | 'yellow' | 'red' | 'shot' | 'save' | 'sub' | 'injury' | 'corner' | 'foul' | 'offside' | 'poss' | 'throw' | 'var' | 'altercation' | 'mood' | 'tactics';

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
    /** Own goal: counts for the team, but it wasn't their shot. */
    ownGoal?: boolean;
    /** Card shown to a substitute or coach: shown in the feed but not counted in player stats. */
    bench?: boolean;
    /** Altercation cards, for stats and the timeline. */
    cards?: LineCard[];
};

/** Why a keeper is booked outside the box, where they're like any other player. */
export const OUT_OF_BOX_REASONS = { yellow: ['handling the ball outside the box', 'bringing down the attacker outside the box'], red: ['denying a clear goal with a handball outside the box', 'taking out the attacker when through on goal'] };
/** Why a player was booked or sent off. Fouls by default; dissent when they go after an official. */
export const YELLOW_REASONS = ['a late challenge', 'a cynical trip', 'time-wasting', 'pulling a shirt', 'a deliberate handball', 'a reckless tackle', 'stopping a counter-attack'];
export const RED_REASONS = ['serious foul play', 'violent conduct', 'denying an obvious goal-scoring chance', 'a two-footed lunge', 'an elbow off the ball'];
export const DISSENT_REASONS = {
    yellow: { referee: ['dissent, shouting at the referee', 'waving an imaginary card at the referee'], linesman: ['arguing with the linesman', 'dissent towards the linesman'] },
    red: { referee: ['abusive language towards the referee', 'confronting the referee'], linesman: ['swearing at the linesman', 'abusive language towards the linesman'] },
} as const;

/** "close range", "the edge of the box" or "25 yards". */
export const rangeOf = (spot: [number, number]) => {
    const yards = shotYards(spot);
    return yards <= 8 ? 'close range' : yards >= 16 && yards <= 20 ? 'the edge of the box' : `${yards} yards`;
};
/** A goal hit with the foot in open play: short and specific, and the further out, the bigger the fuss. */
const strikeLine = (a: GameAction, p: string) => {
    const spot = a.spot!, yards = shotYards(spot);
    if (spot[0] < 0.52) return `From inside their own half! ${p} spots the keeper off the line and lobs it in from ${yards} yards!`;
    if (yards >= 35) return choose(a.id, [`From ${yards} yards! ${p} catches the keeper off the line!`, `From ${yards} yards! ${p}, top corner. Are you serious?`]);
    if (yards >= 25) return choose(a.id, [`What a strike! ${p} from ${yards} yards.`, `${p} lets fly from ${yards} yards. In off the bar!`, `${p} from ${yards} yards. Unstoppable.`]);
    if (yards >= 14) return choose(a.id, [`${p}, bottom corner from ${rangeOf(spot)}. The keeper never moved.`, `${p} picks a spot from ${rangeOf(spot)} and finds it.`, `${p} curls it in from ${rangeOf(spot)}. Beautiful.`]);
    if (yards <= 8) return choose(a.id, [`${p} taps it home.`, `${p} from close range. The keeper had no chance.`, `${p} pokes it in.`]);
    return choose(a.id, [`${p}, low into the corner.`, `${p} slots it past the keeper.`, `${p} smashes it into the roof of the net.`]);
};
const ownGoalLine = (a: GameAction, p: string) => {
    const by = a.assist ? surname(a.assist) : 'the attacker';
    if (a.ownGoal === 'backpass') return `Disaster! Under pressure from ${by}, ${p} plays it back and it rolls past the keeper!`;
    if (a.ownGoal === 'deflection') return `Oh no! ${by}'s shot takes a huge deflection off ${p} and wrong-foots the keeper!`;
    return a.from ? `Oh no! ${p} tries to clear ${by}'s ${a.from === 'corner' ? 'corner' : 'free kick'} and heads it into the wrong net!`
        : `Oh no! ${p} turns ${by}'s cross into the wrong net!`;
};

/** What a foul was, e.g. "Foul! Ramos catches Messi with a high boot." */
export const foulLine = (a: GameAction) => {
    const p = surname(a.player), v = a.opponent ? surname(a.opponent) : 'an opponent';
    switch (a.foul) {
        case 'slide': return `Foul! ${p} slides in from behind on ${v}.`;
        case 'high': return `Foul! ${p} catches ${v} with a high boot.`;
        case 'push': return `Foul! ${p} shoves ${v} in the back.`;
        case 'ankle': return `Foul! ${p} steps on ${v}'s ankle.`;
        case 'barge': return `Foul! ${p} knocks ${v} over.`;
        case 'trip': return `Foul! ${p} trips ${v}.`;
        default: return `Foul by ${p}.`;
    }
};

const NUMBER = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

export const formatMinute = (minute: number) => `${minute}'`;

/**
 * Walks the actions in order and turns each into a broadcast-style line.
 * Tracks the running score and bookings so lines can say "lead 2–1" or "second yellow".
 */
export const buildCommentary = (actions: GameAction[]): CommentaryLine[] =>
{
    const score = { home: 0, away: 0 };
    const yellows: Record<string, number> = {};
    // The story so far: who's scored how many, and who's missed a good chance
    const goalsBy: Record<string, number> = {};
    const missed = new Set<string>();

    // Where the match stands after a goal, and what it means
    const scoreLine = (team: Side, minute = 0) =>
    {
        const h = score.home, a = score.away;
        if (h === a) return minute >= 85 ? `${h}–${a}. Level, and late on!` : `All square at ${h}–${a}.`;
        const leader: Side = h > a ? 'home' : 'away';
        const lead = `${Math.max(h, a)}–${Math.min(h, a)}`, gap = Math.abs(h - a);
        if (leader !== team) return `${TEAMS[team].code} pull one back. ${TEAMS[leader].code} lead ${lead}.${gap === 1 && minute >= 60 ? " And suddenly it's a game." : ''}`;
        // Back in front from level
        if (gap === 1 && Math.min(h, a) > 0) return minute >= 85 ? `${TEAMS[team].code} lead ${lead}. Surely that's the winner!` : `${TEAMS[team].code} back in front, ${lead}.`;
        return `${TEAMS[team].code} lead ${lead}.`;
    };
    /** A goal's place in the scorer's day: a second, a hat-trick, or making up for a miss. */
    const tally = (side: Side, player: string) =>
    {
        const key = `${side}:${player}`, n = (goalsBy[key] = (goalsBy[key] ?? 0) + 1);
        if (n === 2) return ' Their second of the day.';
        if (n === 3) return ' Hat-trick!';
        if (n > 3) return ` That's ${n} for ${surname(player)}!`;
        return missed.has(key) ? ' Makes up for that miss earlier.' : '';
    };

    // In full: two coaches can share a surname
    const coachName = (side: Side) => coachOf(actions, side) ?? `the ${TEAMS[side].code} coach`;
    const coachTitle = (side: Side) => {
        const name = coachOf(actions, side);
        return name ? `${TEAMS[side].code} coach ${name}` : `The ${TEAMS[side].code} coach`;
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
            {
                if (a.disallowed) {
                    const why = { offside: 'offside in the build-up', handball: 'a handball', foul: 'a foul on the keeper' }[a.varCheck?.reason ?? 'offside'];
                    return line('var', `No goal! VAR rules it out for ${why}. ${p} can't believe it.`);
                }
                score[team]++;
                const after = (text: string) => `${text}${a.ownGoal ? '' : tally(team, a.player)} ${a.varCheck ? 'VAR confirms it. ' : ''}${scoreLine(team, a.minute)}`;
                if (a.ownGoal) return line('goal', after(`${ownGoalLine(a, p)} Own goal.`), { ownGoal: true });
                if (a.from === 'sweep') return line('goal', after(`${p} rolls it into the empty net. The keeper's stranded.`));
                if (a.keeperUp) return line('goal', after(`Unbelievable! The goalkeeper has scored! ${p} heads in ${a.assist ? `${surname(a.assist)}'s` : 'the'} corner.`));
                if (a.from) {
                    const by = a.assist ? `${surname(a.assist)}'s` : 'the';
                    const kind = a.from === 'corner' ? 'corner' : 'free kick';
                    return line('goal', after(a.header ? choose(a.id, [`${p} rises highest and heads in ${by} ${kind}.`, `${p} meets ${by} ${kind}. Header. Goal.`, `${p} glances in ${by} ${kind}.`])
                        : a.from === 'corner' ? `Straight in from the corner! ${p}, cheeky.`
                        : choose(a.id, [`${p} over the wall and in. What a free kick.`, `${p}, top corner from the free kick. Perfect.`, `${p} curls it round the wall. The keeper just watches.`])));
                }
                if (a.spot && !a.header) return line('goal', after(strikeLine(a, p)));
                return line('goal', after(a.header
                    ? choose(a.id, [`${p} rises and buries the header.`, `${p} gets a head on it. In!`, `${p} glances it in at the back post.`])
                    : choose(a.id, [`${p}, low into the corner.`, `${p} smashes it into the roof of the net.`, `${p} slots it past the keeper.`])));
            }
            case 'penalty':
                if (a.subAction === 'scored')
                {
                    score[team]++;
                    return line('goal', `${p} sends the keeper the wrong way. Penalty scored.${tally(team, a.player)} ${scoreLine(team, a.minute)}`);
                }
                missed.add(`${team}:${a.player}`);
                if (a.subAction === 'blocked') return line('shot', `Saved! ${p} is denied from the spot.`, { saved: true });
                return line('shot', `${p} blazes it over. A penalty, missed.`);
            case 'shot_on_target':
                if (a.from) return line('shot', a.header ? `${p}'s header, straight at the keeper.` : `${p} gets it over the wall. The keeper's equal to it.`, { saved: true });
                if (a.header) return line('shot', a.parried ? `${p}'s header is tipped over. Corner.` : `${p}'s header, straight into the keeper's arms.`, { saved: true });
                return line('shot', `${p} ${a.spot?.[0] && a.spot[0] < 0.52 ? 'tries to catch the keeper out from inside their own half' : `from ${a.spot ? rangeOf(a.spot) : choose(a.id, ['20 yards', 'the edge of the box', 'a tight angle', 'close range'])}`}. ${a.parried ? 'Tipped round the post. Corner.' : choose(a.id, ['Safe hands.', 'Straight at the keeper.', 'The keeper gathers it.'], 3)}`, { saved: true });
            case 'shot_off_target':
                missed.add(`${team}:${a.player}`);
                if (a.from) return line('shot', a.header ? `${p} gets up well but heads it wide.` : `${p} curls the free kick just wide.`);
                if (a.header) return line('shot', a.deflected ? `${p}'s header is blocked. Corner.` : `${p} heads it ${choose(a.id, ['over', 'wide'])}.`);
                if (a.deflected) return line('shot', `${p}'s shot ${choose(a.id, ['takes a deflection', 'is blocked', 'clips a defender'])}. Corner.`);
                return line('shot', `${p} ${choose(a.id, ['drags it wide', 'fires over', 'curls it just past the post', 'skies it'])}${a.spot ? ` from ${a.spot[0] < 0.52 ? 'inside their own half' : rangeOf(a.spot)}` : ''}.`);
            case 'save':
                return line('save', `What a save from ${p}!${a.parried ? ' Pushed behind for a corner.' : ` ${TEAMS[otherSide(team)].code} can't believe it.`}`);
            case 'solo_run':
            {
                const beat = (a.beat ?? []).map(surname), n = beat.length;
                const opp = a.opponent ? surname(a.opponent) : 'a defender';
                const run = n >= 6 ? `${p} has gone past ${NUMBER[n]} players! Unbelievable!`
                    : n >= 3 ? `${p} goes on a run! ${beat.slice(0, n).map((_, k) => NUMBER[k + 1]).join('… ').replace(/^o/, 'O')}!`
                    : n === 2 ? `${p} skips past ${beat[0]} and ${beat[1]}.` : `${p} dances past ${beat[0]}.`;
                const end = a.runEnd === 'tackled' ? ` ${opp} finally gets a foot in.`
                    : a.runEnd === 'fouled' ? ` ${opp} brings ${p} down.`
                    : a.runEnd === 'pass' ? ` Lays it off to ${a.target ? surname(a.target) : 'a teammate'}.`
                    : n >= 3 ? ' Now to shoot…' : ' Shoots…';
                return line('poss', `${run}${end}`);
            }
            case 'sweep':
            {
                const o = a.opponent ? surname(a.opponent) : 'the attacker';
                return line('poss', a.beaten
                    ? `${p} races out of the box, but ${o} gets there first and goes round the keeper!`
                    : choose(a.id, [`${p} races out of the box and clears it before ${o} can get there.`, `${p} comes out and beats ${o} to it with a sliding tackle.`, `${p} steps out of the box, chests it down and plays it simple.`]));
            }
            case 'corner':
                if (a.keeperUp) return line('corner', `Corner to ${code}, and the keeper has come up for it! ${p} swings it in.`);
                return line('corner', `Corner to ${code}. ${p} ${choose(a.id, ['whips it in', 'swings it to the back post', 'floats it to the near post', 'curls it into the six-yard box'])}.`);
            case 'foul':
                return line('foul', foulLine(a));
            case 'drop_ball':
                return line('poss', `Drop ball. The referee restarts play with ${p}, and ${code} keep it.`);
            case 'offside':
                return line('offside', `Flag up. ${p} strays offside.`);
            case 'throw_in':
            {
                const outBy = a.opponent ? `${surname(a.opponent)} ${choose(a.id, ['overhits a pass', 'is bundled out of play', 'sees a pass run out', 'clears it into the stands'], 5)}. ` : '';
                return line('throw', `${outBy}Throw-in to ${code}. ${p} ${choose(a.id, ['takes it quickly', 'launches it long', 'finds a teammate down the line', 'takes it short'])}.`);
            }
            case 'free_kick':
                if (a.next?.from) return line('poss', `Free kick to ${code}. ${p} ${a.next.header ? 'whips it into the box' : 'goes for goal'}.`);
                return line('poss', `Free kick to ${code}. ${p} ${choose(a.id, ['takes it quickly', 'knocks it forward', 'plays it into space', 'whips it in'])}.`);
            case 'keeper_release':
                return line('poss', `${p} ${seeded(a.id) < 0.35 ? 'rolls it out to a defender' : 'punts it upfield'}.`);
            case 'goal_kick':
                return line('poss', `Goal kick. ${p} ${choose(a.id, ['launches it long', 'goes long to halfway', 'clips it out to the wing', 'thumps it upfield'])}.`);
            case 'possession_change':
                return line('poss', `${code} win it back through ${p}.`);
            case 'substitution':
                if (r && a.newGoalkeeper === a.replacementPlayer) return line('sub', `${code} need a keeper: ${r} comes on in goal and ${p} makes way.`);
                if (!r) return line('sub', `${code} make a change. ${p} comes off.`);
                if (a.reaction === 'applauded') return line('sub', `${code} change: ${p} is applauded off, ${r} comes on.`);
                if (a.reaction === 'angry') return line('sub', `${code} change: ${p} is not happy about it. ${choose(a.id, ['Kicks a water bottle on the way off.', 'Walks straight past the coach.', 'Throws both arms up in disbelief.'])} ${r} comes on.`);
                return line('sub', `${code} change: ${r} on, ${p} off. A handshake with the coach.`);
            case 'yellow_card':
            {
                const key = `${team}:${a.player}`;
                yellows[key] = (yellows[key] ?? 0) + 1;
                const why = a.reason ?? choose(a.id, YELLOW_REASONS, 2);
                if (yellows[key] >= 2) return line('red', `Second yellow for ${p}, for ${why}. ${code} are down a man.${gk ? ` ${gk} goes in goal.` : ''}`, { secondYellow: true });
                return line('yellow', `${p} is booked for ${why}.`);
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
                // Short: "Tempers flare! A and B square up. Both booked." / "A booked." / "A sent off!"
                const plain = cards.filter(c => !c.red && !c.secondYellow);
                const said = plain.length === 2 ? ['Both booked.'] : plain.map(c => `${surname(c.player)} booked.`);
                for (const c of cards) {
                    if (c.red) said.push(`${surname(c.player)} sent off!`);
                    else if (c.secondYellow) said.push(`${surname(c.player)} sent off (second yellow)!`);
                }
                const outcome = said.length ? said.join(' ') : 'Ref calms it down.';
                return line('altercation', `Tempers flare! ${p} and ${opp} square up. ${outcome}`, { cards });
            }
            case 'coach_clash':
            {
                const said = (a.cards ?? []).map(c => `${coachName(c.team)} ${c.card === 'red' ? 'is sent to the stands' : 'is booked'}`);
                const outcome = said.length ? `${said.join(' and ')}.` : 'the fourth official calms them down.';
                return line('altercation', `Tempers flare on the touchline! ${coachTitle('home')} and ${coachName('away')} square up. After a word from the referee, ${outcome}`, { bench: true });
            }
            case 'bench_card':
            {
                const coach = a.player === 'coach';
                const who = coach ? coachTitle(team) : `${p}, on the ${code} bench,`;
                return line(a.benchCard === 'red' ? 'red' : 'yellow', a.benchCard === 'red'
                    ? `${who} is sent to the stands for ${a.reason ?? 'dissent'}!`
                    : `${who} is booked for ${a.reason ?? 'dissent'}.`, { bench: true });
            }
            case 'tactics':
                return line('tactics', a.reason === 'chasing'
                    ? `${code} switch to a ${a.formation}, throwing bodies forward.`
                    : a.reason === 'protecting'
                        ? `${code} go to a ${a.formation} to protect the lead.`
                        : `${code} line up in a ${a.formation}${a.coach ? ` under ${a.coach}` : ''}.`, { bench: true });
            case 'outburst':
            {
                const t = a.target ? surname(a.target) : '';
                const coach = coachTitle(team);
                const text: string = (() => { switch (a.outburst) {
                    case 'yell': return choose(a.id, [`${p} is screaming at teammate ${t}!`, `${p} lets ${t} have it. Not happy at all.`, `${p} rounds on their own teammate ${t}.`]);
                    case 'trash': return choose(a.id, [`${p} is in ${t}'s ear, talking trash.`, `${p} has a few words for ${t}.`, `${p} and ${t} are exchanging pleasantries. Not pleasant ones.`]);
                    case 'joke': return choose(a.id, [`${p} is cracking jokes at ${t}'s expense. ${t} isn't laughing.`, `${p} teases ${t} with a cheeky grin.`]);
                    case 'bully': return choose(a.id, [`${p} is throwing their weight around, shoving ${t}.`, `${p} is picking on ${t}, who looks rattled.`]);
                    case 'sulk': return t
                        ? choose(a.id, [`${p} is sulking. Hasn't passed to ${t} since that goal.`, `${p} looks jealous of all the attention ${t} is getting.`])
                        : choose(a.id, [`${p}'s head has dropped.`, `${p} looks down, going through the motions.`]);
                    case 'blame': return choose(a.id, [`${p} is livid, screaming at ${t} after that one.`, `${p} goes after ${t}: who was marking?!`, `${p} boots the post and lays into ${t}.`]);
                    case 'tired': return choose(a.id, [`${p} is out on their feet, hands on knees.`, `${p} is blowing hard. The legs have gone.`]);
                    case 'showboat': return `${p} showboats with a flick over ${t || 'an opponent'}. ${TEAMS[otherSide(team)].code} aren't impressed.`;
                    case 'rant': return choose(a.id, [`${coach} is screaming at ${t} from the touchline.`, `${coach} is furious with ${t}.`]);
                    case 'encourage': return `${coach} claps and encourages ${t}. Head up.`;
                    case 'protest': return choose(a.id, [`${coach} is giving the fourth official an earful.`, `${coach} can't believe what they're seeing.`]);
                    case 'teamtalk': return a.tone === 'rant' ? `Half-time: ${coach} is reportedly furious in the dressing room.`
                        : a.tone === 'inspire' ? `Half-time: ${coach} fires up the dressing room.`
                        : `Half-time: ${coach} calmly reorganises at the break.`;
                    default: return `${p} is feeling it.`;
                } })();
                return line('mood', text, { bench: a.player === 'coach' });
            }
            case 'red_card':
                return line('red', `Straight red for ${p} for ${a.reason ?? choose(a.id, RED_REASONS, 2)}! ${code} are down a man.${gk ? ` ${gk} goes in goal.` : ''}`);
            case 'injury':
                return line('injury', r
                    ? `${p} can't continue. ${gk ? `${gk} goes in goal and ${r} comes on.` : `${r} comes on${a.newGoalkeeper ? ' in goal' : ''}.`}`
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
            case 'goal': T.goals++; if (!l.ownGoal) { T.shots++; T.onTarget++; } break;
            case 'shot': T.shots++; if (l.saved) { T.onTarget++; O.saves++; } break;
            case 'save': T.saves++; O.shots++; O.onTarget++; break;
            case 'corner': T.corners++; break;
            case 'foul': T.fouls++; break;
            case 'offside': T.offsides++; break;
            case 'yellow': if (!l.bench) T.yellow++; break;
            case 'red': if (!l.bench) { T.red++; if (l.secondYellow) T.yellow++; } break;
            case 'altercation': if (!l.bench) T.altercations++; break;
        }
        for (const c of l.cards ?? []) {
            const C = s[c.team];
            if (c.red) C.red++;
            else { C.yellow++; if (c.secondYellow) C.red++; }
        }
    });
    return s;
};

/** Goalscorer labels for the scoreboard, e.g. "Okafor 23'" Rial 61' (pen)" or "Jordan 34' (OG)". */
export const scorersFor = (actions: GameAction[], side: Side) =>
    actions
        .filter(a => a.team === side && isGoal(a))
        .map(a => `${surname(a.player)} ${a.minute}'${a.type === 'penalty' ? ' (pen)' : a.ownGoal ? ' (OG)' : ''}`);

/** What came of the coin toss, e.g. "FLBK win the toss and take the kick-off. DOM choose to attack right." */
export const tossLine = (state: GameState) =>
{
    const w = state.tossWinner;
    if (!w) return '';
    const o = otherSide(w);
    const wRight = (w === 'home') === state.homeRightFirst;
    return state.tossChoice === 'kickoff'
        ? `${TEAMS[w].code} win the toss and take the kick-off. ${TEAMS[o].code} choose to attack ${wRight ? 'left' : 'right'}.`
        : `${TEAMS[w].code} win the toss and choose to attack ${wRight ? 'right' : 'left'}. ${TEAMS[o].code} kick off.`;
};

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
