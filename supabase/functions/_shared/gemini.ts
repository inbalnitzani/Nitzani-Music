// Thin wrappers around the Gemini REST API (free tier).
// Needs the GEMINI_API_KEY secret: `supabase secrets set GEMINI_API_KEY=...`

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const EMBED_MODEL = 'gemini-embedding-2';
// Matches songs.embedding vector(1536); gemini-embedding-2 normalises truncated vectors itself
const EMBED_DIMENSIONS = 1536;
// Choosing 5 of 40 songs is a light task, so use the low-latency model. gemini-3.8-flash
// (built for long agentic work) let requests run past 45s; 2.5 models need prior access.
export const CHAT_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

// Picking 5 of 40 songs needs little reasoning. Gemini 3 models take a thinking level,
// 2.x models a token budget; long thinking made requests hang for minutes.
// Gemini 3 should run at its default temperature: lower values can make it loop until cut off.
const IS_GEMINI_2 = CHAT_MODEL.startsWith('gemini-2');
const SAMPLING_CONFIG = IS_GEMINI_2
  ? { temperature: 0.7, thinkingConfig: { thinkingBudget: 0 } }
  : { thinkingConfig: { thinkingLevel: 'low' } };
// 5 short reasons fit easily; the cap stops a runaway answer from hitting the timeout
const MAX_OUTPUT_TOKENS = 4096;
// Give up well before the Edge Function's own wall-clock limit so the client gets an answer
const DEFAULT_TIMEOUT_MS = 60_000;
const CHAT_TIMEOUT_MS = 45_000;

export class GeminiRateLimitError extends Error {}
export class GeminiTimeoutError extends Error {}

async function call<T>(path: string, body: unknown, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');

  let res: Response;
  try {
    res = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new GeminiTimeoutError(`Gemini ${path} took longer than ${timeoutMs / 1000}s`);
    }
    throw err;
  }
  if (res.status === 429) throw new GeminiRateLimitError(await res.text());
  if (!res.ok) throw new Error(`Gemini ${path} failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<T>;
}

// gemini-embedding-2 takes the retrieval task as a text prefix instead of a taskType
export const queryText = (query: string) => `task: search result | query: ${query}`;
export const documentText = (title: string | null, text: string) => `title: ${title || 'none'} | text: ${text}`;

export async function embed(text: string): Promise<number[]> {
  const data = await call<{ embedding: { values: number[] } }>(`${EMBED_MODEL}:embedContent`, {
    content: { parts: [{ text }] },
    embedContentConfig: { outputDimensionality: EMBED_DIMENSIONS },
  });
  return data.embedding.values;
}

export async function embedMany(texts: string[]): Promise<number[][]> {
  const data = await call<{ embeddings: { values: number[] }[] }>(`${EMBED_MODEL}:batchEmbedContents`, {
    requests: texts.map(text => ({
      model: `models/${EMBED_MODEL}`,
      content: { parts: [{ text }] },
      embedContentConfig: { outputDimensionality: EMBED_DIMENSIONS },
    })),
  });
  return data.embeddings.map(e => e.values);
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

/** Runs one generateContent call constrained to `schema` (JSON Schema) and returns the parsed JSON. */
export async function generateJson<T>(system: string, turns: ChatTurn[], schema: unknown): Promise<T> {
  const data = await call<{
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: unknown;
  }>(
    `${CHAT_MODEL}:generateContent`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map(t => ({ role: t.role, parts: [{ text: t.text }] })),
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        ...SAMPLING_CONFIG,
      },
    },
    CHAT_TIMEOUT_MS,
  );
  const finishReason = data.candidates?.[0]?.finishReason;
  console.log(`Gemini ${CHAT_MODEL} finished: ${finishReason}, usage: ${JSON.stringify(data.usageMetadata)}`);
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('');
  if (finishReason === 'MAX_TOKENS') throw new Error('Gemini hit the output limit before finishing');
  if (!text) throw new Error('Gemini returned no content');
  return JSON.parse(text) as T;
}
