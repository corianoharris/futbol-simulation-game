export type GameActionType = 'goal' | 'yellow_card' | 'red_card' | 'penalty' |
    'corner' | 'foul' | 'substitution' | 'injury' | 'offside' | 'save' | 'possession_change' | 'shot_on_target' | 'shot_off_target' |
    'throw_in' | 'goal_kick' | 'free_kick' | 'keeper_release' | 'bench_card' | 'coach_clash' |
    'altercation' | 'outburst' | 'tactics' | 'sweep' | 'solo_run' | 'drop_ball';

/** Team shapes. Each team starts in one (chosen by its coach) and may switch during the match. */
export type FormationName = '4-1-2-1-2' | '4-3-3' | '4-4-2' | '3-5-2' | '5-3-2' | '3-4-3';

/**
 * Outburst: an emotional moment that doesn't stop play. Players yell at teammates, talk trash, joke,
 * bully, sulk or flag; coaches rant, encourage, protest, and give a half-time team talk.
 */
export type OutburstKind = 'yell' | 'trash' | 'joke' | 'bully' | 'sulk' | 'tired' | 'showboat'
    | 'rant' | 'encourage' | 'protest' | 'teamtalk' | 'blame';

/** A card shown during an altercation. */
export type AltercationCard = {
    team: 'home' | 'away';
    player: string;
    card: 'yellow' | 'red';
};

export type GameAction = {
    id: string;
    type: GameActionType;
    team: 'home' | 'away';
    player: string;
    minute: number;
    subAction?: 'blocked' | 'missed' | 'scored';
    /** Player who comes on from the bench (substitution, or injury with a sub available). */
    replacementPlayer?: string;
    /** Player who takes over in goal after this event (keeper injured or sent off). */
    newGoalkeeper?: string;
    /** Sweep: the keeper rushed out of the box and the attacker (`opponent`) got there first. */
    beaten?: boolean;
    /** Booking: the keeper, for something done outside their own box, where they can't use their hands. */
    outOfBox?: boolean;
    /** Corner: the keeper has gone up for it. Goal or shot: it was the keeper's. */
    keeperUp?: boolean;
    /** Goal or shot: it was a header. */
    header?: boolean;
    /** Goal or shot straight from a set piece, and who delivered it if it was crossed in. */
    from?: 'corner' | 'free_kick' | 'sweep';
    assist?: string;
    /**
     * Goal or shot in open play: where it was hit from. How far up the pitch for `team` (0 = own goal line,
     * 1 = the goal being shot at), then across it (0 = far touchline, 1 = near).
     */
    spot?: [number, number];
    /** The ball has been hit (a goal under VAR review is held after that, before it's logged). */
    struck?: boolean;
    /**
     * Own goal, and how it happened. `team` is the side it counts for, `player` the defender on the other
     * side who put it in, and `assist` the attacker who caused it.
     */
    ownGoal?: 'cross' | 'deflection' | 'backpass';
    /** Goal: how the scorer celebrates (shirt off is a booking: see `celebrating`). */
    celebration?: 'corner' | 'bench' | 'slide' | 'shirt';
    /** Booking for over-celebrating a goal (it doesn't stop play: it's shown during the celebration). */
    celebrating?: boolean;
    /** Substitution (or injury): how the player coming off takes it. */
    reaction?: 'applauded' | 'fine' | 'angry' | 'hurt';
    /** Foul: what kind (`opponent` is the player fouled). */
    foul?: 'slide' | 'high' | 'push' | 'ankle' | 'barge' | 'trip';
    /** Goal or shot: at the end of a solo run. */
    solo?: boolean;
    /**
     * Solo run: who the star goes past, in order, and the ball's path (where they start, then where they
     * are after each one: up the pitch for `team`, then across it). `opponent` stops them if anyone does;
     * `target` takes the pass.
     */
    beat?: string[];
    path?: [number, number][];
    runEnd?: 'goal' | 'shot_on_target' | 'shot_off_target' | 'fouled' | 'tackled' | 'pass';
    /** What follows straight after this stoppage (a header from a corner; the free kick, once a backup keeper is on). */
    next?: GameAction;
    /** Goal sent to a VAR review; `restart` is the free kick given if it's ruled out. */
    varCheck?: { reason: 'offside' | 'handball' | 'foul'; overturned: boolean; restart?: GameAction };
    /** Goal ruled out by VAR. */
    disallowed?: boolean;
    /** Bench card: the colour shown to a substitute or the coach (`player` is the sub's name, or 'coach'). */
    benchCard?: 'yellow' | 'red';
    /** Booking: why it was given (shown in the commentary). */
    reason?: string;
    /** Booking for dissent: who the player went after. */
    dissentAt?: 'referee' | 'linesman';
    /** Shot on target / save: the keeper pushed it behind for a corner instead of holding it. */
    parried?: boolean;
    /** Shot off target: it deflected off a defender and went behind for a corner. */
    deflected?: boolean;
    /** Free kick: id of the foul or offside it was given for (it's taken from that spot). Goal kick or keeper's release: the shot it follows. */
    restartOf?: string;
    /** Altercation: the player from the other side who squared up. Throw-in: the player who put it out. */
    opponent?: string;
    /** Altercation: cards the referee showed, in order. */
    cards?: AltercationCard[];
    /** Outburst: what happened (`player` is the speaker, or 'coach'). */
    outburst?: OutburstKind;
    /** Outburst: who it was aimed at, and their side. */
    target?: string;
    targetTeam?: 'home' | 'away';
    /** Half-time team talk: how the coach handled it. */
    tone?: 'rant' | 'calm' | 'inspire';
    /** Tactics: the shape the team switches to (`reason` says why: 'start', 'chasing' or 'protecting'). */
    formation?: FormationName;
    /** Tactics at the start: who coaches this team today. */
    coach?: string;
};

export type BallStyle = 'classic' | 'floodlight' | 'arc' | 'comet';

export type GameState = {
    homeScore: number;
    awayScore: number;
    gameTime: number;
    isPlaying: boolean;
    actions: GameAction[];
    players: string[];
    isHalftime: boolean;
    showHalftimeModal: boolean;
    isGameOver: boolean;
    flashWinner: 'home' | 'away' | 'both' | null;
    possessionHome: number;
    recentAction: GameAction | null;
    addedTime: number;
    homePlayersCount: number;
    awayPlayersCount: number;
    playerYellowCards: Record<string, number>;
    homeGoalkeeper: string;
    awayGoalkeeper: string;
    homeSubsUsed: number;
    awaySubsUsed: number;
    /** Winner of the coin toss; kicks off the first half, the other side kicks off the second. */
    kickoffTeam: 'home' | 'away' | null;
    /** Coin toss: who won it, what they chose (the kick-off, or which end), and so which way FLBK attack first. */
    tossWinner: 'home' | 'away' | null;
    tossChoice: 'kickoff' | 'ends' | null;
    homeRightFirst: boolean;
    /**
     * Before kick-off: teams walk out behind the referee, shake hands down the line, captains meet for
     * the toss, the winner's choice is shown, then everyone takes position.
     */
    preMatch: 'tunnel' | 'walkout' | 'lineup' | 'toss' | 'choice' | 'regroup' | 'stepforward' | 'handshake' | 'settle' | 'scuffle' | 'positions' | null;
    /** Match ball for this game, picked at random at the toss. */
    ballStyle: BallStyle;
    isTossing: boolean;
    /** How often star players go on solo runs (a setting, kept between matches). */
    soloRuns: 'off' | 'on' | 'lots';
    /**
     * Stoppage in progress (a penalty being lined up, or a substitution at the touchline).
     * The clock holds and the event is only logged once it plays out.
     */
    pendingStoppage: GameAction | null;
    /** Stoppage just played out: the clock stays stopped a moment so the result can be seen. */
    stoppageDone: boolean;
    /** Stoppage to start once the current hold ends (e.g. the free kick after an altercation). */
    queuedStoppage: GameAction | null;
    /** After a goal celebration: players back in position for the kick-off. */
    kickoffSetup: boolean;
    /**
     * Substitutions the coach has decided on, waiting at halfway for the ball to go dead
     * (they're made at the next stoppage, before the restart).
     */
    subsWaiting: GameAction[];
};

export type GameDispatchAction = {
    type: 'UPDATE_SCORE' | 'UPDATE_TIME' | 'ADD_ACTION' | 'SET_PLAYERS' |
    'SET_HALFTIME' | 'SET_GAME_OVER' | 'SET_FLASH_WINNER' |
    'UPDATE_POSSESSION' | 'SET_RECENT_ACTION' | 'UPDATE_ADDED_TIME' |
    'RESET_GAME' | 'SET_PLAYING' | 'SET_HALFTIME_MODAL' |
    'UPDATE_PLAYER_COUNT' | 'UPDATE_YELLOW_CARDS' |
    'SET_GOALKEEPER' | 'UPDATE_SUBS_USED' |
    'START_TOSS' | 'END_TOSS' | 'SET_PREMATCH' |
    'STOP_PLAY' | 'COMPLETE_STOPPAGE' | 'PLAY_ON' | 'HOLD_PLAY' | 'GOAL_KICKOFF' | 'SET_SOLO_RUNS' | 'WAIT_SUB';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any 
    payload?: any;
};
