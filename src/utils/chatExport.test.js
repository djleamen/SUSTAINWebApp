/**
 * Tests for the Save Chat transcript helpers.
 */

import { chatFilename, formatChatTranscript, hasConversation } from './chatExport';

describe('formatChatTranscript', () => {
  test('writes one block per message, with savings and system notices', () => {
    const transcript = formatChatTranscript([
      { sender: 'You', text: 'what is 2 plus 2' },
      { sender: 'SUSTAIN', text: 'Math detected! Result: 4', percentageSaved: 100 },
      { sender: 'System', text: 'Now using gpt-4o', system: true },
      { sender: 'SUSTAIN', text: 'Sorry, I encountered an error.', percentageSaved: Number.NaN },
    ]);

    expect(transcript).toBe([
      'You: what is 2 plus 2',
      'SUSTAIN: Math detected! Result: 4\n(Token savings: 100%)',
      '[Now using gpt-4o]',
      'SUSTAIN: Sorry, I encountered an error.',
    ].join('\n\n'));
  });

  test('is empty for an empty chat', () => {
    expect(formatChatTranscript([])).toBe('');
  });
});

describe('hasConversation', () => {
  test('ignores system notices', () => {
    expect(hasConversation([])).toBe(false);
    expect(hasConversation([{ sender: 'System', text: 'Chat history cleared.', system: true }])).toBe(false);
    expect(hasConversation([{ sender: 'You', text: 'hi' }])).toBe(true);
  });
});

describe('chatFilename', () => {
  test('uses the local date and time, zero-padded', () => {
    expect(chatFilename(new Date(2026, 0, 5, 9, 7))).toBe('sustain-chat-2026-01-05-0907.txt');
  });
});
