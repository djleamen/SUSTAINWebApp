/**
 * MathOptimizer Module
 * Provides functionalities to recognize, parse, and solve mathematical expressions
 * given in natural language or symbolic form.
 * 
 * Author: SUSTAIN Development Team
 * Last Modified: Jan 2026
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

// Sign-offs at the end of a message: "what's 6 x 7? ta luv x" asks 6 x 7.
const SIGN_OFF_WORDS = new Set([
  'thanks', 'thx', 'ty', 'ta', 'cheers', 'please', 'pls', 'plz', 'luv', 'love', 'mate', 'hun', 'babe'
]);
const KISSES = /^(?:x+|(?:xo)+x?)$/i;

// An "x" right after a number or ")" and right before one; cleanInput leaves
// at most one space between words. See timesX for the hex case.
const TIMES_X = /([\d)])( ?)x( ?)(?=-?[\d(.])/gi;

// A character, an operator, then another character. One character on each side
// finds the same inputs as a whole word would, without the backtracking. The
// right operand may start with a sign, "(" or "." ("2 plus -3", "2 times (3)").
// "x" counts only outside a word: "3 x 4" and "3x4", but not the x in "box".
const MATH_PATTERN = new RegExp(
  String.raw`[\w).][ \t]{0,10}` +
  String.raw`(?:\*\*|[+\-*/^]|\bplus\b|\bminus\b|\btimes\b|\bmultiplied\s+by\b|\bdivided\b|\bover\b` +
  String.raw`|\bto\s+the\s+power\s+of\b|(?<![a-z])x(?![a-z]))` +
  String.raw`[ \t]{0,10}[-+(.]{0,3}\w`,
  'i'
);

function wordValue(word) {
  return UNITS.get(word) ?? TEENS.get(word) ?? TENS.get(word) ?? SCALES.get(word);
}

function isNumberWord(token) {
  /**
   * True for "five", "hundred", "point", "twenty-five" and "one-hundred-and-five".
   * A hyphen at either end, or two in a row, means it is not one word:
   * "-two" is a minus sign and a number.
   */
  const parts = token.toLowerCase().split('-');
  if (parts.includes('')) return false;
  return parts.every((part, i) =>
    wordValue(part) !== undefined || part === 'point' ||
    (part === 'and' && i < parts.length - 1 && parts.slice(0, i).some((p) => SCALES.has(p)))
  );
}

// The most words one hyphenated number is looked for in, once the whole word
// is not a number: bounds the work on a long chain like "two-two-two-...".
const MAX_HYPHENATED_WORDS = 12;

function splitNumberChain(part) {
  // "two-ten-seven" is 2 - 10 - 7 and "twenty-five-two" is 25 - 2: the longest
  // number at the start, then the rest. "x-two" is "x", "-", "two".
  const words = part.split('-');
  const lower = words.map((w) => w.toLowerCase());
  if (!lower.some((w) => wordValue(w) !== undefined)) return [part];
  if (wordsToNumber(lower) !== null) return [part];
  const pieces = [];
  let i = 0;
  while (i < words.length) {
    let j = Math.min(words.length, i + MAX_HYPHENATED_WORDS);
    while (j > i + 1 && wordsToNumber(lower.slice(i, j)) === null) j--;
    if (pieces.length > 0) pieces.push('-');
    pieces.push(words.slice(i, j).join('-'));
    i = j;
  }
  return pieces;
}

function splitHyphens(token) {
  // A hyphen next to a digit, a bracket or the end of a word is a minus sign:
  // "two-1", "1-two", "-two". Between two words it joins a number
  // ("twenty-five", "one-hundred-and-five") or, when they don't make one,
  // is a minus sign too: see splitNumberChain.
  return token.split(/((?<![a-z])-|-(?![a-z]))/i).filter(Boolean).flatMap(splitNumberChain);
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
  // "three point one four", "point five": only units after "point"
  const decimals = words.slice(point + 1); // "and" included, so "point and five" fails
  if (decimals.length === 0 || !decimals.every((w) => UNITS.has(w))) return null;
  const whole = point === 0 ? 0 : wordsToNumber(words.slice(0, point));
  return whole === null ? null : Number(`${whole}.${decimals.map((w) => UNITS.get(w)).join('')}`);
}

function wordsToNumber(words) {
  /**
   * The value of number words that name a single number, or null.
   *
   * "five two" and "nineteen eighty four" are not one number, so they give
   * null rather than a sum: groups below a thousand, each followed by a
   * smaller scale word than the one before, and only units after "point".
   *
   * @param {string[]} words - Lowercase number words, "and" included.
   * @returns {number|null}
   */
  const point = words.indexOf('point');
  if (point !== -1) return decimalWordsToNumber(words, point);
  words = words.filter((w) => w !== 'and');
  if (words.length === 0) return null;
  if (words.length === 1) return wordValue(words[0]) ?? null; // "thousand" included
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
  if (words.length === 0) return total;
  const rest = belowThousand(words);
  return rest === null ? null : total + rest;
}

function significantDigits(literal) {
  return literal.replace('.', '').replace(/^0+/, '').length;
}

function removeFloatNoise(result, expression) {
  /**
   * 0.1 + 0.2 shows as 0.3, not 0.30000000000000004.
   *
   * A double holds any number of up to 15 significant digits exactly, so when
   * every number given has at most 15, digits past the 15th that differ by one
   * unit in the last place are floating-point error. Otherwise they may be real
   * (100000000000000.5, 1000000000000001 / 2) and the result stays as it is.
   */
  if (Number.isInteger(result)) return result;
  const literals = expression.match(/[\d.]+/g) ?? [];
  if (literals.some((literal) => significantDigits(literal) > 15)) return result;
  const rounded = Number(result.toPrecision(15));
  const ulp = 2 ** Math.floor(Math.log2(Math.abs(result))) * Number.EPSILON;
  return Math.abs(rounded - result) <= ulp ? rounded : result;
}

function timesX(match, before, space, after, offset, text) {
  // "x" multiplies only between two numbers ("3x4", "3 x 4", "(1+2) x 3"): not
  // in "2x + 3" or "2x-3", which are algebra, nor after a lone 0, as in the hex
  // number "0x10". A minus sign may follow a spaced x or one after a bracket:
  // "10 x -2", "(2)x-3".
  const negative = text[offset + match.length] === '-';
  if (negative && !(space && after) && before !== ')') return match;
  const partOfNumber = offset > 0 && /[\w.]/.test(text[offset - 1]);
  if (before === '0' && space === '' && !partOfNumber) return match;
  return `${before}${space}*${after}`;
}

function withoutEndPeriods(word) {
  let end = word.length;
  while (end > 0 && word[end - 1] === '.') end--;
  return word.slice(0, end);
}

function removeSignOffs(text) {
  // Drops sign-offs and periods from the end, a word at a time: "2 plus 2.
  // thanks x" asks 2 plus 2. cleanInput leaves one space between words.
  const words = text.split(' ');
  while (words.length > 0) {
    const last = withoutEndPeriods(words.at(-1));
    words[words.length - 1] = last;
    if (last === '' || KISSES.test(last) || SIGN_OFF_WORDS.has(last.toLowerCase())) {
      words.pop();
    } else if (words.length > 1 && `${words.at(-2)} ${last}`.toLowerCase() === 'thank you') {
      words.splice(-2);
    } else {
      break;
    }
  }
  return words.join(' ');
}

function hasBalancedParentheses(expression) {
  let depth = 0;
  for (const char of expression) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

class MathOptimizer {
    constructor() {
      this.wordToOperator = {
        'plus': '+',
        'minus': '-',
        'times': '*',
        'multiplied by': '*',
        'x': '*',
        'X': '*',
        'divided by': '/',
        'over': '/',
        'to the power of': '**',
        '^': '**'
      };
  
    }
  
    cleanInput(userInput) {
      /**
       * Cleans the user input by removing polite phrases and unwanted characters.
       * 
       * @param {string} userInput - The raw user input string.
       * @returns {string} The cleaned user input string.
       */
      userInput = userInput.replace(/^(what is|what's|whats|please|can you|please tell me)\s*/i, '');
      userInput = userInput.replace(/[^\w\s+\-*/^().]/g, '');
      userInput = userInput.replace(/\s+/g, ' ').trim();
      // Drop sign-offs and a sentence-ending period ("2 plus 2. thanks x").
      // Any other period stays, so "1..2" is still invalid rather than 1.2.
      return removeSignOffs(userInput);
    }
  
  recognizeMath(userInput) {
    // Recognizes if the user input contains a mathematical expression
    return MATH_PATTERN.test(userInput);
  }

  convertWordsToNumbers(userInput) {
      /**
       * Converts word-based numbers in the user input to their numeric equivalents.
       *
       * Each run of number words is converted as a whole: word by word,
       * "twenty five" became "20 5". "and" only continues a run after
       * hundred, thousand, million or billion, as in "one hundred and five".
       * A run that doesn't name one number ("five two") is left as words.
       *
       * @param {string} userInput - The user input string with word-based numbers.
       * @returns {string} The user input string with numeric values.
       */
      // Parentheses and operators are tokens of their own, so "two+two" and
      // "(two plus three)" still convert; see splitHyphens for "-".
      // Spaces are tokens too, and are kept, so "-two" stays "-2" rather than "- 2".
      const tokens = userInput.split(/(\*\*|[()+*/^]|\s+)/).filter(Boolean).flatMap(splitHyphens);
      const isSpace = (token) => token.trim() === '';
      const result = [];
      let run = [];
      const flush = () => {
        const trailing = [];
        while (run.length > 0 && (isSpace(run.at(-1)) || run.at(-1).toLowerCase() === 'and')) {
          trailing.unshift(run.pop());
        }
        const words = run.join(' ').toLowerCase().replaceAll('-', ' ').split(/\s+/).filter(Boolean);
        // A lone "point" is not a number: "what's the point" is not math
        const value = words.some((w) => w !== 'point') ? wordsToNumber(words) : null;
        if (value === null) {
          result.push(...run);
        } else {
          result.push(String(value));
        }
        result.push(...trailing);
        run = [];
      };
      for (const token of tokens) {
        if (isSpace(token)) {
          (run.length > 0 ? run : result).push(token);
          continue;
        }
        const continuesNumber = token.toLowerCase() === 'and' &&
          run.some((t) => t.toLowerCase().split('-').some((p) => SCALES.has(p)));
        if (isNumberWord(token) || continuesNumber) {
          run.push(token);
        } else {
          flush();
          result.push(token);
        }
      }
      flush();
      return result.join('');
    }
  
    convertOps(userInput) {
      /**
       * Converts word-based operators in the user input to their symbolic equivalents.
       * 
       * @param {string} userInput - The user input string with word-based operators.
       * @returns {string} The user input string with symbolic operators.
       */
      for (const [word, operator] of Object.entries(this.wordToOperator)) {
        if (!['to the power of', '^', 'x', 'X'].includes(word)) {
          // Whole words only: "over" but not the one in "moreover"
          userInput = userInput.replaceAll(new RegExp(`(?<![a-z])${word}(?![a-z])`, 'gi'), operator);
        }
      }
      userInput = userInput.replaceAll(TIMES_X, timesX);
      // Convert power operators last
      userInput = userInput.replaceAll(/\bto the power of\b/gi, '**');
      userInput = userInput.replaceAll('^', '**');
      return userInput;
    }
  
    solveMath(userInput) {
      /**
       * Solves the mathematical expression contained in the user input.
       * 
       * @param {string} userInput - The user input string containing a math expression.
       * @returns {number|string} The result of the computation or an error message.
       */
      userInput = this.cleanInput(userInput);
      // What a sign-off leaves must still be a sum: "what's 6 x thanks" is not 6
      if (!this.recognizeMath(userInput)) {
        return 'Error: Not a math expression';
      }
      userInput = this.convertWordsToNumbers(userInput);
      userInput = this.convertOps(userInput);
  
      try {
        const result = this.safeMathEval(userInput);
        return result;
      } catch (error) {
        return `Error: ${error.message}`;
      }
    }

    safeMathEval(expression) {
      /**
       * Safely evaluates a mathematical expression.
       * 
       * @param {string} expression - The mathematical expression to evaluate.
       * @returns {number} The result of the evaluated expression.
       * @throws Will throw an error if the expression contains invalid characters or patterns.
       */
      // Keep the spaces: removing them turned "5 2" into 52 and "2 * * 3" into 2**3.
      // Drop leading zeros, which strict mode rejects as octal: "007" -> "7".
      const cleanExpression = expression.trim().replaceAll(/(?<![\d.])0+(?=\d)/g, '');

      // Strict validation: only allow digits, operators, parentheses, decimal points and spaces
      if (!/^[\d+\-*/().\s]+$/.test(cleanExpression)) {
        throw new Error("Invalid characters in expression");
      }

      // Additional security checks to prevent code injection attempts
      const dangerousPatterns = [
        /constructor/i,
        /__proto__/i,
        /prototype/i,
        /function/i,
        /=>/,
        /\[/,
        /\]/,
        /\{/,
        /\}/,
        /;/,
        /,/,
        /\\x/,
        /\\u/
      ];

      for (const pattern of dangerousPatterns) {
        if (pattern.test(cleanExpression)) {
          throw new Error("Expression contains potentially dangerous patterns");
        }
      }

      if (!hasBalancedParentheses(cleanExpression)) {
        throw new Error("Unbalanced parentheses");
      }

      // Parse and evaluate the expression safely
      try {
        // Create a sandboxed function with no access to global scope
        // Use strict mode and immediately invoked function to limit scope
        const func = new Function('"use strict"; return (' + cleanExpression + ')');
        const result = func();
        
        // Validate the result is a finite number
        if (!Number.isFinite(result)) {
          throw new TypeError("Result is not a valid number");
        }
        // Past 2^53 a number is only approximate: 3^40 would show as ...929000
        if (Number.isInteger(result) && !Number.isSafeInteger(result)) {
          throw new RangeError("Result is too large to show exactly");
        }

        return removeFloatNoise(result, cleanExpression);
      } catch (evaluationError) {
        // Re-throw with a more specific error message
        throw new Error(`Invalid mathematical expression: ${evaluationError.message}`, { cause: evaluationError });
      }
    }
  }
  
  export default MathOptimizer;
  