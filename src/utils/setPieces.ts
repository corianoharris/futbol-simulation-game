import type { GameAction } from '../types/game';
import { Position, formationOf, positionOf } from './formations';
import { otherSide, seeded } from './gameUtils';
import { buildLineup } from './lineup';
import { ownGoalBy } from './shooting';

/**
 * What can come of a corner, or of a free kick close enough for a wall: chances out of 1, tried in
 * order. Whatever is left over is cleared and play goes on.
 */
export const SET_PIECE_ODDS = {
    corner: { headerGoal: 0.12, headerSaved: 0.14, headerWide: 0.16, directGoal: 0.02, directSaved: 0, directWide: 0, ownGoal: 0.005 },
    free_kick: { headerGoal: 0.06, headerSaved: 0.08, headerWide: 0.08, directGoal: 0.13, directSaved: 0.17, directWide: 0.16, ownGoal: 0.006 },
} as const;

/** Who gets on the end of a cross: strikers and centre-backs mostly. */
const IN_THE_AIR: Record<Position, number> = { GK: 0, ST: 5, CB: 4, AM: 1.5, CM: 1.5, DM: 1.5, RW: 1, LW: 1, RB: 0.4, LB: 0.4 };

const KEEPER_IN_THE_AIR = 3;

/**
 * Which side of the pitch a corner is taken from, for the attacking team: their right or their left.
 * Matches where Pitch places it (top or bottom flag, seeded from the id, and which way they're attacking).
 */
export const cornerSide = (corner: GameAction, homeRightFirst: boolean): 'right' | 'left' => {
    const flipped = (corner.minute > 45) !== !homeRightFirst;
    const attackingRight = (corner.team === 'home') !== flipped;
    const bottom = seeded(corner.id, 7) >= 0.5;
    // Attacking right, a team's right is the bottom of the screen; attacking left, it's the top
    return bottom === attackingRight ? 'right' : 'left';
};

const newId = () => Math.random().toString(36).slice(2, 11);

/**
 * Decides how a corner or free kick plays out, as a chain of events after it (`next`): a header or a
 * direct shot, then the keeper's release or a goal kick if it doesn't go in. `actions` is the match so
 * far, including whatever the kick was given for, so nobody who has gone off gets involved.
 */
export const planSetPiece = (
    kick: GameAction, players: string[], actions: GameAction[], inRange: boolean, random: () => number = Math.random
): GameAction => {
    if (kick.type !== 'corner' && !(kick.type === 'free_kick' && inRange)) return kick;
    const odds = SET_PIECE_ODDS[kick.type];
    let roll = random();
    const outcome = (Object.keys(odds) as (keyof typeof odds)[]).find(k => (roll -= odds[k]) < 0);
    if (!outcome) return kick;

    // Flicked on into their own net by a defender trying to clear it
    if (outcome === 'ownGoal') {
        const player = ownGoalBy(players, actions, otherSide(kick.team), random);
        return player ? {
            ...kick,
            next: {
                id: newId(), type: 'goal', team: kick.team, player, minute: kick.minute, from: kick.type,
                ownGoal: 'cross', header: true, assist: kick.player,
            },
        } : kick;
    }

    const L = buildLineup(players, actions, kick.team);
    const shape = formationOf(actions, kick.team);
    const header = outcome.startsWith('header');
    let shooter: string | undefined = kick.player;
    if (header) {
        // A keeper who has gone up is one more big target
        const box = L.onPitch.filter(n => n !== kick.player && (n !== L.goalkeeper || kick.keeperUp))
            .map(n => ({ n, w: n === L.goalkeeper ? KEEPER_IN_THE_AIR : IN_THE_AIR[positionOf(shape, L.slot[n])] }));
        let pick = random() * box.reduce((t, b) => t + b.w, 0);
        shooter = (box.find(b => (pick -= b.w) < 0) ?? box[0])?.n;
    }
    if (!shooter) return kick;

    const other = otherSide(kick.team);
    const keeper = buildLineup(players, actions, other).goalkeeper;
    const type = outcome.endsWith('Goal') ? 'goal' : outcome.endsWith('Saved') ? 'shot_on_target' : 'shot_off_target';
    const shotId = newId();
    const restart: GameAction | undefined = type === 'goal' || !keeper ? undefined : {
        id: newId(), type: type === 'shot_on_target' ? 'keeper_release' : 'goal_kick', team: other, player: keeper, minute: kick.minute, restartOf: shotId,
    };
    return {
        ...kick,
        next: {
            id: shotId, type, team: kick.team, player: shooter, minute: kick.minute, from: kick.type,
            ...(shooter === L.goalkeeper ? { keeperUp: true } : {}),
            ...(header ? { header: true, assist: kick.player } : {}), next: restart,
        },
    };
};
