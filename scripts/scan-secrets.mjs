// Fails if anything that looks like a key is in the repo's files or in the built clients (dist/, dist-pages/, dist-cloudflare/).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PATTERNS = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{16,}/],
  ['OpenAI-style key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ['Google key', /\bAIza[A-Za-z0-9_-]{30,}/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['AWS key', /\bAKIA[A-Z0-9]{16}\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['filled-in key variable', /^[ \t]*(?:export[ \t]+)?[A-Z_]*API_KEY[ \t]*=[ \t]*["']?[^\s"'#]{8,}/m],
];
// Names of server secrets have no reason to be in client code either.
const CLIENT_ONLY = [['server secret name', /AI_(?:FALLBACK_)?API_KEY/]];

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\0').filter(Boolean);
const repoFiles = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').filter(existsSync);
const BUILDS = ['dist', 'dist-pages', 'dist-cloudflare'];
if (!BUILDS.every(existsSync)) {
  console.error('scan-secrets: a build is missing. Run "npm run build", "npm run build:pages" and "npm run build:cloudflare" first.');
  process.exit(1);
}
const clientFiles = BUILDS.flatMap(walk);

const hits = [];
const scan = (files, patterns) => {
  for (const file of files) {
    const text = readFileSync(file, 'latin1');
    // The matched text is never printed: CI logs are public.
    for (const [name, re] of patterns) if (re.test(text)) hits.push(`${file}: ${name}`);
  }
};
scan(repoFiles, PATTERNS);
scan(clientFiles, [...PATTERNS, ...CLIENT_ONLY]);
for (const f of repoFiles) if (/(^|\/)\.env(?!\.example$)/.test(f)) hits.push(`${f}: env file in repo`);

if (hits.length) {
  console.error(`scan-secrets: FAILED\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`scan-secrets: clean (${repoFiles.length} repo files, ${clientFiles.length} client files)`);
