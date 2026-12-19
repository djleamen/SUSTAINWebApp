/**
 * Tests for the logger's stored entries.
 */

import { getLogs, log } from './logger';

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('log', () => {
  test('keeps entries in localStorage', () => {
    log('Chat history cleared');
    expect(getLogs()).toHaveLength(1);
    expect(getLogs()[0]).toMatch(/ - INFO - Chat history cleared$/);
  });

  test('drops entries that older versions wrote with the chat text in them', () => {
    localStorage.setItem('appLogs', JSON.stringify([
      '2026-01-01T00:00:00.000Z - INFO - User sent message: my private question',
      '2026-01-01T00:00:01.000Z - INFO - SUSTAIN responded: "an answer", Tokens saved: 10%',
      '2026-01-01T00:00:02.000Z - INFO - Dark mode loaded: true',
    ]));
    log('Application has started');
    const stored = JSON.parse(localStorage.getItem('appLogs'));
    expect(stored).toHaveLength(2);
    expect(stored.join('\n')).not.toMatch(/private question|an answer/);
  });

  test('keeps at most 500 entries', () => {
    for (let i = 0; i < 510; i += 1) log(`entry ${i}`);
    const stored = getLogs();
    expect(stored).toHaveLength(500);
    expect(stored[0]).toMatch(/entry 10$/);
  });
});
