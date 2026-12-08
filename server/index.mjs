import 'dotenv/config';
import { createRequire } from 'node:module';
import express from 'express';
import multer from 'multer';

import { normalizeItems } from './items.mjs';

// Shared with the app at shared/limits.json so the two cannot drift apart.
const require = createRequire(import.meta.url);
const { minMealCalories, maxMealCalories } = require('../shared/limits.json');

const app = express();
app.disable('x-powered-by');
const maxUploadSizeBytes = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 * 1024);
const upload = multer({ limits: { fileSize: maxUploadSizeBytes } });
const port = Number(process.env.PORT || 3001);
// Loopback by default. /analyze has no authentication and spends the owner's
// Gemini quota, so reaching it from the network is an explicit opt-in: set
// HOST=0.0.0.0 (or a specific interface) only on a network you trust.
const host = process.env.HOST?.trim() || '127.0.0.1';
const isLoopback = host === '127.0.0.1' || host === '::1' || host === 'localhost';
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

// One entry per food on the plate, each with a low/high calorie range instead of
// a single blended number the app would have to guess apart afterwards.
const analysisSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          minCalories: { type: 'number' },
          maxCalories: { type: 'number' },
          ingredients: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'number' },
        },
        required: ['name', 'minCalories', 'maxCalories', 'ingredients', 'confidence'],
      },
    },
  },
  required: ['items'],
};

const ANALYSIS_PROMPT =
  'Analyze this food photo. Return only JSON with an items array. Give every distinct main food on the plate its own item - a burger and fries are two items, never one blended estimate. Count small condiments such as ketchup, sauces, dips or dressings inside the dish they come with instead of listing them separately. Each item needs name (string), minCalories and maxCalories (numbers for the visible portion, a realistic range that covers portion-size and recipe uncertainty), ingredients (array of short strings) and confidence (number from 0 to 1). Be conservative: when the portion is unclear, widen the range instead of guessing.';

// /analyze spends the owner's Gemini quota on every call, so a client gets only
// so many scans per window. In-memory and per process by design: restarting the
// server clears the counts, and the app is a single-process dev service.
const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
const rateLimitMaxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 10);
const scanRequests = new Map();

/** Records a scan request from this client, or reports how long until it may retry. */
function takeScanSlot(key) {
  const now = Date.now();
  const windowStart = now - rateLimitWindowMs;
  const recent = (scanRequests.get(key) ?? []).filter((at) => at > windowStart);

  if (recent.length >= rateLimitMaxRequests) {
    scanRequests.set(key, recent);
    const retryAfterMs = recent[0] + rateLimitWindowMs - now;
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  recent.push(now);
  scanRequests.set(key, recent);

  // Forget clients that have gone quiet, so the map cannot grow without bound.
  if (scanRequests.size > 500) {
    for (const [client, times] of scanRequests) {
      if (times.every((at) => at <= windowStart)) scanRequests.delete(client);
    }
  }

  return { allowed: true };
}

/** Refuses a scan before the upload is parsed, so a flood costs no memory. */
function limitScans(request, response, next) {
  const { allowed, retryAfterSeconds } = takeScanSlot(request.ip ?? 'unknown');
  if (!allowed) {
    response.set('Retry-After', String(retryAfterSeconds));
    return response.status(429).json({
      error: `Too many scans from this device. Try again in ${retryAfterSeconds} seconds.`,
    });
  }

  return next();
}

app.get('/health', (_request, response) => response.json({ ok: true }));

app.post('/analyze', limitScans, upload.single('photo'), async (request, response) => {
  if (!process.env.GEMINI_API_KEY) {
    return response.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }
  if (!request.file) {
    return response.status(400).json({ error: 'A food photo is required.' });
  }

  try {
    const image = request.file.buffer.toString('base64');
    const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: ANALYSIS_PROMPT },
          { inlineData: { mimeType: request.file.mimetype, data: image } },
        ] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: analysisSchema },
      }),
    });

    const payload = await geminiResponse.json();
    if (!geminiResponse.ok) return response.status(502).json({ error: payload.error?.message || 'Vision service failed.' });
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return response.status(502).json({ error: 'Vision service returned no analysis.' });

    let result;
    try {
      result = JSON.parse(text);
    } catch {
      return response.status(502).json({ error: 'Vision service returned an unreadable analysis.' });
    }

    // Reject implausible results here so the app never offers them for saving.
    const items = normalizeItems(result?.items);
    if (items.length === 0) {
      return response.status(502).json({
        error: `Vision service returned an unusable estimate (expected food names with ${minMealCalories}-${maxMealCalories} kcal ranges). Try another photo.`,
      });
    }

    return response.json({ items });
  } catch (error) {
    return response.status(502).json({ error: error instanceof Error ? error.message : 'Unable to analyze photo.' });
  }
});

app.listen(port, host, () => {
  console.log(`Food scan API listening on http://${host}:${port}`);
  if (!isLoopback) {
    console.warn(
      `Warning: ${host}:${port} is reachable from other machines, and /analyze has no authentication. Anyone who can reach it can spend your Gemini quota.`,
    );
  }
});
