// The real Worker with a stand-in for the AI, so the tests need no account and spend nothing.
import worker, { Counters, type Env } from '../../cloudflare/worker';
import { fakeAi } from '../fake-ai';

export { Counters };
const AI: Env['AI'] = {
  async run(_model, input) {
    const { messages } = input as { messages: { content: string }[] };
    const user = messages[1]!.content;
    // One made-up lender stands for "the day's free allowance is used up".
    if (user.includes('USED UP BANK')) throw new Error('3036: You have used up your daily free allocation of 10,000 neurons.');
    const reply = await fakeAi({ user } as Parameters<typeof fakeAi>[0]);
    return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(reply) } }] };
  },
};
export default { fetch: (request: Request, env: Omit<Env, 'AI'>) => worker.fetch(request, { ...env, AI }) };
