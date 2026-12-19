/**
 * MathOptimizer Module
 * Answers simple arithmetic in the chat locally, so it doesn't cost an API call.
 *
 * A question is read in three steps:
 *   1. cleanInput drops "what is", punctuation and sign-offs ("thanks x").
 *   2. tokenize turns the rest into numbers, operators and brackets. Digits and
 *      number words ("twenty-five", "three point five") both become numbers.
 *   3. A small parser works out the value with exact fractions, so 0.1 + 0.2 is
 *      exactly 0.3 and large whole numbers keep every digit. The answer is
 *      rounded once, at the end, for display.
 * Anything that doesn't fit, such as "2x + 3" or "box plus 2", or that has no
 * exact answer, such as 2 ^ 0.5, gives an "Error: ..." string, and the app asks
 * the API instead. A wrong answer here would be shown as fact; an API call only
 * costs a few tokens.
 *
 * Author: SUSTAIN Development Team
 * Last Modified: Dec 2026
 */

// Number words by role, for checking that a run of words names one number
const UNITS = new Map(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9
}));
const TEENS = new Map(Object.entries({
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
}));
const TENS = new Map(Object.entries({
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
}));
const SCALES = new Map(Object.entries({
  hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9
}));
// A number splits into groups at these, largest first
const LARGE_SCALES = ['billion', 'million', 'thousand'];

// Operator words, and the operator each one means
const OPERATOR_WORDS = new Map(Object.entries({
  plus: '+', minus: '-', times: '*', over: '/', x: '*'
}));
// Operators of more than one word, tried where their first word starts
const OPERATOR_PHRASES = [
  [/multiplied by\b/iy, '*'],
  [/divided by\b/iy, '/'],
  [/to the power of\b/iy, '^']
];

// Sign-offs at the end of a message: "what's 6 x 7? ta luv x" asks 6 x 7.
const SIGN_OFF_WORDS = new Set([
  'thanks', 'thx', 'ty', 'ta', 'cheers', 'please', 'pls', 'plz', 'luv', 'love', 'mate', 'hun', 'babe'
]);
const KISSES = /^(?:x+|(?:xo)+x?)$/i;

// A character, an operator, then another character. One character on each side
// finds the same inputs as a whole word would, without the backtracking. The
// right operand may start with a sign, "(" or "." ("2 plus -3", "2 times ( 3 )").
// "x" counts only outside a word: "3 x 4" and "3x4", but not the x in "box".
const MATH_PATTERN = new RegExp(
  String.raw`[\w).][ \t]{0,10}` +
  String.raw`(?:\*\*|[+\-*/^]|\bplus\b|\bminus\b|\btimes\b|\bmultiplied\s+by\b|\bdivided\b|\bover\b` +
  String.raw`|\bto\s+the\s+power\s+of\b|(?<![a-z])x(?![a-z]))` +
  String.raw`[ \t]{0,10}(?:[-+(.][ \t]?){0,3}\w`,
  'i'
);

const QUESTION_START = /^(what is|what['\u2019]s|whats|please|can you|please tell me)\s*/i;
// ×, ÷ and the minus sign (−), as typed on phones or pasted, read as * / -
// A typed minus sign is always a minus, never a hyphen, so it gets a space before
// it: "twenty−five" is 20 - 5, and "2^−1" stays 2^ -1
const TYPED_OPERATORS = { '\u2212': ' -', '×': ' * ', '÷': ' / ' };
// A comma before a space or the end ("1,000" and "1,5" are left for the API)
const QUESTION_PUNCTUATION = /,(?=\s|$)/g;
// A digit or a word, to find where the last number in a question ends
const DIGIT_OR_WORD = /\d|[a-z]+/gi;
// "!" after a word that is not a number ("thanks!"). After a number, in digits
// or words, it is a factorial ("3!", "four!"), which goes to the API.
// The lookbehind starts a match only at the start of a word, so a long run of
// letters is read once rather than once per letter
const EXCLAMATION = /(?<![a-z])([a-z]+)!/gi;
// A "!" after a number word or "x" may be a factorial ("four!", "2 x! 3"),
// so it stays, and the question goes to the API
const isFactorialOf = (word) => word.toLowerCase() === 'x' || wordValue(word.toLowerCase()) !== undefined;

// Limits that keep a long or huge question from tying up the page; past them
// the question goes to the API.
const MAX_TOKENS = 200;
const MAX_DIGITS = 1000; // the longest number written in digits, as in the Python app
// An answer is shown as a double, which runs from about 2^-1074 to 2^1024, so
// 4096 bits leaves room for working. Each step reduces its fraction, and that
// costs time in proportion to the square of this limit.
const MAX_BITS = 4096;
const MAX_NUMBER_WORDS = 40; // the most words one number is looked for in

const DECIMAL = /(?:\d+(?:\.\d+)?|\.\d+)/y;
const WORD = /[a-z]+/iy;

// ---------------------------------------------------------------- fractions

function gcd(a, b) {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function bitLength(n) {
  return (n < 0n ? -n : n).toString(2).length;
}

function integerRoot(n, k) {
  // The k-th root of n >= 0 when it is a whole number, else null
  if (n < 2n) return n;
  const size = BigInt(bitLength(n));
  if (k > size) return null; // the root is between 1 and 2
  let x = 1n << ((size + k - 1n) / k); // at least the root; Newton's method from above
  for (;;) {
    const y = ((k - 1n) * x + n / x ** (k - 1n)) / k;
    if (y >= x) break;
    x = y;
  }
  return x ** k === n ? x : null;
}

class Fraction {
  // An exact rational number n / d, with d > 0 and no common factor
  constructor(n, d = 1n) {
    if (d === 0n) throw new RangeError('Division by zero');
    if (d < 0n) [n, d] = [-n, -d];
    const g = gcd(n < 0n ? -n : n, d);
    this.n = n / g;
    this.d = d / g;
    if (bitLength(this.n) + bitLength(this.d) > MAX_BITS) {
      throw new RangeError('Result is too large to show exactly');
    }
  }

  static parse(text) {
    // "12", "0.5", ".5": exactly the decimal written
    const match = /^(\d*)(?:\.(\d+))?$/.exec(text);
    if (!match || !(match[1] || match[2])) throw new SyntaxError(`Not a number: ${text}`);
    const [, whole, fraction = ''] = match;
    return new Fraction(BigInt((whole || '0') + fraction), 10n ** BigInt(fraction.length));
  }

  add(other) { return new Fraction(this.n * other.d + other.n * this.d, this.d * other.d); }
  sub(other) { return new Fraction(this.n * other.d - other.n * this.d, this.d * other.d); }
  mul(other) { return new Fraction(this.n * other.n, this.d * other.d); }
  div(other) { return new Fraction(this.n * other.d, this.d * other.n); }
  neg() { return new Fraction(-this.n, this.d); }

  root(k) {
    // The k-th root, when it is a fraction too: 4 and 0.25 have whole square roots
    const n = this.n < 0n ? null : integerRoot(this.n, k);
    const d = integerRoot(this.d, k);
    if (n === null || d === null) throw new RangeError('No exact answer');
    return new Fraction(n, d);
  }

  pow(exponent) {
    // Exact for a whole exponent, and for a fraction p/q when the q-th root is
    // whole, as in 4 ^ 0.5 or 27 ^ (2/3). Anything else, such as 2 ^ 0.5, has
    // no exact answer and gives up.
    if (exponent.d !== 1n) return this.root(exponent.d).pow(new Fraction(exponent.n));
    const k = exponent.n < 0n ? -exponent.n : exponent.n;
    // n ** k has at least k * (bitLength(n) - 1) bits; 0, 1 and -1 stay small
    if (BigInt(Math.max(bitLength(this.n), bitLength(this.d)) - 1) * k > BigInt(MAX_BITS)) {
      throw new RangeError('Result is too large to show exactly');
    }
    const n = this.n ** k;
    const d = this.d ** k;
    return exponent.n < 0n ? new Fraction(d, n) : new Fraction(n, d);
  }

  toNumber() {
    // The nearest double, rounding half to even, as dividing two doubles does
    const a = this.n < 0n ? -this.n : this.n;
    let e = Math.max(a.toString(2).length - this.d.toString(2).length - 53, -1074);
    let m;
    let rest;
    let divisor;
    for (;;) {
      const num = e < 0 ? a << BigInt(-e) : a;
      divisor = e < 0 ? this.d : this.d << BigInt(e);
      m = num / divisor;
      rest = num - m * divisor;
      if (m < 2n ** 53n) break;
      e++; // the first guess can be one bit short
    }
    if (2n * rest > divisor || (2n * rest === divisor && m % 2n === 1n)) m++;
    const value = Number(m) * 2 ** e;
    return this.n < 0n ? -value : value;
  }
}

function combine(left, op, right) {
  switch (op) {
    case '+': return left.add(right);
    case '-': return left.sub(right);
    case '*': return left.mul(right);
    case '/': return left.div(right);
    default: return left.pow(right);
  }
}

function toAnswer(value) {
  /**
   * The number to show for a value: rounded once, to the nearest double, so
   * 0.1 + 0.2 shows 0.3 and 1 / 3 shows 0.3333333333333333. A result that
   * would look like a whole number without being one (1 + 2^-60, or 10^-400
   * rounded to 0), that would end in a made-up ".5" (past 2^51), or that is
   * past 2^53 and so can't be shown digit for digit, is left to the API.
   */
  const closest = value.toNumber();
  if (!Number.isFinite(closest) || Math.abs(closest) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Result is too large to show exactly');
  }
  if (Number.isInteger(closest) && value.d !== 1n) {
    throw new RangeError('Result needs more digits than can be shown');
  }
  // From 2^51 up a double holds nothing finer than a half, so 9007199254740991
  // over 3 would show as 3002399751580330.5. Only an exact half is shown there.
  if (Math.abs(closest) >= 2 ** 51 && value.d !== 1n && value.d !== 2n) {
    throw new RangeError('Result needs more digits than can be shown');
  }
  return closest;
}

// ------------------------------------------------------------- number words

function wordValue(word) {
  return UNITS.get(word) ?? TEENS.get(word) ?? TENS.get(word) ?? SCALES.get(word);
}

function dropFinalQuestionMarks(text) {
  // A "?" after the last number ends the question ("6 x 7? ta luv x",
  // "2 + 2 = ?"). One before it may stand for a number ("2+?+3"), so it is
  // kept, and the question goes to the API.
  let end = 0;
  for (const match of text.matchAll(DIGIT_OR_WORD)) {
    if (/\d/.test(match[0]) || wordValue(match[0].toLowerCase()) !== undefined) {
      end = match.index + match[0].length;
    }
  }
  return text.slice(0, end) + text.slice(end).replaceAll('?', ' , ');
}

function belowHundred(words) {
  // "five", "nineteen", "twenty", "twenty five"
  if (words.length === 1) {
    return UNITS.get(words[0]) ?? TEENS.get(words[0]) ?? TENS.get(words[0]) ?? null;
  }
  if (words.length === 2 && TENS.has(words[0]) && UNITS.has(words[1])) {
    return TENS.get(words[0]) + UNITS.get(words[1]);
  }
  return null;
}

function belowThousand(words) {
  // "five", "nineteen hundred five": one word before "hundred", and at most
  // a number below 100 after it, so "twenty five hundred" is not read as 2500.
  const i = words.indexOf('hundred');
  if (i === -1) return belowHundred(words);
  const head = i === 1 ? belowHundred(words.slice(0, 1)) : null;
  const tail = i === words.length - 1 ? 0 : belowHundred(words.slice(i + 1));
  return head === null || tail === null ? null : head * 100 + tail;
}

function decimalWordsToNumber(words, point) {
  // "three point one four", "point five"
  const decimals = words.slice(point + 1);
  if (decimals.length === 0 || !decimals.every((w) => UNITS.has(w))) return null;
  const whole = point === 0 ? '0' : wordsToNumber(words.slice(0, point));
  return whole === null ? null : `${whole}.${decimals.map((w) => UNITS.get(w)).join('')}`;
}

function wordsToNumber(words) {
  /**
   * The value of number words that name a single number, as a decimal string,
   * or null.
   *
   * "five two" and "nineteen eighty four" are not one number, so they give
   * null rather than a sum: groups below a thousand, each followed by a
   * smaller scale word than the one before, "and" only after a scale word,
   * and only units after "point".
   *
   * @param {string[]} words - Lowercase number words, "and" included.
   * @returns {string|null}
   */
  if (words.length === 0 || words.at(-1) === 'and') return null;
  const point = words.indexOf('point');
  if (point !== -1) return decimalWordsToNumber(words, point);
  const isAndAfterScale = (w, i) => w === 'and' && i > 0 && SCALES.has(words[i - 1]);
  if (words.some((w, i) => w === 'and' && !isAndAfterScale(w, i))) return null;
  words = words.filter((w) => w !== 'and');
  if (words.length === 1) return String(wordValue(words[0]) ?? '') || null; // "thousand" too
  if (words.includes('zero')) return null; // "twenty zero" and "zero hundred" are not numbers
  let total = 0;
  for (const scale of LARGE_SCALES) {
    const i = words.indexOf(scale);
    if (i !== -1) {
      const group = belowThousand(words.slice(0, i));
      if (group === null) return null;
      total += group * SCALES.get(scale);
      words = words.slice(i + 1);
    }
  }
  if (words.length === 0) return String(total);
  const rest = belowThousand(words);
  return rest === null ? null : String(total + rest);
}

function isNumberWord(word) {
  return wordValue(word) !== undefined || word === 'point' || word === 'and';
}

// ------------------------------------------------------------------ tokens

function collectNumberWords(text, start) {
  /**
   * The run of number words from `start`, what joins them (' ' or '-'), and
   * where the run ends.
   */
  const words = [];
  const separators = []; // separators[i] comes after words[i]
  let i = start;
  for (;;) {
    WORD.lastIndex = i;
    const match = WORD.exec(text);
    if (!match || !isNumberWord(match[0].toLowerCase())) break;
    words.push(match[0].toLowerCase());
    i = WORD.lastIndex;
    const separator = text[i];
    if ((separator !== ' ' && separator !== '-') || !/[a-z]/i.test(text[i + 1] ?? '')) break;
    separators.push(separator);
    i++;
  }
  // The loop may have stepped past a separator into a word that isn't a number
  return { words, separators, end: separators.length === words.length ? i - 1 : i };
}

function hyphenJoins(left, right) {
  // A hyphen joins tens to a unit ("twenty-five"), comes before a scale
  // ("one-hundred") or next to "and" or "point" ("one-hundred-and-five").
  // Anywhere else it can be read two ways: "one hundred-two" is 102, or 100 - 2.
  return (TENS.has(left) && UNITS.get(right) > 0) || SCALES.has(right)
    || ['and', 'point'].includes(left) || ['and', 'point'].includes(right);
}

function readNumberWords(text, start, tokens) {
  /**
   * Reads a run of number words from `start` and adds its numbers to tokens.
   *
   * The longest number at the start of the run is taken, then the next.
   * Words joined by a hyphen must make one number, in a way hyphens are
   * written ("twenty-five", "one-hundred-and-five"): "twenty-five-hundred"
   * (2500, or 25 - 100?), "one hundred-two" (102, or 100 - 2?) and "ten-two"
   * (8, or a score?) give up. Two numbers with only a space between them ("five
   * two") are left side by side, which the parser rejects.
   *
   * @returns {number} Where the run ends.
   */
  const { words, separators, end: runEnd } = collectNumberWords(text, start);
  for (let k = 0; k + 1 < words.length; k++) {
    if (separators[k] === '-' && !hyphenJoins(words[k], words[k + 1])) {
      throw new SyntaxError('A hyphen between number words can be read two ways');
    }
  }
  let at = 0;
  while (at < words.length) {
    let end = Math.min(words.length, at + MAX_NUMBER_WORDS);
    while (end > at && wordsToNumber(words.slice(at, end)) === null) end--;
    if (end === at) throw new SyntaxError(`Not a number: ${words[at]}`);
    if (end < words.length && separators[end - 1] === '-') {
      throw new SyntaxError('A hyphen between number words can be read two ways');
    }
    tokens.push({ type: 'number', value: Fraction.parse(wordsToNumber(words.slice(at, end))) });
    if (tokens.length > MAX_TOKENS) throw new RangeError('Too long to answer here');
    at = end;
  }
  return runEnd;
}

function readWord(text, start, tokens) {
  // An operator word, an operator phrase, or a run of number words
  for (const [phrase, op] of OPERATOR_PHRASES) {
    phrase.lastIndex = start;
    if (phrase.test(text)) {
      tokens.push({ type: op });
      return phrase.lastIndex;
    }
  }
  WORD.lastIndex = start;
  const word = WORD.exec(text)[0].toLowerCase();
  if (OPERATOR_WORDS.has(word)) {
    tokens.push({ type: OPERATOR_WORDS.get(word), x: word === 'x' });
    return WORD.lastIndex;
  }
  if (isNumberWord(word)) return readNumberWords(text, start, tokens);
  throw new SyntaxError(`Not a math word: ${word}`);
}

function readDigits(text, number, tokens) {
  // A number written in digits; number is its match. Returns where it ends.
  const end = number.index + number[0].length;
  // A lone 0 before an x is a hex number ("0x10"), not 0 times 10
  if (number[0] === '0' && /x/i.test(text[end] ?? '')) throw new SyntaxError('Hex number');
  // Checked before the digits become a BigInt, which takes time to reduce
  if (number[0].length > MAX_DIGITS) throw new RangeError('Too long to answer here');
  tokens.push({ type: 'number', value: Fraction.parse(number[0]) });
  return end;
}

function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    DECIMAL.lastIndex = i;
    const number = DECIMAL.exec(text);
    if (char === ' ') {
      i++;
    } else if (number) {
      i = readDigits(text, number, tokens);
    } else if (text.startsWith('**', i)) {
      tokens.push({ type: '^' });
      i += 2;
    } else if ('+-*/^()'.includes(char)) {
      tokens.push({ type: char });
      i++;
    } else if (/[a-z]/i.test(char)) {
      i = readWord(text, i, tokens);
    } else {
      throw new SyntaxError(`Unexpected "${char}"`);
    }
    if (tokens.length > MAX_TOKENS) throw new RangeError('Too long to answer here');
  }
  return tokens;
}

// ------------------------------------------------------------------ parser

class Parser {
  /**
   * Evaluates tokens by the usual rules:
   *
   *   expression = term (("+" | "-") term)*
   *   term       = unary (("*" | "/") unary)*
   *   unary      = ("+" | "-") unary | power
   *   power      = primary ("^" unary)?      2^3^2 is 2^9
   *   primary    = number | "(" expression ")"
   *
   * Two readings that people disagree on are refused, so the API answers:
   * a sign before a power ("-2^2": -4 or 4?), and a sign after an "x"
   * ("2x - 3" is algebra, not 2 * -3).
   */
  at = 0;

  constructor(tokens) {
    this.tokens = tokens;
  }

  peek() { return this.tokens[this.at]?.type; }
  next() { return this.tokens[this.at++]; }

  evaluate() {
    const value = this.expression();
    if (this.at < this.tokens.length) throw new SyntaxError('Unexpected token');
    return value;
  }

  expression() {
    let value = this.term();
    while (this.peek() === '+' || this.peek() === '-') {
      const op = this.next().type;
      value = combine(value, op, this.term());
    }
    return value;
  }

  term() {
    let value = this.unary();
    while (this.peek() === '*' || this.peek() === '/') {
      const token = this.next();
      if (token.x && (this.peek() === '+' || this.peek() === '-')) {
        throw new SyntaxError('"x" before a sign reads as algebra');
      }
      value = combine(value, token.type, this.unary());
    }
    return value;
  }

  unary(signed = false) {
    if (this.peek() === '+' || this.peek() === '-') {
      const op = this.next().type;
      const value = this.unary(true);
      return op === '-' ? value.neg() : value;
    }
    return this.power(signed);
  }

  power(signed) {
    const base = this.primary();
    if (this.peek() !== '^') return base;
    if (signed) throw new SyntaxError('A sign before a power can be read two ways');
    this.next();
    return combine(base, '^', this.unary());
  }

  primary() {
    const token = this.next();
    if (token?.type === 'number') return token.value;
    if (token?.type === '(') {
      const value = this.expression();
      if (this.next()?.type !== ')') throw new SyntaxError('Unbalanced parentheses');
      return value;
    }
    throw new SyntaxError('Expected a number');
  }
}

// ---------------------------------------------------------------- sign-offs

function withoutEndMarks(word) {
  // "thanks...", and "x!" (a kiss, once it is known not to follow a number)
  let end = word.length;
  while (end > 0 && (word[end - 1] === '.' || word[end - 1] === '!')) end--;
  return word.slice(0, end);
}

function endsInNumber(word) {
  // "7", "(2+3)", "two" or "twenty-five"
  if (/[\d)]/.test(word.at(-1))) return true;
  let start = word.length;
  while (start > 0 && /[a-z]/i.test(word[start - 1])) start--;
  return wordValue(word.slice(start).toLowerCase()) !== undefined;
}

function isSignOff(words, bare) {
  // A lone "x" right after a number may be algebra ("10 - 2 x"), so it is a
  // kiss only after punctuation or another sign-off ("6 x 7? x", "thanks x")
  if (bare.toLowerCase() === 'x') return words.length < 2 || !endsInNumber(words.at(-2));
  return KISSES.test(bare) || SIGN_OFF_WORDS.has(bare.toLowerCase());
}

function removeSignOffs(text) {
  // Drops sign-offs, question punctuation (the "," words cleanInput makes)
  // and a sentence-ending period from the end, a word at a time: "2 plus 2.
  // thanks x" asks 2 plus 2. cleanInput leaves one space between words.
  const words = text.split(' ');
  while (words.length > 0) {
    const word = words.at(-1);
    const bare = withoutEndMarks(word);
    if (word === ',' || word === '.' || (bare !== '' && isSignOff(words, bare))) {
      words.pop();
    } else if (words.length > 1 && `${words.at(-2)} ${bare}`.toLowerCase() === 'thank you') {
      words.splice(-2);
    } else {
      // One period ends the sentence. More may mark a repeating decimal
      // ("0 + 0.999..." is 1), so they stay and the question goes to the API.
      if (word.endsWith('.') && !word.endsWith('..')) words[words.length - 1] = word.slice(0, -1);
      break;
    }
  }
  return words.join(' ');
}

// ------------------------------------------------------------------- class

class MathOptimizer {
  cleanInput(userInput) {
    /**
     * Cleans the user input by removing polite phrases and unwanted characters.
     *
     * @param {string} userInput - The raw user input string.
     * @returns {string} The cleaned user input string.
     */
    userInput = userInput.replace(QUESTION_START, '');
    userInput = userInput.replace(/[\u2212×÷]/g, (symbol) => TYPED_OPERATORS[symbol]);
    // A comma, or a "?" after the last number, becomes a "," word. At the end
    // removeSignOffs drops it ("2 plus 2, thanks") and can tell a kiss after
    // it ("6 x 7? x") from algebra ("10 - 2 x"). Anywhere else it stays, as
    // does every other symbol, for the tokenizer, which sends the question to
    // the API: "2 * (3, -4)", "6 over 3%", "[2+3]*4", "√9 plus 1" and
    // "1 + 2x = 7" mean something else without it.
    userInput = dropFinalQuestionMarks(userInput.replace(QUESTION_PUNCTUATION, ' , '));
    userInput = userInput.replace(EXCLAMATION, (match, word) => (isFactorialOf(word) ? match : `${word} `));
    userInput = userInput.replace(/\s+/g, ' ').trim();
    // Drop sign-offs and a sentence-ending period ("2 plus 2. thanks x").
    // Any other period stays, so "1..2" and "0.999..." go to the API.
    userInput = removeSignOffs(userInput);
    // An "=" at the end asks for the answer: "2 + 2 =" and "2+2=?"
    return userInput.replace(/ ?=$/, '');
  }

  recognizeMath(userInput) {
    // Whether the input looks like a sum at all; solveMath decides if it is one.
    // It reads the cleaned input, as solveMath does, so "6×7" counts.
    return MATH_PATTERN.test(this.cleanInput(userInput));
  }

  solveMath(userInput) {
    /**
     * Solves the mathematical expression contained in the user input.
     *
     * @param {string} userInput - The user input string containing a math expression.
     * @returns {number|string} The result, or an "Error: ..." string when the
     *   input can't be answered exactly here and should go to the API.
     */
    userInput = this.cleanInput(userInput);
    // What a sign-off leaves must still be a sum: "what's 6 x thanks" is not 6
    if (!MATH_PATTERN.test(userInput)) {
      return 'Error: Not a math expression';
    }
    try {
      return toAnswer(new Parser(tokenize(userInput)).evaluate());
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error;
      return `Error: ${error.message}`;
    }
  }
}

export default MathOptimizer;
