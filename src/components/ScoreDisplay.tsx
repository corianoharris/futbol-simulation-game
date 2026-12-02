import React from 'react';
import { GameState } from '../types/game';
import { STATUS_LABEL, TEAMS, Side, getMatchStatus, scorersFor } from '../utils/gameUtils';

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

const Scorers = ({ state, side }: { state: GameState; side: Side }) => {
    const list = scorersFor(state.actions, side);
    const players = side === 'home' ? state.homePlayersCount : state.awayPlayersCount;
    if (list.length === 0 && players >= 11) return null;
    return (
        <span className={`bug-scorers ${side}`}>
            <b>{TEAMS[side].code}</b> {list.join(', ')}
            {players < 11 && <em> · {players} players</em>}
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
