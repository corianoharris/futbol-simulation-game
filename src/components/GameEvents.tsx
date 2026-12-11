import React, { useMemo } from 'react';
import { GameState } from '../types/game';
import { EventKind, TEAMS, buildCommentary, isGoal, otherSide, Side, surname, tossLine } from '../utils/gameUtils';
import { buildMoods, fullTimeLine, fullTimeScene, handshakeSnub } from '../utils/emotions';

type GameEventsProps = {
    state: GameState;
};

const GLYPH: Record<EventKind, string> = {
    goal: 'g-goal', yellow: 'g-yellow', red: 'g-red', shot: 'g-dot', save: 'g-dot', sub: 'g-sub',
    injury: 'g-sub', corner: 'g-flag', foul: 'g-dot', offside: 'g-flag', poss: 'g-dot', throw: 'g-dot', var: 'g-flag', altercation: 'g-clash', mood: 'g-mood', tactics: 'g-flag',
};

type FeedItem =
    | { kind: 'event'; id: string; minute: number; team: Side; event: EventKind; text: string }
    | { kind: 'system'; id: string; minute: number | null; text: string };

/** Commentary feed, newest first, with kick-off, half-time and full-time lines. */
const GameEvents: React.FC<GameEventsProps> = ({ state }) => {
    const toss = tossLine(state);
    const items = useMemo(() => {
        const lines = buildCommentary(state.actions);
        const firstHalf = lines.filter(l => l.minute <= 45);
        const secondHalf = lines.filter(l => l.minute > 45);
        const toItem = (l: (typeof lines)[number]): FeedItem =>
            ({ kind: 'event', id: l.id, minute: l.minute, team: l.team, event: l.kind, text: l.text });

        const out: FeedItem[] = [];
        const k = state.kickoffTeam;
        // Not until the coin has landed and the winner has chosen
        const tossDone = !state.isTossing || !['tunnel', 'walkout', 'lineup', 'toss'].includes(state.preMatch ?? 'tunnel');
        if (k && tossDone) out.push({ kind: 'system', id: 'ko', minute: null, text: toss });
        const snub = state.gameTime > 0 ? handshakeSnub(state.players, state.actions) : null;
        const nm = (k: string) => surname(k.slice(k.indexOf(':') + 1));
        if (snub) out.push({ kind: 'system', id: 'snub', minute: null, text: `${nm(snub.snub)} refuses to shake hands with ${nm(snub.rival)} before kick-off. They square up and the referee steps in.` });
        out.push(...firstHalf.map(toItem));

        const reachedHalftime = state.isHalftime || state.gameTime > 45 || secondHalf.length > 0;
        if (reachedHalftime) {
            const firstHalfGoals = state.actions.filter(a => a.minute <= 45 && isGoal(a));
            const h = firstHalfGoals.filter(a => a.team === 'home').length;
            const a = firstHalfGoals.filter(a => a.team === 'away').length;
            out.push({ kind: 'system', id: 'ht', minute: 45, text: `Half-time: FLBK ${h}–${a} DOM.` });
        }
        if (state.gameTime > 45 && !state.isHalftime) {
            const second = k ? otherSide(k) : 'away';
            out.push({ kind: 'system', id: 'sh', minute: 46, text: `Second half underway. ${TEAMS[second].code} kick off.` });
        }
        out.push(...secondHalf.map(toItem));
        if (state.isGameOver) {
            out.push({ kind: 'system', id: 'ft', minute: 90, text: `Full-time: FLBK ${state.homeScore}–${state.awayScore} DOM.` });
            const after = fullTimeLine(fullTimeScene(buildMoods(state.players, state.actions, state.gameTime)));
            if (after) out.push({ kind: 'system', id: 'ft-scuffle', minute: 90, text: after });
        }
        return out.reverse();
    }, [state.actions, state.gameTime, state.isHalftime, state.kickoffTeam, toss, state.isGameOver, state.homeScore, state.awayScore, state.players, state.isTossing, state.preMatch]);

    const count = state.actions.length;

    return (
        <section className="card comm">
            <div className="sec-h">
                <h2>Commentary</h2>
                <span className="label">{count} event{count === 1 ? '' : 's'}</span>
            </div>
            <ul className="feed">
                {items.length === 0 && <li><span className="empty">Press Kick off to start the match.</span></li>}
                {items.map(item => item.kind === 'event' ? (
                    <li key={item.id} className={item.event === 'goal' ? 'is-goal' : undefined}>
                        <span className="min">{item.minute}&apos;</span>
                        <i className={`g ${GLYPH[item.event]}`} aria-hidden="true" />
                        <span className="txt">
                            <span className={`tag ${item.team}`}>{TEAMS[item.team].code}</span>{' '}
                            {item.text}
                        </span>
                    </li>
                ) : (
                    <li key={item.id}>
                        <span className="min">{item.minute !== null ? `${item.minute}'` : ''}</span>
                        <i aria-hidden="true" />
                        <span className="sys">{item.text}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default GameEvents;
