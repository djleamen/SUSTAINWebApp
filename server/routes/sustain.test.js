// @vitest-environment node
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { isMathOptimization } = require('./sustain.js');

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
