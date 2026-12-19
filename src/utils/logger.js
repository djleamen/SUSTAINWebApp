/**
 * Logger Utility
 * Provides logging functionalities for the application.
 * 
 * Author: SUSTAIN Development Team
 * Last Modified: Jan 2026
 */

// Maximum number of log entries kept in localStorage, so the store can't grow
// unbounded and eventually throw when it hits the quota.
const MAX_LOGS = 500;

// Entries that older versions wrote with the chat text in them. They are
// dropped the next time the store is written, so a conversation doesn't stay
// on the device after Clear Chat.
const OLD_CHAT_ENTRY = / - INFO - (User sent message: |SUSTAIN responded: ")/;

const readStoredLogs = () => {
  /**
   * Safely reads the persisted log array from localStorage.
   * Returns an empty array if nothing is stored or the value is corrupt.
   * Enforces the MAX_LOGS cap on read as well, so a legacy/oversized store
   * (written by an older version or manually tampered) can't return an
   * unbounded array to callers.
   *
   * @returns {Array} An array of log messages.
   */
  try {
    const stored = JSON.parse(localStorage.getItem('appLogs'));
    if (!Array.isArray(stored)) {
      return [];
    }
    const kept = stored.filter((entry) => !OLD_CHAT_ENTRY.test(entry));
    return kept.length > MAX_LOGS ? kept.slice(-MAX_LOGS) : kept;
  } catch {
    // Corrupt/non-JSON value in storage - start fresh rather than throwing.
    return [];
  }
};

const log = (message, level = 'INFO') => {
  /**
   * Logs a message with a timestamp and level.
   *
   * @param {string} message - The message to log.
   * @param {string} level - The log level (e.g., INFO, ERROR).
   */
  const timestamp = new Date().toISOString();
  const logMessage = `${timestamp} - ${level} - ${message}`;
  console.log(logMessage);

  // Store logs in localStorage for persistence
  const logs = readStoredLogs();
  logs.push(logMessage);
  if (logs.length > MAX_LOGS) {
    logs.splice(0, logs.length - MAX_LOGS);
  }
  try {
    localStorage.setItem('appLogs', JSON.stringify(logs));
  } catch {
    // Storage unavailable or quota exceeded - logging must never break callers.
  }
};

// Log an error message
const logError = (error) => {
  /**
   * Logs an error message with stack trace.
   * 
   * @param {Error} error - The error object to log.
   */
  log(error.message, 'ERROR');
  if (error.stack) {
    log(error.stack, 'ERROR');
  }
};

const getLogs = () => {
  /**
   * Retrieves all stored log messages.
   *
   * @returns {Array} An array of log messages.
   */
  return readStoredLogs();
};

export { log, logError, getLogs };
