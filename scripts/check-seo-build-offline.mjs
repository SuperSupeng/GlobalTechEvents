// Run the real npm entrypoint in a disposable copy. No .env or remote fetch.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import 'tsx/esm';
import { groupEventGuides, featuredGuides, selectActiveEvents } from '../src/utils/eventSchedule.ts';
const { SEO_EVENT_PAGES: manual, ALL_SEO_EVENT_PAGES: baseline } = await import('../src/data/seoEventPages.ts');
const { EventRows } = await import('../src/components/EventRows.tsx');

const now = Date.parse('2026-12-29T12:00:00Z');
const bySlug = new Map(baseline.map(page => [page.slug, page]));
const stale = [
  'web-summit-lisbon-2026', 'kubecon-na-2026', 'web-summit-2026', 'africa-tech-festival-2026',
  'slush-2026', 'aws-reinvent-2026', 'west-tech-fest-2026', 'gitex-global-2026',
  'expand-north-star-2026', 'comeup-2026', 'huddle-global-2026', 'waic-up-2027',
];
const history = baseline.filter(page => !manual.some(item => item.slug === page.slug) && !stale.includes(page.slug));
assert.equal(history.length, 68);
function row(id, title, start, end, timezone = 'UTC', status = 'upcoming') {
  return { id, title, status, timezone, tags: ['Featured'], format: 'offline',
    start_time: start + 'T00:00:00+00:00', end_time: end + 'T23:59:59+00:00' };
}
function historical(page, status) {
  return row(page.slug, page.eventName, page.startDate, page.endDate, 'UTC', status);
}
const examples = [
  row('ces-2027', 'CES 2027', '2027-01-06', '2027-01-09', 'America/Los_Angeles'),
  row('nrf-2027', 'NRF 2027', '2027-01-10', '2027-01-12', 'America/New_York'),
  row('mwc-barcelona-2027', 'MWC Barcelona 2027', '2027-03-01', '2027-03-04', 'Europe/Madrid'),
  row('nvidia-gtc-2027', 'NVIDIA GTC 2027', '2027-03-15', '2027-03-18', 'America/Los_Angeles'),
  row('token2049-dubai-2027', 'TOKEN2049 Dubai 2027', '2027-04-21', '2027-04-22', 'Asia/Dubai'),
  row('token2049-singapore-2027', 'TOKEN2049 Singapore 2027', '2027-10-06', '2027-10-07', 'Asia/Singapore'),
];
const waic = row('waic-up-2027', 'WAIC UP! 2027', '2026-12-10', '2026-12-11', 'Asia/Hong_Kong');
const rows = [
  ...history.map(page => historical(page, 'ended')),
  ...stale.map(slug => slug === waic.id ? waic : historical(bySlug.get(slug), 'upcoming')),
  ...examples,
  ...Array.from({ length: 30 - examples.length }, (_, i) =>
    row('future-' + i, 'Future fixture ' + i, '2027-06-01', '2027-06-02')),
  ...['Same Name', 'Same Name', 'Same Name!', 'MWC Barcelona 2027'].map((name, i) =>
    row('collision-' + i, name, '2026-04-01', '2026-04-03', 'UTC', 'ended')),
  ...Array.from({ length: 890 }, (_, i) =>
    row('padding-' + i, 'Archive fixture ' + i, '2026-02-01', '2026-02-02', 'UTC', 'ended')),
  { ...row('timed', 'Timed', '', '', 'America/New_York'), start_time: '2026-12-29T02:00:00Z',
    end_time: '2026-12-29T11:59:59Z', status: 'live' },
].sort((a, b) => a.start_time.localeCompare(b.start_time) || a.id.localeCompare(b.id));

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'gte-offline-seo-'));
const file = name => path.join(sandbox, name);
const read = name => fs.readFileSync(file(name), 'utf8');
const catalog = 'src/data/generatedSEOEventPages.json';
let scenario;
const requests = [];
const server = http.createServer((req, res) => {
  const params = new URL(req.url, 'http://127.0.0.1').searchParams;
  assert.ok(req.url.startsWith('/rest/v1/events?') && !params.has('status'));
  assert.equal(params.get('order'), 'start_time.asc,id.asc');
  assert.equal(req.headers.prefer, 'count=exact');
  const [from, to] = req.headers.range.split('-').map(Number);
  const data = scenario === 'empty' ? [] : scenario === 'missing' ? rows.filter(r => r.id !== history[0].slug)
    : scenario === 'reordered' ? rows.toReversed() : rows;
  const page = data.slice(from, to + 1);
  let total = data.length;
  if (from === 500) {
    if (scenario === 'truncated') page.pop();
    if (scenario === 'empty page') page.length = 0;
    if (scenario === 'count changed') total++;
    if (scenario === 'overlap') page[0] = rows[499];
  }
  if (scenario === 'inverted' || scenario === 'invalid zone') {
    const i = page.findIndex(r => r.id === 'nrf-2027');
    if (i !== -1) page[i] = { ...page[i], ...(scenario === 'inverted'
      ? { start_time: '2027-01-13T00:00:00Z' } : { timezone: null }) };
  }
  if (scenario === 'limit') total = 100001;
  const range = (page.length ? from + '-' + (from + page.length - 1) : '*') + '/' + total;
  requests.push(req.headers.range + ' → ' + range);
  res.writeHead(206, { 'Content-Range': range, 'Content-Type': 'application/json' });
  res.end(JSON.stringify(page));
});

async function build(label, expectedError) {
  scenario = label;
  requests.length = 0;
  const child = spawn('npm', ['run', 'build:seo'], {
    cwd: sandbox, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: sandbox, npm_config_offline: 'true', npm_config_update_notifier: 'false',
      TSX_DISABLE_CACHE: '1', VITE_SUPABASE_URL: 'http://127.0.0.1:' + server.address().port, VITE_SUPABASE_ANON_KEY: 'fixture',
      NODE_OPTIONS: '--import=' + pathToFileURL(file('restrict.mjs')).href, NO_WRITES: expectedError ? '1' : '0' },
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  const [code] = await once(child, 'close');
  assert.equal(code, expectedError ? 1 : 0, output);
  if (expectedError) {
    assert.match(output, expectedError);
    assert.doesNotMatch(output, /Unexpected write/);
  } else {
    assert.equal(requests.length, 3);
    console.log(output.trim());
  }
  console.log('PASS HTTP', label, '| exit', code, '|', requests.join(', '), expectedError ? '| 0 generator writes' : '');
}

function verify() {
  const pages = JSON.parse(read(catalog));
  const lookup = new Map(pages.map(page => [page.slug, page]));
  assert.equal(lookup.size, pages.length);
  assert.equal(pages.filter(p => p.eventId).length, rows.length);
  assert.deepEqual(lookup.get('stripe-sessions-2027'), bySlug.get('stripe-sessions-2027'));
  const home = read('index.html');
  const [active, archive] = read('public/events/index.html').split('</head>')[1].split('<details>');
  const [current, past] = read('public/llms.txt').split('## Past');
  const sitemap = read('public/sitemap.xml');
  const grouped = groupEventGuides(pages, now);
  const react = items => renderToStaticMarkup(createElement(EventRows, { items }));
  const reactActive = react(grouped.upcoming);
  const reactArchive = react(grouped.past);
  assert.equal(grouped.upcoming.length, 31);
  assert.equal(grouped.undated.length, 0);
  const picks = featuredGuides(pages, now).map(item => item.slug);
  assert.deepEqual(picks, ['nrf-2027', 'mwc-barcelona-2027', 'token2049-dubai-2027', 'stripe-sessions-2027']);
  assert.equal(selectActiveEvents(pages, now, true).length, 0);
  const calendar = selectActiveEvents(pages, now);
  assert.equal(calendar.length, 30);
  assert.ok(calendar.every(page => page.startDate.startsWith('2027') && page.isAllDay));
  for (const slug of bySlug.keys()) assert.ok(lookup.has(slug), slug);
  for (const { slug } of pages) {
    const url = '/events/' + slug;
    assert.ok(fs.existsSync(file('public' + url + '/index.html')), slug);
    assert.ok(sitemap.includes(url + '</loc>'), slug);
    assert.ok(active.includes(url + '"') || archive.includes(url + '"'), slug);
    assert.ok(current.includes(url + ')') || past.includes(url + ')'), slug);
  }
  for (const slug of [...history.map(page => page.slug), ...stale, 'timed']) {
    const url = '/events/' + slug;
    for (const doc of [home, active, current, reactActive]) assert.ok(!doc.includes(url + '"') && !doc.includes(url + ')'), slug);
    for (const doc of [archive, reactArchive]) assert.ok(doc.includes('data-status="ended" href="' + url + '"'), slug);
    assert.ok(past.includes(url + '): Ended,'), slug);
  }
  for (const event of [...examples, waic]) {
    const page = lookup.get(event.id);
    assert.equal(page.eventId, event.id);
    assert.equal(page.startDate, event.start_time.slice(0, 10));
    assert.equal(page.endDate, event.end_time.slice(0, 10));
    assert.ok(page.isWholeDayPlaceholder);
    const html = read('public/events/' + event.id + '/index.html');
    assert.ok(html.includes('"startDate":"' + page.startDate + '"') && html.includes('"endDate":"' + page.endDate + '"'));
    if (event !== waic) {
      for (const doc of [active, reactActive]) assert.ok(doc.includes('data-status="upcoming" href="/events/' + page.slug + '"'));
      assert.ok(current.includes('/events/' + page.slug + '): Upcoming,'));
    }
    console.log('PASS dates', page.slug, page.startDate, page.endDate, page.timezone, event === waic ? 'Ended' : 'Upcoming');
  }
  assert.equal(lookup.get('timed').startDate, '2026-12-28');
  assert.match(lookup.get('timed').faq[0].a, /December 28, 2026 - December 29, 2026/);
  for (const slug of ['same-name', 'same-name-2', 'same-name-3', 'mwc-barcelona-2027-2']) assert.ok(lookup.has(slug));
  console.log('PASS', pages.length, 'details, directory, sitemap and llms.txt | 101/101 baseline incl manual-only Stripe | 68 historical + 12 stale upcoming + timed expiry archived | 30 future placeholders | normal Featured 0 | 4 editorial picks');
  return new Map(pages.map(page => [page.slug, page.eventId]));
}

try {
  for (const name of ['package.json', 'tsconfig.json', 'index.html', 'src', 'scripts', 'public', 'api']) {
    fs.cpSync(name, file(name), { recursive: true });
  }
  fs.symlinkSync(path.resolve('node_modules'), file('node_modules'), 'dir');
  fs.writeFileSync(file('restrict.mjs'), `
    import fs from 'node:fs';
    const localFetch = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      if (new URL(url).origin !== process.env.VITE_SUPABASE_URL) throw Error('Non-local fetch');
      return localFetch(url, { ...options, redirect: 'error' });
    };
    if (process.argv[1]?.endsWith('generate-seo-static-pages.mjs')) {
      Date.now = () => ${now};
      if (process.env.NO_WRITES === '1') for (const name of ['mkdirSync', 'rmSync', 'writeFileSync']) {
        fs[name] = () => { throw Error('Unexpected write ' + name); };
      }
    }
  `);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  console.log('Synthetic fixtures only | 127.0.0.1:' + server.address().port, '| UTC', new Date(now).toISOString());
  for (const label of ['empty', 'empty page', 'truncated', 'count changed', 'limit']) await build(label, /empty, partial or uncounted/);
  await build('overlap', /duplicate ID/);
  await build('inverted', /invalid venue dates/);
  await build('invalid zone', /invalid venue dates/);
  await build('missing', /1 missing existing slugs/);
  const original = read(catalog);
  fs.writeFileSync(file(catalog), JSON.stringify([...baseline, baseline[0]]));
  await build('duplicate slug', /duplicate slug/);
  fs.writeFileSync(file(catalog), original);
  await build('complete');
  const first = verify();
  await build('reordered');
  assert.deepEqual(verify(), first);
  console.log('PASS same names, normalized slug collisions and manual overlap retain stable identities on reversed input');
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  fs.rmSync(sandbox, { recursive: true, force: true });
  console.log('Mock server stopped and sandbox removed');
}
