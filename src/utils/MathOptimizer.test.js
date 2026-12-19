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
    expect(optimizer.solveMath('1.1 times 1.1')).toBe(1.21);
    // Only floating-point noise is rounded off, not real digits
    expect(optimizer.solveMath('100000000000000.5 plus 0')).toBe(100000000000000.5);
    expect(optimizer.solveMath('123456789012345.5 plus 0')).toBe(123456789012345.5);
    expect(optimizer.solveMath('1000000000000000.5 plus 0')).toBe(1000000000000000.5);
    expect(optimizer.solveMath('1000000000000001 divided by 2')).toBe(500000000000000.5);
    expect(optimizer.solveMath('0.12345678901234568 plus 0')).toBe(0.12345678901234568);
    expect(optimizer.solveMath('123456789012345.67 plus 0')).toBe(123456789012345.67);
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
    ['007 plus 3', 10],
    // Number words next to symbols and parentheses
    ['two+two', 4],
    ['five+two', 7],
    ['(two plus three) times four', 20],
    ['two * (three plus four)', 14],
    ['(1+2)x3', 9],
    // Sign-offs at the end
    ["what's 6 x 7? ta luv x", 42],
    ['2 plus 2. x', 4],
    ['two plus two. x', 4],
    ['2 plus 2, x', 4],
    ['2 plus 2, thanks, mate x', 4],
    ['2 plus 2. luv x!', 4],
    ['thirty-one plus 1', 32],
    ['one-hundred plus 1', 101],
    ['one-hundred-and-five plus five', 110],
    ['three-point-five plus 1', 4.5],
    ['9007199254740991 divided by 2', 4503599627370495.5],
    ['1125899906842623 over 2', 562949953421311.5],
    // Spaces inside the operand
    ['2 times ( 3 )', 6],
    ['2 + - 3', -1],
    ['2 times ( ( 3 ) )', 6],
    ['2 plus 3,', 5],
    ['6 x 7? x', 42],
    ['2 plus 2 thanks x', 4],
    ['2 plus 2 xx', 4],
    ['2 plus 2 thanks...', 4],
    ['0 + 0.999.', 0.999],
    ['what is 10 over 4 please', 2.5],
    ['5 minus 3. cheers mate xoxo', 2],
    ['two plus two thank you', 4],
    // An operand that starts with a sign, "(" or "."
    ['2 plus -3', -1],
    ['2 + .5', 2.5],
    ['2 times (3)', 6],
    ['(2) times 3', 6],
    // A hyphen next to a digit or a bracket is a minus sign
    ['two-1', 1],
    ['1-two', -1],
    ['five-2', 3],
    ['two-(three)', -1],
    ['twenty-five-5', 20]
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
    '1..2 plus 3', // was read as 1.2 + 3
    'box plus 2',
    "what's the point plus 2",
    '2x-3',
    '2x -3',
    // A sign after "x" reads as algebra ("2x - 3"), so any of these goes to the API
    'ten x -10',
    '(2) x -2.5',
    '(two)x-two',
    // A sign before a power: -4 or 4?
    '-2^2',
    '-2.5 to the power of two',
    // Answers that would look whole without being whole, or are past 2^53
    '1 plus 2 to the power of -60',
    '123456789012345.999999 plus 0',
    '9007199254740993 plus 0',
    // No exact answer
    '2 to the power of 0.5',
    '2 to the power of (1 divided by 1000000000000000000)',
    // No real answer
    '1 divided by 0',
    '0 to the power of -1',
    '(0 minus 8) to the power of 0.5',
    // Number words joined by a hyphen that don't make one number
    'twenty-five-hundred plus one', // 2500, or 25 - 100?
    'ninety-nine-hundred plus one',
    'ten-two', // 8, or a score?
    'two-ten-seven',
    // Words that aren't numbers or operators
    'ten and two plus one'
  ])('leaves %j to the API instead of answering it', (input) => {
    const result = optimizer.solveMath(input);
    expect(typeof result).toBe('string');
    expect(result.startsWith('Error')).toBe(true);
  });

  test('works out whole numbers and decimals exactly', () => {
    // Each of these was off by a little when worked out with doubles
    expect(optimizer.solveMath('1.1 to the power of 3')).toBe(1.331);
    expect(optimizer.solveMath('9007199254740993 minus 9007199254740992')).toBe(1);
    expect(optimizer.solveMath('9007199254740991 plus 2 minus 9007199254740991')).toBe(2);
    expect(optimizer.solveMath('9007199254740993 over 3')).toBe(3002399751580331);
    expect(optimizer.solveMath('0.1 times 3')).toBe(0.3);
    expect(optimizer.solveMath('1 divided by 3 times 3')).toBe(1);
  });

  test('rounds an answer once, at the end', () => {
    expect(optimizer.solveMath('1 divided by 3')).toBe(0.3333333333333333);
    expect(optimizer.solveMath('1 plus 2 to the power of -52')).toBe(1.0000000000000002);
    expect(optimizer.solveMath('100000000000000 plus 1 divided by 3')).toBe(100000000000000.33);
  });

  test('works out a fractional power only when its root is whole', () => {
    expect(optimizer.solveMath('4 to the power of 0.5')).toBe(2);
    expect(optimizer.solveMath('27 to the power of (2 over 3)')).toBe(9);
    expect(optimizer.solveMath('0.25 to the power of 0.5')).toBe(0.5);
    expect(optimizer.solveMath('(10 to the power of -400) to the power of 0.5')).toBe(1e-200);
    expect(optimizer.solveMath('0 to the power of (1 over 10 to the power of 400)')).toBe(0);
    // These were off when powers were worked out with doubles
    expect(optimizer.solveMath('9007199254740993 plus 4 to the power of 0.5 minus 9007199254740992')).toBe(3);
    expect(optimizer.solveMath('4889859787328992 plus 4 to the power of 0.5')).toBe(4889859787328994);
    expect(optimizer.solveMath('1234567890123456 plus (4 to the power of 0.5)')).toBe(1234567890123458);
  });

  test('follows the usual order of operations', () => {
    expect(optimizer.solveMath('2 plus 3 times 4')).toBe(14);
    expect(optimizer.solveMath('10 minus 4 minus 3')).toBe(3);
    expect(optimizer.solveMath('2^3^2')).toBe(512);
    expect(optimizer.solveMath('(0 minus 2)^2')).toBe(4);
    expect(optimizer.solveMath('-(2^2)')).toBe(-4);
    expect(optimizer.solveMath('2 to the power of -1')).toBe(0.5);
    expect(optimizer.solveMath('2 times -3')).toBe(-6);
  });

  test('leaves very long questions to the API', () => {
    expect(typeof optimizer.solveMath(`1${' plus 1'.repeat(5000)}`)).toBe('string');
    expect(typeof optimizer.solveMath(`${'one '.repeat(5000)}plus 1`)).toBe('string');
    expect(typeof optimizer.solveMath(`${'('.repeat(5000)}1${')'.repeat(5000)} plus 1`)).toBe('string');
  });

  test('leaves very long numbers to the API without working them out', () => {
    // A 100,000-digit decimal used to take seconds to reduce
    let digits = '';
    for (let i = 0; i < 100000; i++) digits += (i * 7919) % 10;
    const started = performance.now();
    expect(optimizer.solveMath(`0.${digits} plus 1`)).toBe('Error: Too long to answer here');
    expect(optimizer.solveMath(`${'9'.repeat(1001)} plus 1`)).toBe('Error: Too long to answer here');
    expect(performance.now() - started).toBeLessThan(1000);
    // Up to 1000 digits is fine when the answer can be shown
    expect(optimizer.solveMath(`0.${'0'.repeat(990)}5 times 2 times 10 to the power of 990`)).toBe(1);
  });

  test('reads a long run of letters quickly', () => {
    // Cleaning runs on every message, before the app checks its length
    const start = performance.now();
    expect(optimizer.recognizeMath(`${'a'.repeat(200000)} 2 plus 2`)).toBe(true);
    expect(optimizer.solveMath(`${'a'.repeat(200000)}!`)).toMatch(/^Error/);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test('reads zero only on its own or after "point"', () => {
    expect(optimizer.solveMath('zero plus one')).toBe(1);
    expect(optimizer.solveMath('zero point five plus one')).toBe(1.5);
    expect(optimizer.solveMath('one point zero five plus one')).toBe(2.05);
  });

  test('reads typed operators and question punctuation', () => {
    const cases = [
      ['\u22126 over 3', -2], // a minus sign, not a hyphen
      ['6×7 over 2', 21],
      ['6 ÷ 3', 2],
      ['10 \u2212 4 × 2', 2],
      ['2+2=', 4],
      ['2 + 2 = ?', 4],
      ["what's 2 plus 2, thanks!", 4],
      ['What\u2019s 2+2?', 4], // a phone's curly apostrophe
      ['6 over 3, thanks', 2],
      ['(2+3)?', 5],
      ['2+2 ?', 4],
      ['what is 2 plus 2??', 4],
      ['2 + 2 = ? thanks', 4],
      ['twenty\u2212five plus one', 16], // the minus sign is not a hyphen
      ['6×7', 42],
      ['2^\u22121', 0.5],
      ['6×\u22122', -12],
      ['5\u2212\u22123', 8],
    ];
    for (const [question, answer] of cases) {
      // The app asks recognizeMath first, so it has to see these as sums too
      expect(optimizer.recognizeMath(question), question).toBe(true);
      expect(optimizer.solveMath(question), question).toBe(answer);
    }
    expect(optimizer.solveMath('twenty-five plus one')).toBe(26); // a hyphen still joins number words
  });

  test('leaves symbols it does not know to the API', () => {
    // These used to be deleted, which changed the question: "6×7 over 2" was
    // 67 over 2, "[2+3]*4" was 14 and "1 + 2x = 7" was 15
    const questions = [
      '6 over 3%', '1 + 2x = 7', '2 plus 2 = 5', '[2+3]*4', '{2+3}*4', '√9 plus 1', '2² plus 1',
      '1,000 plus 1', '1,5 plus 1', '3! plus 1', '2 plus 2!', '$5 plus 3', '5–3', '2?3', '"2+2"',
      'one plus four!', '2 plus eleven!', 'FOUR! plus 1', // a factorial after a number word
      'twenty zero plus one', 'zero hundred plus one', 'one thousand zero plus one', // not numbers
      '2+?+3', '2 plus ? plus 3', '2 times ? minus 3', // a "?" may stand for a number
      '0 + 0.999...', '0 + 0.999...?', '1 divided by 3 = 0.333...', '2 plus 2...', // may be a repeating decimal
      // A lone "x" right after a number may be algebra, not a kiss
      '10 - 2 x', '3 + 2 x', 'what is 6 x 7 x', '(2+3) x', 'two plus two x', 'one plus twenty-five x',
      '2××3', '2*×3', '2×*3', '2××-3', '2÷÷3', // two operators in a row, not a power
      '2 * (3, -4)', 'one thousand, two hundred plus one', '2, 3 plus 1', // a comma inside the question
      '2 + 3, - 1', '2 plus 2, times 3', '(1, -2) + (3, -4)', 'twenty, five plus 1',
      // A hyphen joins tens to a unit and nothing else
      'one hundred-two plus one', 'one hundred-twenty plus 1', 'thirty-zero plus 1', 'two thousand-five plus 1',
      'one point two-five plus 1',
      '2 x! 3', '2 plus 2 x!', // "x!" may be a factorial
      // Past 2^51 a double holds nothing finer than a half
      '9007199254740991 over 3', '10000000000000001 over 3', '2251799813685248.3 plus 0',
    ];
    for (const question of questions) expect(typeof optimizer.solveMath(question), question).toBe('string');
  });

  test('keeps the working small, so each step stays quick', () => {
    // (2/3)^7000 is about 18,000 bits; a double never needs more than about 1,100
    expect(optimizer.solveMath(`(2/3)^7000${'*1'.repeat(90)}`)).toBe('Error: Result is too large to show exactly');
    expect(optimizer.solveMath('(2/3)^1000 times (3/2)^1000')).toBe(1);
  });

  test('keeps "**" together next to numbers', () => {
    expect(optimizer.recognizeMath('2**3')).toBe(true);
    expect(optimizer.solveMath('2**3')).toBe(8);
  });

  test('leaves whole numbers exact', () => {
    // 4889859787328992 is below 2^53, so exact; it must not lose its last digit
    expect(optimizer.solveMath('10304333818 times 474544')).toBe(4889859787328992);
  });

  test('does not answer what is left after a sign-off if it is not a sum', () => {
    for (const input of ["what's 6 x thanks", '6 x x', '2 times x', 'love you 3000 x x', 'thanks luv x']) {
      expect(typeof optimizer.solveMath(input)).toBe('string');
    }
  });

  test('does not see an x inside a word as multiplication', () => {
    expect(optimizer.recognizeMath('box 2')).toBe(false);
    expect(typeof optimizer.solveMath('max 3 moreover 2')).toBe('string');
  });
});
