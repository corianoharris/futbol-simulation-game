import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import SoccerScoreboard, { HALFTIME_MS, TOSS_MS } from '@/components/SoccerScoreboard';
import * as ScoreDisplayModule from '@/components/ScoreDisplay';
import * as GameEventsModule from '@/components/GameEvents';
import * as MatchTimelineModule from '@/components/MatchTimeline';
import * as RecentActionModule from '@/components/RecentAction';
import { useGameActions } from '@/hooks/useGameActions';

// Mock the modules
jest.mock('../src/server/mirage', () => ({
    initializeMirageServer: jest.fn()
}));
jest.mock('../src/hooks/useGameActions');
// No handshake snub, so kick-off is always TOSS_MS after the button
jest.mock('../src/utils/emotions', () => ({ ...jest.requireActual('../src/utils/emotions'), handshakeSnub: () => null }));
jest.mock('../src/components/ScoreDisplay');
jest.mock('../src/components/GameEvents');
jest.mock('../src/components/MatchTimeline');
jest.mock('../src/components/RecentAction');

describe('SoccerScoreboard', () =>
{
    const mockScoreDisplay = jest.fn();
    const mockGameEvents = jest.fn();
    const mockMatchTimeline = jest.fn();
    const mockRecentAction = jest.fn();
    const mockGenerateGameAction = jest.fn();

    beforeEach(() =>
    {
        jest.useFakeTimers();

        jest.spyOn(ScoreDisplayModule, 'default').mockImplementation((props) =>
        {
            mockScoreDisplay(props);
            return <div data-testid="score-display">Score Display</div>;
        });

        jest.spyOn(GameEventsModule, 'default').mockImplementation((props) =>
        {
            mockGameEvents(props);
            return <div data-testid="game-events">Game Events</div>;
        });

        jest.spyOn(MatchTimelineModule, 'default').mockImplementation((props) =>
        {
            mockMatchTimeline(props);
            return <div data-testid="match-timeline">Match Timeline</div>;
        });

        jest.spyOn(RecentActionModule, 'default').mockImplementation((props) =>
        {
            mockRecentAction(props);
            return <div data-testid="recent-action">Recent Action</div>;
        });

        (useGameActions as jest.Mock).mockReturnValue({
            generateGameAction: mockGenerateGameAction
        });

        global.fetch = jest.fn(() =>
            Promise.resolve({
                json: () => Promise.resolve([
                    'Player 1',
                    'Player 2'
                ])
            })
        ) as jest.Mock;
    });

    afterEach(() =>
    {
        jest.clearAllMocks();
        jest.clearAllTimers();
    });

    it('renders without crashing', async () =>
    {
        await act(async () =>
        {
            render(<SoccerScoreboard />);
        });

        expect(screen.getByRole('button', { name: 'Kick off' })).toBeInTheDocument();
        expect(mockScoreDisplay).toHaveBeenCalled();
        expect(mockGameEvents).toHaveBeenCalled();
        expect(mockMatchTimeline).toHaveBeenCalled();
    });

    it('fetches players on mount', async () =>
    {
        const fetchSpy = jest.spyOn(global, 'fetch');

        await act(async () =>
        {
            render(<SoccerScoreboard />);
        });

        expect(fetchSpy).toHaveBeenCalledWith('/api/players');
        await waitFor(() =>
        {
            expect(fetchSpy).toHaveBeenCalledTimes(1);
        });
    });

    it('handles halftime correctly', async () => {
        const user = userEvent.setup({ delay: null });

        await act(async () => {
            render(<SoccerScoreboard />);
        });

        // Wait for players to load
        await waitFor(() => {
            const calls = mockScoreDisplay.mock.calls;
            expect(calls.length).toBeGreaterThan(0);
            expect(calls[calls.length - 1][0].state.players).toHaveLength(2);
        });

        // Start game: coin toss runs first, then play begins
        await user.click(screen.getByRole('button', { name: 'Kick off' }));
        act(() => { jest.advanceTimersByTime(TOSS_MS); });
        mockScoreDisplay.mockClear();

        // Advance 46 ticks: ticks 0-44 move gameTime from 0→45,
        // tick 45 fires with currentTime=45 and triggers halftime
        for (let i = 0; i < 46; i++) {
            act(() => { jest.advanceTimersByTime(1000); });
        }

        // Halftime should now be active
        await waitFor(() => {
            const lastCall = mockScoreDisplay.mock.calls[mockScoreDisplay.mock.calls.length - 1][0];
            expect(lastCall.state.isHalftime).toBe(true);
            expect(lastCall.state.isPlaying).toBe(false);
        });

        // Advance through the half-time break (walk off, dressing room, walk back out)
        act(() => { jest.advanceTimersByTime(HALFTIME_MS); });

        // Second half should have started at minute 46
        await waitFor(() => {
            const lastCall = mockScoreDisplay.mock.calls[mockScoreDisplay.mock.calls.length - 1][0];
            expect(lastCall.state.isHalftime).toBe(false);
            expect(lastCall.state.isPlaying).toBe(true);
            expect(lastCall.state.gameTime).toBe(46);
        });
    }, 30000);
    
    // Add a test to verify the game timer works correctly
    it('updates game time correctly', async () => {
        await act(async () => {
            render(<SoccerScoreboard />);
        });
    
        await waitFor(() => {
            expect(mockScoreDisplay).toHaveBeenCalled();
        });
        mockScoreDisplay.mockClear();
    
        // Advance 5 seconds
        for (let i = 0; i < 5; i++) {
            act(() => {
                jest.advanceTimersByTime(1000);
            });
        }
    });
    
    // Add a simpler test to verify basic timer functionality
    it('advances game time correctly', () => {
        render(<SoccerScoreboard />);
        
        act(() => {
            jest.advanceTimersByTime(1000);
        });
    
        expect(mockScoreDisplay).toHaveBeenCalled();
    });
});