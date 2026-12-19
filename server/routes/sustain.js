/**
 * sustain.js
 * 
 * This module defines the /sustain route for the SUSTAIN web application.
 * It handles user input optimization to reduce token usage and CO₂ emissions.
 * The route processes POST requests with user input, applies text optimizations,
 * interacts with the OpenAI API, and returns optimized responses along with
 * statistics on token savings and environmental impact.
 * 
 * Author: SUSTAIN Development Team
 * Last Modified: Jan 2026
 */

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const router = express.Router();
const OpenAI = require('openai');
require('dotenv').config();

// Initialize OpenAI client only if a key is configured, so the server can
// still start and serve non-OpenAI routes without one.
const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

if (!openai) {
  console.warn("OPENAI_API_KEY is not set; chat completions will be unavailable.");
}

// Load phrases to remove from file
const phrasesFilePath = path.join(__dirname, '../phrases_to_remove.txt');
let phrasesToRemove = [];

fs.readFile(phrasesFilePath, 'utf8', (err, data) => {
  /**
   * Reads phrases from phrases_to_remove.txt and stores them in an array.
   * 
   * @param {Error} err - Error object if reading fails.
   * @param {string} data - File content as a string.
   */
  if (err) {
    console.error("Failed to read phrases_to_remove.txt:", err);
  } else {
    phrasesToRemove = data
      .split('\n')
      .map(line => line.trim()) // Trim whitespace
      .filter(line => line.length > 0); // Remove empty lines
  }
});

// Constants for CO₂ calculation
const ENERGY_PER_TOKEN = 0.000002; // kWh per token
const CO2_PER_KWH = 0.4; // kg CO₂ per kWh
// The longest message the route takes, after trimming; a longer one is
// refused rather than cut short, which would change the question
const MAX_INPUT_LENGTH = 1000;

// Cap on response length, configurable via environment.
// 50 was too tight and truncated replies mid-sentence (SUSTAIN#24).
const DEFAULT_MAX_RESPONSE_TOKENS = 100;
const parsedMaxTokens = Number(process.env.SUSTAIN_MAX_TOKENS);
const MAX_RESPONSE_TOKENS = Number.isInteger(parsedMaxTokens) && parsedMaxTokens > 0
  ? parsedMaxTokens
  : DEFAULT_MAX_RESPONSE_TOKENS;

// Store accumulated token savings
let totalTokensSaved = 0;

// Function to escape special characters in a string for regex
const escapeRegex = (phrase) => phrase.replaceAll(/[-/\\^$*+?.()|[\]{}]/g, String.raw`\$&`);

// Count whitespace-separated words, treating an empty/whitespace-only string
// as 0 (''.split(/\s+/) returns [''], i.e. length 1, which would otherwise
// miscount a fully optimized-away prompt as one remaining word).
const countWords = (text) => {
  const trimmed = text.trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
};

const applyContractions = (text) => {
  /**
   * Applies common English contractions to the input text to reduce token count.
   * 
   * @param {string} text - The input text to apply contractions to.
   * @returns {string} - The text with contractions applied.
   */
  const contractions = {
    "I am": "I'm",
    "can not": "can't",
    "and": "&",
    "will not": "won't",
    "do not": "don't",
    "does not": "doesn't",
    "is not": "isn't",
    "are not": "aren't",
    "was not": "wasn't",
    "were not": "weren't",
    "have not": "haven't",
    "has not": "hasn't",
    "had not": "hadn't",
    "would not": "wouldn't",
    "should not": "shouldn't",
    "could not": "couldn't",
    "it is": "it's",
    "that is": "that's",
    "what is": "what's",
    "where is": "where's",
    "who is": "who's",
    "how is": "how's",
    "let us": "let's",
    "you are": "you're",
    "we are": "we're",
    "they are": "they're",
    "cannot": "can't",
  };

  let contractedText = text;
  for (const [key, value] of Object.entries(contractions)) {
    const regex = new RegExp(`\\b${escapeRegex(key)}\\b`, 'gi');
    contractedText = contractedText.replace(regex, value);
  }

  return contractedText;
};

const isMathOptimization = (input) => {
  /**
   * Checks if the input is a simple math expression and computes the result.
   * Answers only when the result is exact, as the browser's MathOptimizer
   * does; anything else goes to the model.
   *
   * @param {string} input - The user input to check.
   * @returns {number|null} - The computed result or null if not a math expression.
   */
  const mathRegex = /^(\d+)\s*([+\-*/])\s*(\d+)$/;
  const match = input.match(mathRegex);
  if (!match) {
    return null;
  }
  const num1 = Number(match[1]);
  const operator = match[2];
  const num2 = Number(match[3]);
  // Past 2^53 a number can't be held exactly: 9007199254740993 reads as
  // 9007199254740992. The browser sends these here, so don't answer them.
  if (!Number.isSafeInteger(num1) || !Number.isSafeInteger(num2)) {
    return null;
  }
  let result;

  switch (operator) {
    case '+':
      result = num1 + num2;
      break;
    case '-':
      result = num1 - num2;
      break;
    case '*':
      result = num1 * num2;
      break;
    case '/':
      // Division by zero would yield Infinity and be reported as a valid
      // "Math detected!" result; treat it as a normal prompt instead.
      if (num2 === 0) {
        return null;
      }
      result = num1 / num2;
      // A quotient that rounds to a whole number without being one isn't exact
      if (Number.isInteger(result) && num1 % num2 !== 0) {
        return null;
      }
      break;
    default:
      return null;
  }

  // Whole numbers are exact up to 2^53; a sum, difference or product past
  // that has been rounded (99999999 * 99999999 is 9999999800000001)
  return Math.abs(result) > Number.MAX_SAFE_INTEGER ? null : result;
};

// Model energy consumption mapping
const MODEL_ENERGY_CONSUMPTION = {
  'gpt-3.5-turbo': 0.000002,
  'gpt-4o': 0.000003,
};

const ALLOWED_MODELS = new Set(['gpt-3.5-turbo', 'gpt-4o']);

// Check the request body. Returns { error } for a request to refuse, or the
// trimmed input and the model to use.
const readRequest = (body) => {
  // Express 5 leaves req.body undefined when the request has no JSON body
  const { userInput, model } = body ?? {};
  if (!userInput || typeof userInput !== 'string') {
    return { error: "Invalid input: userInput is required and must be a string" };
  }
  const input = userInput.trim();
  if (input.length > MAX_INPUT_LENGTH) {
    return { error: `Invalid input: userInput must be at most ${MAX_INPUT_LENGTH} characters` };
  }
  return { input, model: model && ALLOWED_MODELS.has(model) ? model : 'gpt-3.5-turbo' };
};

// Apply contractions and drop the stopword phrases. Returns the optimized
// prompt, the word counts before and after, and the percentage saved.
const optimizePrompt = (input) => {
  let optimizedInput = applyContractions(input);
  if (phrasesToRemove.length > 0) {
    const regex = new RegExp(String.raw`\b(${phrasesToRemove.map(escapeRegex).join("|")})\b`, 'gi');
    optimizedInput = optimizedInput.replace(regex, '').trim();
  }
  const wordsBefore = countWords(input);
  const wordsAfter = countWords(optimizedInput);
  // Guard against an empty original to avoid NaN
  const savings = wordsBefore > 0 ? ((wordsBefore - wordsAfter) / wordsBefore) * 100 : 0;
  return { optimizedInput, wordsBefore, wordsAfter, percentageSaved: Number(savings.toFixed(2)) };
};

router.post('/', async (req, res) => {
  /**
   * POST /sustain
   * Receives user input, optimizes it, and returns the optimized response along with token savings.
   * 
   * @param {Object} req - Express request object.
   * @param {Object} res - Express response object.
   */
  try {
    const request = readRequest(req.body);
    if (request.error) {
      return res.status(400).json({ error: request.error, percentageSaved: 0 });
    }
    const { input: sanitizedInput, model: selectedModel } = request;

    // Predefined response for "What is SUSTAIN?"
    if (sanitizedInput.toLowerCase() === "what is sustain?") {
      return res.json({
        responseText: "I am SUSTAIN, an environmentally-friendly, token-optimized AI wrapper designed to reduce compute costs and increase productivity. I filter out irrelevant words and phrases from prompts and limit responses to essential outputs, minimizing the number of tokens used.",
        percentageSaved: 0
      });
    }

    // Check for math optimization
    const mathResult = isMathOptimization(sanitizedInput);
    if (mathResult !== null) {
      return res.json({
        responseText: `Math detected! Result: ${mathResult}`,
        percentageSaved: 100 // Assuming 100% token savings for math optimizations
      });
    }
    const {
      optimizedInput,
      wordsBefore: originalInputLength,
      wordsAfter: optimizedInputLength,
      percentageSaved: totalSavings,
    } = optimizePrompt(sanitizedInput);

    // Determine energy consumption per token for the selected model
    const energyPerToken = MODEL_ENERGY_CONSUMPTION[selectedModel] || MODEL_ENERGY_CONSUMPTION['gpt-3.5-turbo'];

    // Fail gracefully if the OpenAI client is not configured
    if (!openai) {
      return res.status(503).json({
        error: "OpenAI API is not configured on this server",
        percentageSaved: 0
      });
    }

    // Send only optimized input to OpenAI
    const sustainResponse = await openai.chat.completions.create({
      model: selectedModel,
      messages: [{ 
        role: "system",
        content: "You are SUSTAIN, a token-optimized AI wrapper. STRICTLY FOLLOW THESE RULES: " +
        "1. You CANNOT schedule appointments, manage calendars, send emails, or interact with external services. " +
        "2. If asked to perform an action, RESPOND: 'I cannot perform that action, but I can provide guidance.' " +
        "3. Do NOT claim to automate anything. You ONLY summarize and optimize text."
      },
      { role: "user", content: optimizedInput + " in <20 words." }],
      max_tokens: MAX_RESPONSE_TOKENS,
    });

    // Guard against malformed responses: an empty choices array (e.g. a
    // content-filter refusal) or non-string content would otherwise throw a
    // TypeError that masks the real cause in the generic 500 handler.
    const choice = sustainResponse.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content !== 'string' || content.trim() === '') {
      // Log only the finish reason, not the full response, to avoid emitting
      // potentially sensitive payload data to the logs.
      console.error(`OpenAI returned no usable content (finish_reason: ${choice?.finish_reason ?? 'unknown'})`);
      return res.status(502).json({
        error: "No response from the language model",
        percentageSaved: 0
      });
    }
    const sustainOutputText = content.trim();

    // Update total tokens saved: the words removed from the prompt by
    // optimization (consistent with the percentageSaved calculation above).
    // usage.total_tokens is tokens *consumed* by the call, not saved, so
    // adding it here inflated totalTokensSaved on every request.
    const tokensSaved = originalInputLength - optimizedInputLength;
    totalTokensSaved += tokensSaved;

    // Calculate energy and CO₂ savings
    const energyUsed = tokensSaved * energyPerToken;
    const co2Emissions = energyUsed * CO2_PER_KWH;

    // Send optimized response
    res.json({
      responseText: sustainOutputText,
      percentageSaved: totalSavings,
      energyUsed: energyUsed.toFixed(4),
      co2Emissions: co2Emissions.toFixed(4)
    });

  } catch (error) {
    console.error("OpenAI API Error:", error);
    
    // Return appropriate error response based on error type
    if (error.code === 'insufficient_quota') {
      return res.status(429).json({ 
        error: "API quota exceeded", 
        percentageSaved: 0 
      });
    } else if (error.code === 'rate_limit_exceeded') {
      return res.status(429).json({ 
        error: "Rate limit exceeded", 
        percentageSaved: 0 
      });
    } else {
      return res.status(500).json({ 
        error: "Error processing request", 
        percentageSaved: 0 
      });
    }
  }
});

router.get('/', (req, res) => {
  /**
   * GET /sustain
   * Simple route to check if the SUSTAIN API is running.
   * 
   * @param {Object} req - Express request object.
   * @param {Object} res - Express response object.
   */
  res.json({ message: "SUSTAIN API is running!" });
});

router.get('/co2-savings', (req, res) => {
  /**
   * GET /sustain/co2-savings
   * Returns the total CO₂ savings based on accumulated token savings.
   * 
   * @param {Object} req - Express request object.
   * @param {Object} res - Express response object.
   */
  if (totalTokensSaved === 0) {
    return res.json({ totalKwhSaved: 0, totalCo2Saved: 0 });
  }

  const energySaved = totalTokensSaved * ENERGY_PER_TOKEN;
  const co2Saved = (energySaved * CO2_PER_KWH).toFixed(4);

  res.json({
    totalKwhSaved: energySaved.toFixed(4),
    totalCo2Saved: co2Saved
  });
});

module.exports = router;
// Exported for the tests
module.exports.isMathOptimization = isMathOptimization;
