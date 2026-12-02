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
    /** Card shown to a substitute or coach: shown in the feed but not counted in player stats. */
    bench?: boolean;
    /** Altercation cards, for stats and the timeline. */
    cards?: LineCard[];
};

/** Why a player was booked or sent off. Fouls by default; dissent when they go after an official. */
export const YELLOW_REASONS = ['a late challenge', 'a cynical trip', 'time-wasting', 'pulling a shirt', 'a deliberate handball', 'a reckless tackle', 'stopping a counter-attack'];
export const RED_REASONS = ['serious foul play', 'violent conduct', 'denying an obvious goal-scoring chance', 'a two-footed lunge', 'an elbow off the ball'];
export const DISSENT_REASONS = {
    yellow: { referee: ['dissent, shouting at the referee', 'waving an imaginary card at the referee'], linesman: ['arguing with the linesman', 'dissent towards the linesman'] },
    red: { referee: ['abusive language towards the referee', 'confronting the referee'], linesman: ['swearing at the linesman', 'abusive language towards the linesman'] },
} as const;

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
                if (a.disallowed) {
                    const why = { offside: 'offside in the build-up', handball: 'a handball', foul: 'a foul on the keeper' }[a.varCheck?.reason ?? 'offside'];
                    return line('var', `No goal! VAR rules out ${p}'s strike for ${why}.`);
                }
                score[team]++;
                return line('goal', `Goal! ${p} ${choose(a.id, ['finishes low into the corner', 'heads it in at the back post', 'smashes it into the roof of the net', 'taps in from close range'])}. ${a.varCheck ? 'VAR confirms it. ' : ''}${scoreLine(team)}`);
            case 'penalty':
                if (a.subAction === 'scored')
                {
                    score[team]++;
                    return line('goal', `Penalty scored. ${p} sends the keeper the wrong way. ${scoreLine(team)}`);
                }
                if (a.subAction === 'blocked') return line('shot', `Penalty saved! ${p} is denied from the spot.`, { saved: true });
                return line('shot', `${p} blazes the penalty over the bar.`);
            case 'shot_on_target':
                return line('shot', `${p} tests the keeper from ${choose(a.id, ['20 yards', 'the edge of the box', 'a tight angle', 'close range'])}. ${a.parried ? 'Tipped round the post for a corner.' : 'Held.'}`, { saved: true });
            case 'shot_off_target':
                if (a.deflected) return line('shot', `${p}'s shot ${choose(a.id, ['takes a deflection', 'is blocked', 'clips a defender'])} and goes behind for a corner.`);
                return line('shot', `${p} ${choose(a.id, ['drags it wide', 'fires over', 'curls it just past the post', 'skies it'])}. Goal kick.`);
            case 'save':
                return line('save', `Big save from ${p} to keep ${TEAMS[otherSide(team)].code} out${a.parried ? ', pushed behind for a corner' : ''}.`);
            case 'corner':
                return line('corner', `Corner to ${code}. ${p} ${choose(a.id, ['whips it in', 'swings it to the back post', 'floats it to the near post', 'curls it into the six-yard box'])}.`);
            case 'foul':
                return line('foul', `Foul by ${p}.`);
            case 'offside':
                return line('offside', `Flag up. ${p} strays offside.`);
            case 'throw_in':
            {
                const outBy = a.opponent ? `${surname(a.opponent)} ${choose(a.id, ['overhits a pass', 'is bundled out of play', 'sees a pass run out', 'clears it into the stands'], 5)}. ` : '';
                return line('throw', `${outBy}Throw-in to ${code}. ${p} ${choose(a.id, ['takes it quickly', 'launches it long', 'finds a teammate down the line', 'takes it short'])}.`);
            }
            case 'free_kick':
                return line('poss', `Free kick to ${code}. ${p} ${choose(a.id, ['takes it quickly', 'knocks it forward', 'plays it into space', 'whips it in'])}.`);
            case 'keeper_release':
                return line('poss', `${p} ${seeded(a.id) < 0.35 ? 'rolls it out to a defender' : 'punts it upfield'}.`);
            case 'goal_kick':
                return line('poss', `Goal kick. ${p} ${choose(a.id, ['launches it long', 'goes long to halfway', 'clips it out to the wing', 'thumps it upfield'])}.`);
            case 'possession_change':
                return line('poss', `${code} win it back through ${p}.`);
            case 'substitution':
                return line('sub', r ? `${code} change: ${r} on, ${p} off.` : `${code} make a change. ${p} comes off.`);
            case 'yellow_card':
            {
                const key = `${team}:${a.player}`;
                yellows[key] = (yellows[key] ?? 0) + 1;
                const why = a.reason ?? choose(a.id, YELLOW_REASONS, 2);
                if (yellows[key] >= 2) return line('red', `Second yellow for ${p}, for ${why}. ${code} are down a man.`, { secondYellow: true });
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
                const said = (a.cards ?? []).map(c => `the ${TEAMS[c.team].code} coach ${c.card === 'red' ? 'is sent to the stands' : 'is booked'}`);
                const outcome = said.length ? `${said.join(' and ')}.` : 'the fourth official calms them down.';
                return line('altercation', `The two coaches square up on the touchline! After a word from the referee, ${outcome}`, { bench: true });
            }
            case 'bench_card':
            {
                const coach = a.player === 'coach';
                const who = coach ? `The ${code} coach` : `${p}, on the ${code} bench,`;
                return line(a.benchCard === 'red' ? 'red' : 'yellow', a.benchCard === 'red'
                    ? `${who} is sent to the stands for ${a.reason ?? 'dissent'}!`
                    : `${who} is booked for ${a.reason ?? 'dissent'}.`, { bench: true });
            }
            case 'tactics':
                return line('tactics', a.reason === 'chasing'
                    ? `${code} switch to a ${a.formation}, throwing bodies forward.`
                    : a.reason === 'protecting'
                        ? `${code} go to a ${a.formation} to protect the lead.`
                        : `${code} line up in a ${a.formation}.`, { bench: true });
            case 'outburst':
            {
                const t = a.target ? surname(a.target) : '';
                const coach = `The ${code} coach`;
                const text: string = (() => { switch (a.outburst) {
                    case 'yell': return choose(a.id, [`${p} is screaming at teammate ${t}!`, `${p} lets ${t} have it. Not happy at all.`, `${p} rounds on their own teammate ${t}.`]);
                    case 'trash': return choose(a.id, [`${p} is in ${t}'s ear, talking trash.`, `${p} has a few words for ${t}.`, `${p} and ${t} are exchanging pleasantries. Not pleasant ones.`]);
                    case 'joke': return choose(a.id, [`${p} is cracking jokes at ${t}'s expense. ${t} isn't laughing.`, `${p} winds up ${t} with a cheeky grin.`]);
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

/** Goalscorer labels for the scoreboard, e.g. "Okafor 23'" or "Rial 61' (pen)". */
export const scorersFor = (actions: GameAction[], side: Side) =>
    actions
        .filter(a => a.team === side && isGoal(a))
        .map(a => `${surname(a.player)} ${a.minute}'${a.type === 'penalty' ? ' (pen)' : ''}`);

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
