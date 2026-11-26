export type GameActionType = 'goal' | 'yellow_card' | 'red_card' | 'penalty' |
    'corner' | 'foul' | 'substitution' | 'injury' | 'offside' | 'save' | 'possession_change' | 'shot_on_target' | 'shot_off_target' |
    'altercation';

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
    /** Altercation: the player from the other side who squared up. */
    opponent?: string;
    /** Altercation: cards the referee showed, in order. */
    cards?: AltercationCard[];
};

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
    isTossing: boolean;
};

export type GameDispatchAction = {
    type: 'UPDATE_SCORE' | 'UPDATE_TIME' | 'ADD_ACTION' | 'SET_PLAYERS' |
    'SET_HALFTIME' | 'SET_GAME_OVER' | 'SET_FLASH_WINNER' |
    'UPDATE_POSSESSION' | 'SET_RECENT_ACTION' | 'UPDATE_ADDED_TIME' |
    'RESET_GAME' | 'SET_PLAYING' | 'SET_HALFTIME_MODAL' |
    'UPDATE_PLAYER_COUNT' | 'UPDATE_YELLOW_CARDS' |
    'SET_GOALKEEPER' | 'UPDATE_SUBS_USED' |
    'START_TOSS' | 'END_TOSS';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any 
    payload?: any;
};
