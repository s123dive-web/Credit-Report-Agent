// The daily counters, in a small database that Cloudflare runs next to the Worker. They survive restarts.
import { DurableObject } from 'cloudflare:workers';
import { createHmac, randomBytes } from 'node:crypto';

type Command = (string | number)[];
const DAY_MS = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Answers the few Redis commands that api/_lib/limits.ts uses. Keys look like "crda:2026-12-26:kind:id". */
export class Counters extends DurableObject {
  private readonly sql = this.ctx.storage.sql;
  private readonly secret: string;

  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env);
    this.sql.exec('CREATE TABLE IF NOT EXISTS counts (day TEXT, key TEXT, member TEXT, n INTEGER, PRIMARY KEY (day, key, member)) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS secret (value TEXT)');
    const [row] = this.sql.exec<{ value: string }>('SELECT value FROM secret').toArray();
    this.secret = row?.value ?? randomBytes(32).toString('hex');
    if (!row) this.sql.exec('INSERT INTO secret VALUES (?)', this.secret);
  }

  /** Nothing readable is stored: every id is scrambled with a secret that never leaves this database. */
  private hide(text: string): string {
    return createHmac('sha256', this.secret).update(text).digest('hex').slice(0, 32);
  }

  async pipeline(commands: Command[]): Promise<number[]> {
    const results = commands.map(([name, rawKey, value]) => {
      const day = String(rawKey).split(':')[1] ?? '';
      const key = this.hide(String(rawKey));
      if (name === 'INCR') {
        return this.sql.exec<{ n: number }>(
          "INSERT INTO counts VALUES (?, ?, '', 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n", day, key).one().n;
      }
      if (name === 'SADD') {
        return this.sql.exec('INSERT OR IGNORE INTO counts VALUES (?, ?, ?, 1)', day, key, this.hide(String(value))).rowsWritten > 0 ? 1 : 0;
      }
      if (name === 'SCARD') {
        return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM counts WHERE day = ? AND key = ?', day, key).one().n;
      }
      return 1; // EXPIRE: the alarm below clears old days.
    });
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
    return results;
  }

  override async alarm(): Promise<void> {
    this.sql.exec('DELETE FROM counts WHERE day < ?', dayOf(Date.now()));
    if (this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM counts').one().n > 0) await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
  }
}
