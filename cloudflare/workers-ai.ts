// The free AI service: Cloudflare's own models, reached without a key.
// https://developers.cloudflare.com/workers-ai/
import { AiError, type Provider } from '../api/_lib/providers.js';
import { forProvider } from '../api/_lib/schema.js';

/** Both cost nothing on the Workers Free plan, within its daily allowance. */
export const MAIN_MODEL = '@cf/openai/gpt-oss-20b';
export const SPARE_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export interface AiBinding { run(model: string, input: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<unknown> }

// Enough for a short answer with some thinking, and small enough to spare the daily allowance.
const MAX_TOKENS = 2000;

/** Some models wrap their JSON in a code fence or a sentence. What is inside is still checked against the schema. */
function parse(text: string): unknown {
  const from = text.indexOf('{');
  try {
    return JSON.parse(text.slice(from, text.lastIndexOf('}') + 1));
  } catch {
    throw new AiError('not_json');
  }
}

/** Cloudflare gives its error number in the message. The text itself is never kept. */
function codeOf(e: unknown): string {
  const text = e instanceof Error ? e.message : '';
  // 3036: the day's free allowance is used up. https://developers.cloudflare.com/workers-ai/platform/errors/
  if (/\b3036\b|daily free allocation/i.test(text)) return 'daily_limit';
  const number = /\b(3\d{3}|5\d{3})\b/.exec(text)?.[1];
  return number ? `cf_${number}` : 'cf_error';
}

interface Reply {
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
  response?: unknown;
}

export const workersAi = (ai: AiBinding, model: string): Provider => async (a) => {
  const schema = forProvider(a.schema);
  const chat = model.startsWith('@cf/openai/');
  // The shape is in the prompt too, so a second try can do without the setting that asks for it.
  const input = {
    messages: [
      { role: 'system', content: `${a.system}\nThe required shape, as a JSON Schema: ${JSON.stringify(schema)}` },
      { role: 'user', content: a.user },
    ],
    ...(chat
      ? { max_completion_tokens: MAX_TOKENS, reasoning_effort: 'low',
          ...(a.plain ? {} : { response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } } }) }
      : { max_tokens: MAX_TOKENS, temperature: 0, response_format: { type: 'json_schema', json_schema: schema } }),
  };
  a.signal.throwIfAborted();
  let stop = () => {};
  const stopped = new Promise<never>((_, reject) => {
    stop = () => reject(a.signal.reason as Error);
    a.signal.addEventListener('abort', stop, { once: true });
  });
  let reply: Reply;
  try {
    // The race ends the wait on time even if the service does not act on the signal.
    reply = await Promise.race([ai.run(model, input, { signal: a.signal }), stopped]) as Reply;
  } catch (e) {
    if (a.signal.aborted) throw a.signal.reason;
    throw new AiError(codeOf(e));
  } finally {
    a.signal.removeEventListener('abort', stop);
  }
  const choice = reply?.choices?.[0];
  if (choice) {
    if ((choice.finish_reason && choice.finish_reason !== 'stop') || choice.message?.refusal) throw new AiError('stopped_early');
    return parse(choice.message?.content ?? '');
  }
  if (reply?.response && typeof reply.response === 'object') return reply.response;
  return parse(typeof reply?.response === 'string' ? reply.response : '');
};
