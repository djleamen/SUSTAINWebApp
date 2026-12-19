// @vitest-environment node
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const express = require('express');
const router = require('./sustain.js');
const { isMathOptimization } = router;

describe('server math shortcut', () => {
  test('answers simple sums exactly', () => {
    expect(isMathOptimization('2 + 2')).toBe(4);
    expect(isMathOptimization('10-15')).toBe(-5);
    expect(isMathOptimization('6 * 7')).toBe(42);
    expect(isMathOptimization('1 / 3')).toBe(1 / 3);
    expect(isMathOptimization('9007199254740991 + 0')).toBe(9007199254740991);
  });

  test('leaves anything it cannot work out exactly to the model', () => {
    // The browser sends these on, so answering them here would show a wrong number
    for (const question of [
      '9007199254740993 + 0', // reads as 9007199254740992
      '9007199254740991 + 1', // past 2^53
      '99999999 * 99999999', // 9999999800000001, rounded to ...800000000
      `${'9'.repeat(400)} + 1`, // Infinity
      '5 / 0',
      'two plus two',
    ]) {
      expect(isMathOptimization(question), question).toBeNull();
    }
  });
});

// The tests start the route on this machine only
const HOST = '127.0.0.1'; // DevSkim: ignore DS162092

describe('server message length', () => {
  let server;
  let url;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/sustain', router);
    await new Promise((resolve) => { server = app.listen(0, HOST, resolve); });
    url = `http://${HOST}:${server.address().port}/api/sustain`; // DevSkim: ignore DS137138
  });

  afterAll(() => new Promise((resolve) => { server.close(resolve); }));

  const ask = (userInput) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userInput }),
  });

  test('refuses a message over 1000 characters instead of cutting it short', async () => {
    // Cut at 1000 characters, this sum would lose its end and get a wrong answer
    for (const question of [`${'1 plus '.repeat(300)}1`, `${'0'.repeat(996)}2 + 2`]) {
      const response = await ask(question);
      expect(response.status, question.slice(-20)).toBe(400);
      expect((await response.json()).error).toMatch(/at most 1000 characters/);
    }
  });

  test('takes 1000 characters, not counting spaces around the message', async () => {
    for (const question of [`${'0'.repeat(995)}2 + 2`, `${' '.repeat(2000)}2 + 2${' '.repeat(2000)}`]) {
      const response = await ask(question);
      expect(response.status).toBe(200);
      expect((await response.json()).responseText).toBe('Math detected! Result: 4');
    }
  });
});
