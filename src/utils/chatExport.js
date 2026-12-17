/**
 * Chat export helpers
 *
 * Used by the Save Chat action to turn the message list into a plain-text
 * transcript (the same format the desktop app's "Save Chat" writes) and
 * download it.
 *
 * Author: SUSTAIN Development Team
 * Last Modified: Dec 2026
 */

const hasSavings = (msg) =>
  msg.sender === 'SUSTAIN' && typeof msg.percentageSaved === 'number' && !Number.isNaN(msg.percentageSaved);

/**
 * Formats messages as a plain-text transcript.
 *
 * @param {Array} messages - Chat messages ({ sender, text, percentageSaved?, system? }).
 * @returns {string} One block per message, separated by blank lines.
 */
export const formatChatTranscript = (messages) =>
  messages
    .map((msg) => {
      if (msg.system) return `[${msg.text}]`;
      const line = `${msg.sender}: ${msg.text}`;
      return hasSavings(msg) ? `${line}\n(Token savings: ${msg.percentageSaved}%)` : line;
    })
    .join('\n\n');

/**
 * True when there is something besides system notices to save or clear.
 *
 * @param {Array} messages - Chat messages.
 * @returns {boolean}
 */
export const hasConversation = (messages) => messages.some((msg) => !msg.system);

const pad = (n) => String(n).padStart(2, '0');

/**
 * Builds a download filename such as "sustain-chat-2026-12-17-0930.txt".
 *
 * @param {Date} [date] - Timestamp to use (defaults to now, local time).
 * @returns {string}
 */
export const chatFilename = (date = new Date()) =>
  `sustain-chat-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
  `-${pad(date.getHours())}${pad(date.getMinutes())}.txt`;

/**
 * Downloads text as a file in the browser.
 *
 * @param {string} text - File contents.
 * @param {string} filename - Suggested filename.
 */
export const downloadText = (text, filename) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke after the click has been handled, or some browsers cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
