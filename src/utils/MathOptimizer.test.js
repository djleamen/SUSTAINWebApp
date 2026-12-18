/**
 * Tests for MathOptimizer.solveMath
 *
 * These lock the return-type contract that App.js relies on: a valid
 * expression yields a finite number, while an unparseable one yields an
 * "Error: ..." string (which the caller must not present as a result).
 */

import MathOptimizer from './MathOptimizer';

describe('MathOptimizer.solveMath', () => {
  const optimizer = new MathOptimizer();

  test('returns a finite number for a valid expression', () => {
    expect(optimizer.solveMath('2 plus 2')).toBe(4);
    expect(optimizer.solveMath('10 times 3')).toBe(30);
  });

  test('returns an "Error" string for an unparseable expression', () => {
    const result = optimizer.solveMath('apples plus oranges');
    expect(typeof result).toBe('string');
    expect(result.startsWith('Error')).toBe(true);
  });

  test('recognizeMath flags word-operator-word input that solveMath cannot evaluate', () => {
    // This is the case that previously surfaced an "Error: ..." string to the
    // user as a "Math detected!" result with 100% savings.
    expect(optimizer.recognizeMath('apples plus oranges')).toBe(true);
    expect(typeof optimizer.solveMath('apples plus oranges')).toBe('string');
  });
});

describe('MathOptimizer decimals and number words', () => {
  const optimizer = new MathOptimizer();

  test('keeps decimal points', () => {
    // The "." was stripped, so "1.5 times 2" showed 30 and "2.5 plus 2.5" showed 50
    expect(optimizer.solveMath('1.5 times 2')).toBe(3);
    expect(optimizer.solveMath('what is 2.5 plus 2.5')).toBe(5);
    expect(optimizer.solveMath('2 plus 2.')).toBe(4);
    expect(optimizer.solveMath('0.1 plus 0.2')).toBe(0.3);
  });

  test.each([
    ['6 over 3', 2],
    ['5 multiplied by 4', 20],
    ['3 x 4', 12],
    ['3x4', 12],
    ['twenty five plus five', 30],
    ['twenty-five plus five', 30],
    ['one hundred and five plus five', 110],
    ['eleven plus one', 12],
    ['two thousand and twenty six minus one', 2025],
    ['one million five thousand plus one', 1005001],
    ['three point five times two', 7],
    ['ten minus -two', 12],
    ['007 plus 3', 10]
  ])('recognizes and solves %j', (input, expected) => {
    expect(optimizer.recognizeMath(input)).toBe(true);
    expect(optimizer.solveMath(input)).toBe(expected);
  });

  test.each([
    '5 2 plus 3', // was 55
    '2 times times 3', // was 8
    'five two plus three', // not one number
    'twenty 5 plus 1',
    'twenty five hundred plus one',
    '2x + 3', // algebra, not 2 * 3
    '0x10 plus 1', // hex
    '3 to the power of 40', // past 2^53, so only approximate
    'box plus 2',
    "what's the point plus 2"
  ])('leaves %j to the API instead of answering it', (input) => {
    const result = optimizer.solveMath(input);
    expect(typeof result).toBe('string');
    expect(result.startsWith('Error')).toBe(true);
  });

  test('does not see an x inside a word as multiplication', () => {
    expect(optimizer.recognizeMath('box 2')).toBe(false);
    expect(optimizer.convertOps('max 3 moreover 2')).toBe('max 3 moreover 2');
  });
});
