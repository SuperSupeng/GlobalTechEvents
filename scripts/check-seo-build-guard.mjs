import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Exercise the regular generator entrypoint, with no network or repository writes.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'gte-seo-guard-'));
const generator = new URL('./generate-seo-static-pages.mjs', import.meta.url).href;
const row = { id: 'test-001', title: 'Synthetic conference', timezone: 'UTC',
  start_time: '2027-02-12T09:00:00Z', end_time: '2027-02-12T10:00:00Z',
  location: { city: 'Tokyo' }, links: { officialSite: 'https://example.invalid/' } };
const londonUk = { ...row, id: 'london-uk', format: 'offline',
  location: { city: 'London', country: 'UK' }, links: { officialSite: 'https://london.invalid/' } };
const londonCa = { ...londonUk, id: 'london-ca', format: 'hybrid',
  location: { city: 'London', country: 'Canada' }, links: { officialSite: 'https://london.invalid/ca' } };
try {
  for (const file of ['src/data/seoEventPages.ts', 'src/data/generatedSEOEventPages.json', 'src/config/constants.ts', 'public/events']) {
    fs.cpSync(file, path.join(scratch, file), { recursive: true });
  }
  const runGuard = (label, rows, range, expected, env = {}) => {
    const test = `
      import fs from 'node:fs';
      Date.now = () => Date.parse('2026-12-29T12:00:00Z');
      process.chdir(${JSON.stringify(scratch)});
      for (const method of ['mkdirSync', 'rmSync', 'writeFileSync']) {
        fs[method] = () => { throw Error('Unexpected write via ' + method); };
      }
      globalThis.fetch = async () => new Response(${JSON.stringify(JSON.stringify(rows))}, {
        headers: { 'content-range': '${range}' },
      });
      await import('${generator}');
    `;
    const result = spawnSync(process.execPath, ['--import=tsx', '--input-type=module', '-e', test], {
      encoding: 'utf8',
      env: { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_ANON_KEY: 'test', VITE_GTE_ISOLATED_PREVIEW: '0', ...env },
    });
    assert.equal(result.status, 1, result.stderr);
    assert.doesNotMatch(result.stderr, /Unexpected write/);
    const message = result.stderr.match(/SEO build stopped: .*No files changed\./)?.[0];
    assert.ok(message, result.stderr);
    assert.match(message, expected);
    console.log(`PASS build:seo ${label} | exit 1 | 0 generator writes | ${message}`);
  };
  for (const [label, rows, range, expected] of [
    ['empty', [], '*/0', /empty, partial or uncounted/],
    ['truncated', [row], '0-0/2', /empty, partial or uncounted/],
    ['wrong range', [row], '1-1/1', /empty, partial or uncounted/],
    ['unknown count', [row], '0-0/*', /empty, partial or uncounted/],
    ['duplicate identity', [row, row], '0-1/2', /duplicate ID/],
    ['mixed attendance duplicate', [{ ...row, format: 'hybrid' },
      { ...row, id: 'test-002', format: 'offline' }], '0-1/2', /duplicate edition/],
    ['same country mixed attendance', [londonUk,
      { ...londonUk, id: 'london-uk-2', format: 'hybrid' }], '0-1/2', /duplicate edition/],
    ['missing country duplicate', [londonUk,
      { ...londonCa, location: { city: 'London' } }], '0-1/2', /duplicate edition/],
    ['tba country duplicate', [londonUk,
      { ...londonCa, location: { city: 'London', country: 'TBA' } }], '0-1/2', /duplicate edition/],
    ['unknown country duplicate', [londonUk,
      { ...londonCa, format: 'offline', location: { city: 'London', country: 'unknown' } }], '0-1/2', /duplicate edition/],
    ['distinct countries pass dedup', [londonUk, londonCa], '0-1/2', /upstream history incomplete/],
    ['duplicate new edition', [row, { ...row, id: 'test-002', title: 'Synthetic CONFERENCE!',
      location: { city: ' tokyo ' }, links: { source: 'https://www.example.invalid/other' },
      start_time: '2027-02-12T09:30:00Z' }], '0-1/2', /duplicate edition/],
    ['invalid timezone', [{ ...row, timezone: 'Unknown/City' }], '0-0/1', /invalid venue dates/],
    ['missing timezone', [{ ...row, timezone: null }], '0-0/1', /invalid venue dates/],
    ['inverted times', [{ ...row, start_time: row.end_time, end_time: row.start_time }], '0-0/1', /invalid venue dates/],
    ['missing history', [row], '0-0/1', /upstream history incomplete/],
    ['tiny historical fragment', [{ ...row, status: 'ended' }], '0-0/1', /upstream history incomplete/],
  ]) {
    runGuard(label, rows, range, expected);
  }
  const catalogPath = path.join(scratch, 'src/data/generatedSEOEventPages.json');
  const saved = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const tokyo = saved.find(page => page.slug === 'ai-summit-tokyo');
  fs.writeFileSync(catalogPath, JSON.stringify([...saved, { ...tokyo, slug: 'ai-summit-tokyo-2', format: 'offline' }]));
  runGuard('saved v8 duplicate regular', [row], '0-0/1', /duplicate physical edition.*\/events\/ai-summit-tokyo .*\/events\/ai-summit-tokyo-2/);
  runGuard('saved v8 duplicate isolated', [row], '0-0/1', /duplicate physical edition.*\/events\/ai-summit-tokyo .*\/events\/ai-summit-tokyo-2/, { VITE_GTE_ISOLATED_PREVIEW: '1' });
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
