import React, { useMemo } from 'react';
import { GameActionType, GameState } from '../types/game';
import { Side, TEAMS, buildCommentary, foulLine, rangeOf, surname } from '../utils/gameUtils';

type RecentActionProps = {
    state: GameState;
};

/** Short heading for the lower third, by event type. */
const TITLE: Record<GameActionType, string> = {
    goal: 'Goal', yellow_card: 'Booking', red_card: 'Sent off', penalty: 'Penalty', corner: 'Corner', foul: 'Foul',
    substitution: 'Substitution', injury: 'Injury', offside: 'Offside', save: 'Save', possession_change: 'Turnover',
    shot_on_target: 'On target', shot_off_target: 'Off target', throw_in: 'Throw-in', goal_kick: 'Goal kick',
    free_kick: 'Free kick', keeper_release: 'Keeper', altercation: 'Flashpoint', bench_card: 'Touchline', coach_clash: 'Touchline clash',
    outburst: 'Heat of the moment', tactics: 'Tactics', sweep: 'Keeper off the line', solo_run: 'Solo run', drop_ball: 'Drop ball',
};
/** Outbursts get their own heading. */
const OUTBURST_TITLE: Record<string, string> = {
    yell: 'Losing it', trash: 'Trash talk', joke: 'Joker', bully: 'Bully', sulk: 'Sulking', tired: 'Running on empty',
    showboat: 'Showboating', rant: 'Touchline rant', encourage: 'Touchline', protest: 'Touchline', teamtalk: 'Team talk', blame: 'Keeper fuming',
};

type Third = { minute: number; team: Side; title: string; text: string; ownGoal?: boolean };

/**
 * Broadcast lower third along the bottom of the pitch: what's happening now (a stoppage being set up)
 * or the latest event, with the minute in the team's colour.
 */
const RecentAction: React.FC<RecentActionProps> = ({ state }) => {
    const { recentAction, actions, pendingStoppage: s } = state;

    const third = useMemo<Third | null>(() => {
        if (s) {
            const code = TEAMS[s.team].code;
            const who = surname(s.player);
            const base = { minute: s.minute, team: s.team };
            // Shot about to be hit (no telling how it ends)
            if (s.type === 'drop_ball') return { ...base, title: 'Drop ball', text: `Play stopped for the injury. The referee drops it for ${who}…` };
            if (s.type === 'solo_run') return { ...base, title: 'Solo run', text: `${who} picks it up and runs at the ${TEAMS[s.team === 'home' ? 'away' : 'home'].code} defence…` };
            if (s.spot && !s.struck) {
                const by = s.assist ? surname(s.assist) : who;
                const text = s.ownGoal === 'cross' ? `${by} drills a low cross into the box…`
                    : s.ownGoal === 'backpass' ? `${by} closes down ${who}…`
                    : s.header ? `The cross comes in for ${who}…`
                    : s.spot[0] < 0.52 ? `${by} looks up from inside their own half…`
                    : `${by} shoots from ${rangeOf(s.spot)}…`;
                return { ...base, title: 'Attack', text };
            }
            if (s.varCheck) return { ...base, title: 'VAR check', text: `${who}'s goal is under review for possible ${s.varCheck.reason}…` };
            if (s.type === 'free_kick') {
                const why = actions.find(a => a.id === s.restartOf);
                const reason = why?.type === 'offside' ? `Flag up, ${surname(why.player)} is offside.`
                    : why?.type === 'solo_run' ? `${surname(why.opponent ?? '')} brings down ${surname(why.player)}.`
                    : why?.type === 'foul' ? foulLine(why) : why ? `Foul by ${surname(why.player)}.` : '';
                return { ...base, title: 'Free kick', text: `${reason} ${who} stands over it…`.trim() };
            }
            if (s.type === 'corner') {
                const last = actions[actions.length - 1];
                const why = last?.parried ? 'Tipped round the post! ' : last?.deflected ? 'Off a defender and behind! ' : '';
                return { ...base, title: 'Corner', text: s.keeperUp ? `Everyone's up, even the keeper! ${who} to take it…` : `${why}${who} goes over to take it…` };
            }
            if (s.type === 'throw_in') return { ...base, title: 'Throw-in', text: `${s.opponent ? `${surname(s.opponent)} puts it out. ` : ''}${who} picks up the ball…` };
            if (s.type === 'goal_kick') return { ...base, title: 'Goal kick', text: `Wide! ${who} places it in the six-yard box…` };
            if (s.type === 'keeper_release') return { ...base, title: 'Keeper', text: `${who} gathers it and holds on…` };
            if (s.type === 'penalty') return { ...base, title: 'Penalty', text: `Penalty to ${code}! ${who} steps up…` };
            if (s.replacementPlayer) {
                const why = s.type === 'injury' ? `${who} is hurt and limps off.`
                    : s.reaction === 'applauded' ? `${who} is coming off to applause.`
                    : s.reaction === 'angry' ? `${who} is coming off, and isn't happy.` : `${who} is coming off.`;
                return { ...base, title: 'Substitution', text: `${why} ${surname(s.replacementPlayer)} waits to come on…` };
            }
        }
        if (!recentAction) return null;
        const line = buildCommentary(actions).find(l => l.id === recentAction.id);
        if (!line) return null;
        const title = recentAction.disallowed ? 'No goal' : recentAction.ownGoal ? 'Own goal'
            : recentAction.outburst ? OUTBURST_TITLE[recentAction.outburst] ?? TITLE.outburst : TITLE[recentAction.type];
        return { minute: line.minute, team: line.team, title, text: line.text, ownGoal: line.ownGoal };
    }, [s, recentAction, actions]);

    if (!third) return null;
    return (
        <div className="third" role="status">
            <span className={`third-min ${third.team}`}>{third.minute}&apos;</span>
            <span className="third-body">
                <span className="third-title">{third.title}{third.ownGoal ? ' for ' : ' · '}{TEAMS[third.team].code}</span>
                <span className="third-text">{third.text}</span>
            </span>
        </div>
    );
};

export default RecentAction;
