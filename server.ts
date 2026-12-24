import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Audio TTS requires v1beta (SDK 3.0+ defaults to v1).
const apiKey = process.env.GEMINI_API_KEY;
const audioAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const CACHE_DIR = path.resolve(__dirname, '.tts-cache');
const MAX_CACHE_ITEMS = 96;
const ALLOWED_SPEAKERS = new Set(['sheru', 'chintu']);

try {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
} catch {
  // proceed with in-memory cache only if disk is read-only
}

const ttsCache = new Map<string, Buffer>();
const inFlight = new Map<string, Promise<Buffer>>();
let rateLimitUntil = 0;

function stripVocalTags(text: string): string {
  return text
    .replace(/<(breath|laugh|gasp|sigh|chuckle|groan)>/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getCacheFilePath(cacheKey: string): string | null {
  if (!/^[a-f0-9]{64}$/.test(cacheKey)) return null;
  const resolved = path.resolve(CACHE_DIR, `${cacheKey}.wav`);
  if (!resolved.startsWith(CACHE_DIR + path.sep)) return null;
  return resolved;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const status = (err as { status?: number })?.status;
  return status === 429 || /\b429\b|rate limit|resource_exhausted|quota/i.test(msg);
}

async function synthesizeSpeech(
  text: string,
  speaker: 'sheru' | 'chintu',
  style?: string
): Promise<Buffer> {
  if (!audioAi) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const normalizedText = stripVocalTags(text).slice(0, 360);
  if (!normalizedText) {
    throw new Error('Dialogue text is empty.');
  }

  const voice = speaker === 'sheru' ? 'Charon' : 'Puck';
  const defaultStyle =
    speaker === 'sheru'
      ? 'Deep, booming, gravelly North Indian mafia boss lion speaking dramatic Hindi with a heavy authentic Indian accent, menacing pauses, swagger, and horror villain intensity.'
      : 'Excited, slightly nervous young Indian news reporter speaking natural Hindi with a genuine Indian accent and urgent broadcast energy.';
  const actingStyle = (style || defaultStyle).trim().slice(0, 260);

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${TTS_MODEL}|${speaker}|${voice}|${actingStyle}|${normalizedText}`)
    .digest('hex');

  const memCached = ttsCache.get(cacheKey);
  if (memCached) return memCached;

  const diskPath = getCacheFilePath(cacheKey);
  if (diskPath && fs.existsSync(diskPath)) {
    try {
      const buf = fs.readFileSync(diskPath);
      if (buf.length > 44) {
        ttsCache.set(cacheKey, buf);
        return buf;
      }
    } catch {
      // fall through to regenerate
    }
  }

  const now = Date.now();
  if (now < rateLimitUntil) {
    const err = new Error('Voice quota temporarily reached. Please try again later.') as Error & {
      status?: number;
      retryAfterMs?: number;
    };
    err.status = 429;
    err.retryAfterMs = rateLimitUntil - now;
    throw err;
  }

  const existing = inFlight.get(cacheKey);
  if (existing) return existing;

  const job = (async () => {
    try {
      const interaction = await audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text: normalizedText,
            annotations: [
              {
                type: 'speech_metadata',
                style: actingStyle,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'hi-IN',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('No audio returned by TTS model.');
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');

      if (ttsCache.size >= MAX_CACHE_ITEMS) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, wavBuffer);

      if (diskPath) {
        try {
          fs.writeFileSync(diskPath, wavBuffer);
        } catch {
          // non-fatal if disk write fails
        }
      }
      return wavBuffer;
    } catch (err) {
      if (isRateLimitError(err)) {
        // Pause further upstream calls briefly so we never hammer a rate-limited quota
        rateLimitUntil = Date.now() + 120_000;
      }
      throw err;
    }
  })();

  inFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    inFlight.delete(cacheKey);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.post('/api/tts', async (req, res) => {
    try {
      if (!audioAi) {
        res.status(503).json({
          error: 'Voice service is unavailable because GEMINI_API_KEY is not set in Settings > Secrets.',
        });
        return;
      }

      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const rawSpeaker =
        typeof req.body?.speaker === 'string' ? req.body.speaker.toLowerCase() : 'sheru';
      const rawStyle = typeof req.body?.style === 'string' ? req.body.style : undefined;

      const text = rawText.trim();
      if (!text || text.length > 360) {
        res.status(400).json({ error: 'Dialogue text must be between 1 and 360 characters.' });
        return;
      }

      if (!ALLOWED_SPEAKERS.has(rawSpeaker)) {
        res.status(400).json({ error: 'Invalid speaker.' });
        return;
      }

      const wav = await synthesizeSpeech(text, rawSpeaker as 'sheru' | 'chintu', rawStyle);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.status(200).send(wav);
    } catch (err) {
      if (isRateLimitError(err)) {
        res.setHeader('Retry-After', '120');
        res.status(429).json({
          code: 'RATE_LIMITED',
          error:
            'Voice quota reached on the current key. Upgrading to a paid tier in Settings > Secrets unlocks higher voice limits.',
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'TTS generation failed.';
      console.warn('TTS error:', message);
      res.status(502).json({ error: message });
    }
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sheru Ki Raat server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
