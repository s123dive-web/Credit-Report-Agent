import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { clientAddress, makeServer } from '../../server/app';

const root = mkdtempSync(join(tmpdir(), 'site-'));
let server: Server;
let base = '';
beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubEnv('AI_API_KEY', '');
  mkdirSync(join(root, 'dist/assets'), { recursive: true });
  writeFileSync(join(root, 'dist/index.html'), '<p>home</p>');
  writeFileSync(join(root, 'dist/assets/a.js'), 'let a;');
  writeFileSync(join(root, 'secret.txt'), 'outside');
  server = makeServer(join(root, 'dist')).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(root, { recursive: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** fetch() tidies "../" away before sending; this sends the path exactly as written. */
const raw = (path: string) => new Promise<number>((done, fail) =>
  request(base, { path }, (r) => { r.resume(); done(r.statusCode!); }).on('error', fail).end());

describe('the web server', () => {
  it('serves the page fresh and the assets for good, both with the security headers', async () => {
    const page = await fetch(`${base}/?x=1`);
    expect(await page.text()).toBe('<p>home</p>');
    expect(page.headers.get('cache-control')).toBe('no-cache');
    expect(page.headers.get('content-type')).toMatch('text/html');
    const asset = await fetch(`${base}/assets/a.js`);
    expect(await asset.text()).toBe('let a;');
    expect(asset.headers.get('cache-control')).toMatch('immutable');
    expect(asset.headers.get('content-encoding')).toBe('gzip');
    for (const r of [page, asset, await fetch(`${base}/none`)]) {
      expect(r.headers.get('content-security-policy')).toMatch("default-src 'none'");
      expect(r.headers.get('x-frame-options')).toBe('DENY');
    }
  });
  it('serves nothing outside the built site', async () => {
    for (const p of ['/../secret.txt', '/assets/../../secret.txt', '/%2e%2e/secret.txt', '/package.json', '/assets/', '//etc/passwd', '/api/other']) {
      expect(await raw(p), p).toBe(404);
    }
    expect((await fetch(base, { method: 'POST' })).status).toBe(405);
  });
  it('passes the three tasks through the same checks', async () => {
    const post = (path: string, headers: Record<string, string>, body = '{}') => fetch(base + path, { method: 'POST', headers, body });
    const json = { 'content-type': 'application/json' };
    for (const p of ['/api/read-repair', '/api/review', '/api/write-letter']) {
      expect((await post(p, { ...json, origin: 'https://evil.example' })).status).toBe(403);
      expect((await post(p, { ...json, origin: base })).status).toBe(400);
      expect((await post(p, { ...json, origin: base }, 'x'.repeat(30_000))).status).toBe(413);
      expect((await fetch(base + p)).status).toBe(405);
    }
    const ids = { visitor: crypto.randomUUID(), run: crypto.randomUUID() };
    const r = await post('/api/write-letter', { ...json, origin: base },
      JSON.stringify({ ...ids, error: 'closed_still_open', months: [], facts: [{ field: 'member_name', value: 'KONKAN FINANCE LTD' }] }));
    expect([r.status, await r.json()]).toEqual([503, { error: { code: 'ai_off' } }]);
  });
  it('takes the address the load balancer saw, not one the visitor typed', () => {
    expect(clientAddress('1.1.1.1, 203.0.113.7, 35.191.0.1', 'x')).toBe('203.0.113.7');
    expect(clientAddress('203.0.113.7', 'x')).toBe('203.0.113.7');
    expect(clientAddress(undefined, '127.0.0.1')).toBe('127.0.0.1');
  });
});
