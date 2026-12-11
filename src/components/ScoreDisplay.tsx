import React from 'react';
import { GameState } from '../types/game';
import { STATUS_LABEL, TEAMS, Side, getMatchStatus, scorersFor, surname } from '../utils/gameUtils';
import { buildLineup } from '../utils/lineup';

type ScoreDisplayProps = {
    state: GameState;
};

/** Match clock: minutes and seconds while live, HT / FT at the breaks, added time after 90. */
const clockText = (state: GameState) => {
    const status = getMatchStatus(state);
    if (status === 'ht') return 'HT';
    if (status === 'ft') return 'FT';
    if (state.gameTime >= 90 && state.addedTime > 0) return `90+${state.addedTime}`;
    return `${state.gameTime}'`;
};

/** Scorers under the score, then anyone sent off, by name: "Ronaldo 27' (pen) · 🟥 Ramos 61'" */
const Scorers = ({ state, side }: { state: GameState; side: Side }) => {
    const list = scorersFor(state.actions, side);
    const { sentOffAt } = buildLineup(state.players, state.actions, side);
    const reds = Object.entries(sentOffAt).map(([name, minute]) => `${surname(name)} ${minute}'`);
    if (list.length === 0 && reds.length === 0) return null;
    return (
        <span className={`bug-scorers ${side}`}>
            <b>{TEAMS[side].code}</b> {list.join(', ')}
            {reds.length > 0 && (
                <em className="bug-reds">
                    {list.length > 0 ? ' · ' : ''}
                    {reds.map(r => <span key={r} className="bug-red"><i aria-label="Sent off" />{r}</span>)}
                </em>
            )}
        </span>
    );
};

/** TV-style score bug: status, both teams, score and clock in one strip, scorers underneath. */
const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ state }) => {
    const status = getMatchStatus(state);
    return (
        <section className="bug-wrap" aria-live="polite" aria-label="Scoreboard">
            <div className="bug">
                <span className="bug-status" data-status={status} data-testid="match-status">{STATUS_LABEL[status]}</span>
                <span className="bug-team home" title={TEAMS.home.name}>{TEAMS.home.code}</span>
                <span className="bug-score" aria-label={`${state.homeScore} to ${state.awayScore}`}>
                    <span key={`h${state.homeScore}`} className={state.homeScore ? 'bump' : ''}>{state.homeScore}</span>
                    <span className="dash">–</span>
                    <span key={`a${state.awayScore}`} className={state.awayScore ? 'bump' : ''}>{state.awayScore}</span>
                </span>
                <span className="bug-team away" title={TEAMS.away.name}>{TEAMS.away.code}</span>
                <span className="bug-clock">{clockText(state)}</span>
            </div>
            <div className="bug-sub">
                <Scorers state={state} side="home" />
                <Scorers state={state} side="away" />
            </div>
        </section>
    );
};

export default ScoreDisplay;
