import React from 'react';
import { GameState } from '../types/game';
import { TEAMS, Side, getMatchStatus, isGoal, scorersFor } from '../utils/gameUtils';

type ScoreDisplayProps = {
    state: GameState;
};

const HomeCrest = () => (
    <svg className="crest" viewBox="0 0 44 52" aria-hidden="true">
        <path d="M22 2 L41 8 V26 C41 39 32 46 22 50 C12 46 3 39 3 26 V8 Z" fill="var(--home)" />
        <path d="M22 2 V50" stroke="var(--paper)" strokeWidth="5" />
        <text x="22" y="31" textAnchor="middle" fontFamily="var(--f-display)" fontWeight="900" fontSize="15"
            fill="var(--paper)" stroke="var(--home)" strokeWidth="3" paintOrder="stroke">FB</text>
    </svg>
);

const AwayCrest = () => (
    <svg className="crest" viewBox="0 0 44 52" aria-hidden="true">
        <path d="M3 4 H41 V28 C41 40 32 46 22 50 C12 46 3 40 3 28 Z" fill="var(--away)" />
        <path d="M3 18 H41 M3 30 H41" stroke="var(--paper)" strokeWidth="4" />
        <circle cx="22" cy="24" r="8" fill="var(--paper)" />
        <circle cx="22" cy="24" r="4" fill="var(--away)" />
    </svg>
);

const Clock = ({ state }: { state: GameState }) => {
    const status = getMatchStatus(state);
    if (status === 'ht') return <div className="clock">HT</div>;
    if (status === 'ft') return <div className="clock">FT</div>;
    if (state.gameTime >= 90 && state.addedTime > 0) {
        return <div className="clock">90&apos;<small>+{state.addedTime}</small></div>;
    }
    return <div className="clock">{state.gameTime}&apos;</div>;
};

const Team = ({ state, side }: { state: GameState; side: Side }) => {
    const players = side === 'home' ? state.homePlayersCount : state.awayPlayersCount;
    return (
        <div className={`team ${side}`}>
            <div className="team-head">
                {side === 'home' ? <HomeCrest /> : <AwayCrest />}
                <div>
                    <div className="team-code">{TEAMS[side].code}</div>
                    <div className="team-name">{TEAMS[side].name}</div>
                </div>
            </div>
            <div className="scorers">
                {scorersFor(state.actions, side).map((s, i) => <span key={i}>{s}</span>)}
            </div>
            {players < 11 && <div className="down">{players} players</div>}
        </div>
    );
};

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ state }) => {
    const goal = state.recentAction && isGoal(state.recentAction) ? state.recentAction : null;
    const h = state.homeScore, a = state.awayScore;
    const fw = state.flashWinner;

    // Full-time result takes over the banner for a few seconds; otherwise it shows goals
    const banner =
        fw === 'both' ? { text: `Draw ${h}–${a}`, color: 'var(--ink)' } :
        fw ? { text: `${TEAMS[fw].code} win ${Math.max(h, a)}–${Math.min(h, a)}`, color: `var(--${fw})` } :
        goal ? { text: `Goal ${TEAMS[goal.team].code}`, color: `var(--${goal.team})` } :
        null;

    return (
        <section className="board" aria-live="polite" aria-label="Scoreboard">
            <Team state={state} side="home" />
            <div className="board-mid">
                <div className="score" aria-label={`${state.homeScore} to ${state.awayScore}`}>
                    <span key={`h${state.homeScore}`} className={state.homeScore ? 'bump' : ''}>{state.homeScore}</span>
                    <span className="dash">–</span>
                    <span key={`a${state.awayScore}`} className={state.awayScore ? 'bump' : ''}>{state.awayScore}</span>
                </div>
                <Clock state={state} />
            </div>
            <Team state={state} side="away" />
            <div
                className={`goal-flash${banner ? ' on' : ''}`}
                style={{ color: banner?.color }}
                aria-hidden="true"
            >
                {banner?.text ?? ''}
            </div>
        </section>
    );
};

export default ScoreDisplay;
