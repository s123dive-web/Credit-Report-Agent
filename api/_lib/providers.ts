// One small interface over four kinds of AI service. The choice is a setting (O2.1).
import Anthropic from '@anthropic-ai/sdk';
import { forProvider, type Schema } from './schema.js';

export interface Ask {
  system: string;
  user: string;
  schema: Schema;
  signal: AbortSignal;
  /** The second try leaves out optional settings, in case the model rejects one. */
  plain: boolean;
}
export type Provider = (ask: Ask) => Promise<unknown>;
export interface Settings {
  provider: string;
  model: string;
  key: string;
  baseUrl?: string | undefined;
}
/** Carries a code and nothing else, so no reply text can reach a log. */
export class AiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

// Room for the model's own thinking as well as the short JSON reply.
const MAX_TOKENS = 8000;
const parse = (text: string | null | undefined): unknown => {
  try {
    return JSON.parse(text ?? '');
  } catch {
    throw new AiError('not_json');
  }
};
async function post(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal, redirect: 'error',
  });
  if (!r.ok) throw new AiError(`http_${r.status}`);
  return await r.json() as Record<string, unknown>;
}

const anthropic = (s: Settings): Provider => async (a) => {
  const client = new Anthropic({ apiKey: s.key, maxRetries: 0, logLevel: 'off' });
  try {
    const m = await client.messages.create({
      model: s.model, max_tokens: MAX_TOKENS, system: a.system, messages: [{ role: 'user', content: a.user }],
      output_config: {
        format: { type: 'json_schema', schema: forProvider(a.schema) },
        ...(a.plain ? {} : { effort: 'low' as const }),
      },
    }, { signal: a.signal });
    if (m.stop_reason !== 'end_turn') throw new AiError(`stop_${m.stop_reason}`);
    return parse(m.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(''));
  } catch (e) {
    if (e instanceof Anthropic.APIError && e.status) throw new AiError(`http_${e.status}`);
    throw e;
  }
};

const openai = (s: Settings, base: string, strict: boolean): Provider => async (a) => {
  const reply = await post(`${base}/chat/completions`, { authorization: `Bearer ${s.key}` }, {
    model: s.model,
    messages: [{ role: 'system', content: a.system }, { role: 'user', content: a.user }],
    response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema: forProvider(a.schema) } },
    ...(strict ? { max_completion_tokens: MAX_TOKENS } : { max_tokens: MAX_TOKENS }),
    ...(a.plain ? {} : { temperature: 0 }),
  }, a.signal) as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] };
  const c = reply.choices?.[0];
  if (c?.finish_reason !== 'stop' || c.message?.refusal) throw new AiError('stopped_early');
  return parse(c.message?.content);
};

const gemini = (s: Settings): Provider => async (a) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`;
  const reply = await post(url, { 'x-goog-api-key': s.key }, {
    systemInstruction: { parts: [{ text: a.system }] },
    contents: [{ role: 'user', parts: [{ text: a.user }] }],
    generationConfig: {
      responseMimeType: 'application/json', responseJsonSchema: forProvider(a.schema), maxOutputTokens: MAX_TOKENS,
      ...(a.plain ? {} : { temperature: 0 }),
    },
  }, a.signal) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const c = reply.candidates?.[0];
  if (c?.finishReason !== 'STOP') throw new AiError('stopped_early');
  return parse(c.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join(''));
};

export function makeProvider(s: Settings): Provider | null {
  if (!s.model || !s.key) return null;
  switch (s.provider) {
    case 'anthropic': return anthropic(s);
    case 'openai': return openai(s, 'https://api.openai.com/v1', true);
    case 'gemini': return gemini(s);
    case 'openai-compatible':
      return s.baseUrl?.startsWith('https://') ? openai(s, s.baseUrl.replace(/\/+$/, ''), false) : null;
    default: return null;
  }
}

type Env = Record<string, string | undefined>;
/** The main service, then the fallback if one is set. Empty means rules only. */
export function providersFrom(env: Env): Provider[] {
  if (env.AI_ENABLED?.trim().toLowerCase() === 'false') return [];
  const main = makeProvider({
    provider: env.AI_PROVIDER?.trim() || 'anthropic', model: env.AI_MODEL?.trim() ?? '', key: env.AI_API_KEY?.trim() ?? '',
    baseUrl: env.AI_BASE_URL?.trim(),
  });
  const spare = env.AI_FALLBACK_PROVIDER ? makeProvider({
    provider: env.AI_FALLBACK_PROVIDER.trim(), model: env.AI_FALLBACK_MODEL?.trim() ?? '',
    key: env.AI_FALLBACK_API_KEY?.trim() ?? '', baseUrl: env.AI_BASE_URL?.trim(),
  }) : null;
  return [main, spare].filter((p): p is Provider => !!p);
}
