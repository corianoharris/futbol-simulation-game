import React, { useMemo } from 'react';
import { GameState } from '../types/game';
import { buildCommentary } from '../utils/gameUtils';

type RecentActionProps = {
    state: GameState;
};

/** One-line ticker laid over the top of the pitch, showing the latest event for 3 seconds. */
const RecentAction: React.FC<RecentActionProps> = ({ state }) => {
    const { recentAction, actions } = state;

    const text = useMemo(() => {
        if (!recentAction) return null;
        const line = buildCommentary(actions).find(l => l.id === recentAction.id);
        return line ? `${line.minute}' ${line.text}` : null;
    }, [recentAction, actions]);

    if (!text) return null;
    return <div className="ticker" role="status">{text}</div>;
};

export default RecentAction;
