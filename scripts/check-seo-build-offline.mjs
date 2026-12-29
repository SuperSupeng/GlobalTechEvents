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
import { groupEventGuides, featuredGuides, homepageLeads, selectActiveEvents } from '../src/utils/eventSchedule.ts';
const { SEO_EVENT_PAGES: manual, ALL_SEO_EVENT_PAGES: baseline } = await import('../src/data/seoEventPages.ts');
const { EventRows } = await import('../src/components/EventRows.tsx');

const now = Date.parse('2026-12-29T12:00:00Z');
const bySlug = new Map(baseline.map(page => [page.slug, page]));
const stale = [
  'web-summit-lisbon-2026', 'kubecon-na-2026', 'web-summit-2026', 'africa-tech-festival-2026',
  'slush-2026', 'aws-reinvent-2026', 'west-tech-fest-2026', 'gitex-global-2026',
  'expand-north-star-2026', 'comeup-2026', 'huddle-global-2026', 'waic-up-2027',
];
const generic = baseline.filter(page => !manual.some(item => item.slug === page.slug));
const history = generic.filter(page => !stale.includes(page.slug));
assert.equal(generic.length, 76);
assert.equal(history.length, 68);
function row(id, title, start, end, timezone = 'UTC', status = 'upcoming') {
  const guide = bySlug.get(id);
  const city = guide?.city ?? ({ 'ces-2027': 'Las Vegas', 'nvidia-gtc-2027': 'San Jose' })[id];
  return { id, title, status, timezone, tags: ['Featured'], format: guide?.format ?? 'offline',
    location: { city: city ?? 'Fixture City', country: guide?.country }, links: { officialSite: guide?.officialUrl ?? 'https://example.invalid/' + id },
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
    ({ ...row('collision-' + i, name, '2026-04-01', '2026-04-03', 'UTC', 'ended'), location: { city: 'City ' + i } })),
  ...Array.from({ length: 890 }, (_, i) =>
    row('padding-' + i, 'Archive fixture ' + i, '2026-02-01', '2026-02-02', 'UTC', 'ended')),
  { ...row('timed', 'Timed', '', '', 'America/New_York'), start_time: '2026-12-29T02:00:00Z',
    end_time: '2026-12-29T11:59:59Z', status: 'live' },
].sort((a, b) => a.start_time.localeCompare(b.start_time) || a.id.localeCompare(b.id));

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'gte-offline-seo-'));
const file = name => path.join(sandbox, name);
const read = name => fs.readFileSync(file(name), 'utf8');
const catalog = 'src/data/generatedSEOEventPages.json';
const tokyo = rows.find(event => event.id === 'ai-summit-tokyo');
const summit = { ...tokyo, timezone: 'Asia/Tokyo', start_time: '2026-01-25T00:40:00Z', end_time: '2026-01-25T08:30:00Z',
  location: { ...tokyo.location, venue: 'Hall B' }, organizer: { name: 'Fixture organizer' },
  links: { ...tokyo.links, registration: 'https://example.invalid/tokyo/registration' } };
const oneTokyo = rows.map(event => event === tokyo ? summit : event);
const offline = { ...summit, format: 'offline' };
const tokyoTwice = [...oneTokyo, { ...offline, id: 'other-tokyo' }];
const tokyoAmbiguousVenue = [...oneTokyo, { ...offline, id: 'other-tokyo', location: { ...offline.location, venue: 'Hall C' } }];
const tokyoAmbiguousOrganizer = [...oneTokyo, { ...offline, id: 'other-tokyo', organizer: { name: 'Other organizer' } }];
const tokyoAmbiguousReg = [...oneTokyo, { ...offline, id: 'other-tokyo', links: { ...offline.links, registration: 'https://example.invalid/tokyo/alt' } }];
const london = rows.find(event => event.id === 'python-data-science-bootcamp');
const canadaHybrid = { ...london, id: 'canadian-bootcamp', format: 'hybrid', timezone: 'America/Toronto',
  location: { city: 'London', country: 'Canada' }, links: { officialSite: 'https://python-bootcamp.io/ca' } };
const canadaOffline = { ...canadaHybrid, format: 'offline' };
const withoutLondon = rows.filter(event => event !== london);
const mixedLondon = [...rows, canadaHybrid];
const twoLondons = [...rows, canadaOffline];
const londonMissing = [...rows, { ...canadaHybrid, location: { city: 'London' } }];
const londonTba = [...rows, { ...canadaHybrid, location: { city: 'London', country: 'TBA' } }];
const londonUnknown = [...rows, { ...canadaOffline, location: { city: 'London', country: 'unknown' } }];
const osaka = { ...tokyo, id: '0000', location: { city: 'Osaka' }, links: { source: 'https://osaka.invalid' } };
const seoul = { ...row('001', 'Stripe Sessions 2027', '2027-02-09', '2027-02-10', 'Asia/Seoul'),
  location: { city: 'Seoul' }, links: { officialSite: 'https://seoul.invalid' } };
const changed = rows.map(event => event.id === 'ces-2027' ? { ...event, location: {} }
  : event.id === 'nrf-2027' ? { ...event, start_time: '2027-01-09T00:00:00Z' } : event);
// The old UTC prefixes identify the same edition even when a precise instant
// lands on a different venue day. These are synthetic, not production times.
const shifted = new Map([
  ['techgala-japan-2026', ['Asia/Tokyo', '2026-01-26T15:00:00Z', '2026-01-29T14:59:59Z', '2026-01-27', '2026-01-29']],
  ['startup-day-2026', ['Europe/Tallinn', '2026-01-27T22:00:00Z', '2026-01-30T21:59:59Z', '2026-01-28', '2026-01-30']],
  ['web-summit-qatar-2026', ['Asia/Qatar', '2026-01-31T21:00:00Z', '2026-02-04T20:59:59Z', '2026-02-01', '2026-02-04']],
  ['africa-tech-summit-nairobi-2026', ['Africa/Nairobi', '2026-02-10T21:00:00Z', '2026-02-12T20:59:59Z', '2026-02-11', '2026-02-12']],
  ['tech-week-sf-2026', ['America/Los_Angeles', '2026-10-05T07:00:00Z', '2026-10-12T06:59:59Z', '2026-10-05', '2026-10-11']],
]);
const batch = new Set(history.slice(0, 57).map(p => p.slug));
const other = rows.filter(event => !generic.some(page => page.slug === event.id));
const keep = n => [...other, ...generic.slice(0, n).map(page => historical(page, 'ended'))];
const impostor = event => ({ ...event, location: osaka.location, links: osaka.links });
const tech = rows.find(event => event.id === 'techgala-japan-2026');
const legacy = rows.map(event => {
  if (!shifted.has(event.id)) return event;
  const [timezone, start_time, end_time] = shifted.get(event.id);
  return { ...event, timezone, start_time, end_time, links: { source: event.links.officialSite } };
});
const shiftedTech = legacy.find(event => event.id === tech.id);
const next = { ...tokyo, id: '2027', status: 'upcoming',
  start_time: '2027-02-11T00:00:00Z', end_time: '2027-02-11T23:59:59Z' };
const renamed = new Set(history.slice(0, 3).map(page => page.slug));
const tweaks = rows.map(event => renamed.has(event.id) ? { ...event, title: event.title + ' updated' } : event);
const variants = {
  oneTokyo, tokyoTwice, reversedTwice: tokyoTwice.toReversed(),
  tokyoAmbiguousVenue, tokyoAmbiguousOrganizer, tokyoAmbiguousReg,
  tokyoOffline: rows.map(event => event === tokyo ? offline : event),
  tokyoOnline: [...oneTokyo, { ...summit, id: 'online-tokyo', format: 'online' }],
  stealTokyo: rows.map(event => event === tokyo ? { ...offline, id: 'other-tokyo' } : event),
  onlyCanada: [...withoutLondon, canadaHybrid],
  countryOnly: [...withoutLondon, canadaOffline],
  mixedLondon, reversedMixedLondon: mixedLondon.toReversed(),
  twoLondons, reversedTwoLondons: twoLondons.toReversed(),
  londonMissing, reversedLondonMissing: londonMissing.toReversed(),
  londonTba, reversedLondonTba: londonTba.toReversed(),
  londonUnknown,
  onlyLondonMissing: [...withoutLondon, { ...canadaOffline, location: { city: 'London' } }],
  onlyLondonTba: [...withoutLondon, { ...canadaHybrid, location: { city: 'London', country: 'TBA' } }],
  onlyLondonUnknown: [...withoutLondon, { ...canadaOffline, location: { city: 'London', country: 'unknown' } }],
  idcountry: rows.map(event => event === london ? { ...london, location: { city: 'London', country: 'Canada' } } : event),
  idcountryMissing: rows.map(event => event === london ? { ...london, location: { city: 'London' } } : event),
  idcountryTba: rows.map(event => event === london ? { ...london, location: { city: 'London', country: 'TBA' } } : event),
  missing: rows.filter(event => event !== tokyo),
  filtered: rows.filter(event => event.status !== 'ended'),
  noEnded: rows.map(event => ({ ...event, status: 'upcoming' })),
  collapsed: rows.filter(event => !batch.has(event.id)),
  keep38: keep(38), keep39: keep(39),
  mix39: [...keep(38), impostor(historical(generic[38], 'ended'))],
  mixYear: [...keep(38), { ...historical(generic[38], 'ended'), id: 'previous-year',
    start_time: '2025-01-25T00:00:00Z', end_time: '2025-01-25T23:59:59Z' }],
  fake39: [...other, ...generic.slice(0, 39).map(page => impostor(historical(page, 'ended')))],
  conflict57: rows.map(event => batch.has(event.id) ? { ...event, links: osaka.links } : event),
  legacy, twoClaims: legacy,
  shift57: rows.map(event => batch.has(event.id) ? { ...event, timezone: 'Asia/Tokyo',
    start_time: event.start_time.slice(0, 10) + 'T23:30:00Z', end_time: event.end_time.slice(0, 10) + 'T23:45:00Z' } : event),
  replacement: rows.map(event => event === tokyo ? next : event),
  next: [...rows, next],
  two: [...rows, { ...tech, id: 'another-row' }],
  twoshift: [...legacy, { ...shiftedTech, id: 'another-row' }],
  clashshift: [...rows, { ...shiftedTech, id: 'another-row' }],
  manualClaims: [...rows, { ...examples[1], id: 'other-nrf', title: bySlug.get('nrf-2027').eventName }],
  idyear: rows.map(event => event === tech ? { ...event, start_time: '2027-01-26T00:00:00Z',
    end_time: '2027-01-29T23:59:59Z', status: 'upcoming' } : event),
  idformat: rows.map(event => event === tokyo ? { ...event, format: 'offline' } : event),
  idmanual: rows.map(event => event.id === 'nrf-2027' ? { ...event, start_time: '2027-01-09T00:00:00Z' } : event),
  boundClaims: [...tweaks, { ...tech, id: 'another-row' }],
  tweaks,
  shuffled: [...rows.filter((_, i) => i % 2), ...rows.filter((_, i) => !(i % 2))],
  wrongCity: rows.map(event => event === tokyo ? { ...tokyo, location: osaka.location } : event),
  wrongHost: rows.map(event => event === tokyo ? { ...tokyo, links: osaka.links } : event),
  wrongDay: rows.map(event => event === tokyo ? { ...tokyo,
    start_time: '2026-01-26T01:00:00Z', end_time: '2026-01-26T09:00:00Z', timezone: 'Asia/Tokyo' } : event),
  clash: [osaka, seoul, ...rows],
  reversedClash: [osaka, seoul, ...rows].reverse(),
  changed,
};
let scenario;
const requests = [];
const server = http.createServer((req, res) => {
  const params = new URL(req.url, 'http://127.0.0.1').searchParams;
  assert.ok(req.url.startsWith('/rest/v1/events?') && !params.has('status'));
  assert.equal(params.get('order'), 'start_time.asc,id.asc');
  assert.equal(req.headers.prefer, 'count=exact');
  const [from, to] = req.headers.range.split('-').map(Number);
  const data = scenario === 'empty' ? []
    : scenario === 'reordered' ? rows.toReversed() : variants[scenario] ?? rows;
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

async function build(label, expectedError, extraEnv = {}) {
  scenario = label;
  requests.length = 0;
  const isolated = extraEnv.VITE_GTE_ISOLATED_PREVIEW === '1';
  const child = spawn('npm', ['run', 'build:seo'], {
    cwd: sandbox, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: sandbox, npm_config_offline: 'true', npm_config_update_notifier: 'false',
      TSX_DISABLE_CACHE: '1', VITE_SUPABASE_URL: 'http://127.0.0.1:' + server.address().port, VITE_SUPABASE_ANON_KEY: 'fixture',
      NODE_OPTIONS: '--import=' + pathToFileURL(file('restrict.mjs')).href, NO_WRITES: expectedError ? '1' : '0', ...extraEnv },
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  const [code] = await once(child, 'close');
  assert.equal(code, expectedError ? 1 : 0, output);
  if (expectedError) {
    assert.match(output, expectedError);
    assert.doesNotMatch(output, /Unexpected write/);
  } else {
    assert.equal(requests.length, isolated ? 0 : Math.ceil((variants[label] ?? rows).length / 500));
    console.log(output.trim());
  }
  console.log('PASS HTTP', label, isolated ? '(isolated)' : '', '| exit', code, '|', requests.join(', '), expectedError ? '| 0 generator writes' : '');
}

function checkLeads(pages, expected) {
  const leads = homepageLeads(pages, now);
  const rows = renderToStaticMarkup(createElement(EventRows, { items: leads, compact: true }));
  const cards = read('index.html').split('Featured 2027 conferences</h2>')[1].split('</ul>')[0];
  for (const html of [cards, rows]) {
    assert.deepEqual([...html.matchAll(/href="\/events\/([^"]+)"/g)].map(match => match[1]), expected);
    for (const lead of leads) assert.ok(html.includes(lead.city));
  }
  console.log('PASS home shell and React leads', expected.join(', '));
}

function checkDetail(slug, id, city, url, start, end, faq) {
  const page = JSON.parse(read(catalog)).find(p => p.slug === slug);
  assert.deepEqual([page.eventId, page.city, page.officialUrl, page.startDate, page.endDate], [id, city, url, start, end]);
  const html = read('public/events/' + slug + '/index.html');
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.deepEqual([schema.location.address.addressLocality, schema.organizer.url, schema.startDate, schema.endDate],
    [city, url, start, end]);
  assert.ok(html.includes('href="' + url + '"'));
  assert.match(page.faq[0].a, faq);
  assert.match(html.split('Common questions')[1], faq);
  return page;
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
  checkLeads(pages, ['ces-2027', 'nrf-2027', 'mwc-barcelona-2027']);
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
  await build('filtered', /upstream history incomplete/);
  const coverage = { keep38: 38, mix39: 38, mixYear: 38, fake39: 0, collapsed: 19, conflict57: 19, noEnded: 76 };
  for (const [label, count] of Object.entries(coverage)) {
    await build(label, new RegExp('upstream history incomplete [(]' + count + '/76 verified[)]'));
  }
  for (const label of ['twoshift', 'clashshift', 'manualClaims']) await build(label, /duplicate edition|ambiguous edition/);
  const original = read(catalog);
  function resetCatalog() {
    fs.writeFileSync(file(catalog), original);
    fs.rmSync(file('public/events'), { recursive: true });
    fs.cpSync('public/events', file('public/events'), { recursive: true });
  }
  for (const patch of [
    { startDate: '2027-01-25', endDate: '2027-01-25' },
    { startDate: '2027-01-25', endDate: '2027-01-25', status: 'ended' },
    { endDate: '2026-12-29' }, { endDate: '2026-02-30' }, { city: 'TBA' }, { officialUrl: '' }, { faq: [] },
  ]) {
    fs.writeFileSync(file(catalog), JSON.stringify(baseline.map(p => p.slug === tokyo.id ? { ...p, ...patch } : p)));
    await build('missing', /1 missing existing slugs.*ai-summit-tokyo/);
  }
  fs.writeFileSync(file(catalog), JSON.stringify([...baseline, baseline[0]]));
  await build('duplicate slug', /duplicate slug/);
  const second = { ...bySlug.get(tech.id), slug: 'other-techgala', startDate: '2026-01-27' };
  fs.writeFileSync(file(catalog), JSON.stringify([...baseline, second]));
  await build('twoClaims', /ambiguous edition/);
  for (const label of ['missing', 'replacement', 'wrongCity', 'wrongHost', 'wrongDay', 'keep39', 'legacy', 'shift57', 'next']) {
    resetCatalog();
    await build(label);
    const pages = JSON.parse(read(catalog));
    const lookup = new Map(pages.map(p => [p.slug, p]));
    assert.equal(lookup.size, pages.length);
    assert.deepEqual(pages.filter(p => p.eventId).map(p => p.eventId).sort(), variants[label].map(e => e.id).sort());
    for (const slug of bySlug.keys()) assert.ok(lookup.has(slug), slug);
    if (label === 'next') {
      assert.equal(lookup.get(tokyo.id).eventId, tokyo.id);
      assert.equal(lookup.get(tokyo.id + '-2').eventId, next.id);
      continue;
    }
    if (label === 'shift57') {
      const tomorrow = day => new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
      for (const slug of batch) {
        const old = bySlug.get(slug);
        const page = lookup.get(slug);
        assert.deepEqual([page.eventId, page.startDate, page.endDate], [slug, tomorrow(old.startDate), tomorrow(old.endDate)]);
        assert.ok(!lookup.has(slug + '-2'));
      }
      continue;
    }
    if (label === 'legacy') {
      for (const [slug, [, start, end, from, to]] of shifted) {
        const p = lookup.get(slug);
        assert.deepEqual([p.eventId, p.startTime, p.endTime, p.startDate, p.endDate], [slug, start, end, from, to]);
        assert.ok(!lookup.has(slug + '-2'));
      }
      continue;
    }
    const past = new Set(groupEventGuides(pages, now).past.map(p => p.slug));
    const home = read('index.html');
    const sitemap = read('public/sitemap.xml');
    const archive = read('public/llms.txt').split('## Past')[1];
    const archived = label === 'keep39' ? generic.slice(39).map(page => page.slug) : [tokyo.id];
    for (const slug of archived) {
      assert.deepEqual(lookup.get(slug), { ...bySlug.get(slug), status: 'ended' });
      assert.ok(past.has(slug));
      assert.ok(!home.includes('/events/' + slug + '"'));
      assert.ok(sitemap.includes('/events/' + slug + '</loc>'));
      assert.ok(archive.includes('/events/' + slug + '): Ended,'));
    }
    if (label === 'keep39') {
      for (const { slug } of generic.slice(0, 39)) assert.equal(lookup.get(slug).eventId, slug);
    } else if (label !== 'missing') assert.ok(lookup.get(tokyo.id + '-2')?.eventId);
  }
  console.log('PASS 57 UTC prefix migrations, 39/76 verified + 37 archived, distinct namesakes and missing pages');
  resetCatalog();
  for (const label of ['tokyoTwice', 'reversedTwice']) await build(label, /duplicate edition/);
  for (const label of ['tokyoAmbiguousVenue', 'tokyoAmbiguousOrganizer', 'tokyoAmbiguousReg']) await build(label, /ambiguous edition/);
  await build('oneTokyo');
  const clean = read(catalog);
  const cleanPages = JSON.parse(clean);
  const originalTokyo = cleanPages.find(p => p.slug === tokyo.id);
  assert.equal(originalTokyo.format, 'hybrid');
  for (const label of ['tokyoTwice', 'reversedTwice']) await build(label, /duplicate edition/);
  await build('stealTokyo', /ambiguous edition/);
  await build('oneTokyo');
  assert.equal(read(catalog), clean);
  const duplicate = { ...originalTokyo, slug: tokyo.id + '-2', format: 'offline', eventId: 'other-tokyo' };
  fs.writeFileSync(file(catalog), JSON.stringify([...cleanPages, duplicate]));
  await build('oneTokyo', /duplicate physical edition.*\/events\/ai-summit-tokyo .*\/events\/ai-summit-tokyo-2/);
  await build('oneTokyo', /duplicate physical edition.*\/events\/ai-summit-tokyo .*\/events\/ai-summit-tokyo-2/, { VITE_GTE_ISOLATED_PREVIEW: '1' });
  resetCatalog();
  await build('tokyoOffline');
  const corrected = read(catalog);
  const pages = JSON.parse(corrected);
  assert.equal(pages.length, cleanPages.length);
  assert.deepEqual(pages.find(p => p.slug === tokyo.id), { ...originalTokyo, format: 'offline' });
  assert.ok(!fs.existsSync(file('public/events/' + duplicate.slug)));
  for (const doc of ['public/events/index.html', 'public/sitemap.xml', 'public/llms.txt']) {
    assert.ok(read(doc).includes('/events/' + tokyo.id));
    assert.ok(!read(doc).includes('/events/' + duplicate.slug));
  }
  await build('tokyoOffline');
  assert.equal(read(catalog), corrected);
  resetCatalog();
  await build('tokyoOnline');
  const split = JSON.parse(read(catalog));
  assert.deepEqual(split.find(p => p.slug === tokyo.id), originalTokyo);
  assert.equal(split.find(p => p.slug === duplicate.slug).format, 'online');
  console.log('PASS mixed attendance conflicts, recovery, saved duplicates, stable correction and separate online event');
  function checkLondonPair(ukId, caFormat) {
    const uk = checkDetail(london.id, ukId, 'London', 'https://python-bootcamp.io', '2026-01-29', '2026-01-29', /January 29, 2026/);
    const ca = checkDetail(london.id + '-2', canadaHybrid.id, 'London', 'https://python-bootcamp.io/ca', '2026-01-29', '2026-01-29', /January 29, 2026/);
    assert.deepEqual([uk.country, uk.format, ca.country, ca.format, ca.timezone], ['UK', 'offline', 'Canada', caFormat, 'America/Toronto']);
    for (const [slug, country] of [[uk.slug, 'UK'], [ca.slug, 'Canada']]) {
      const html = read('public/events/' + slug + '/index.html');
      const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
      assert.equal(schema.location.address.addressCountry, country);
      assert.ok(html.includes('<link rel="canonical" href="https://www.globaltechevents.xyz/events/' + slug + '"'));
      for (const doc of ['public/sitemap.xml', 'public/llms.txt']) assert.ok(read(doc).includes('/events/' + slug));
    }
  }
  for (const [label, ukId, caFormat] of [
    ['onlyCanada', undefined, 'hybrid'],
    ['countryOnly', undefined, 'offline'],
    ['mixedLondon', london.id, 'hybrid'],
    ['reversedMixedLondon', london.id, 'hybrid'],
    ['twoLondons', london.id, 'offline'],
    ['reversedTwoLondons', london.id, 'offline'],
  ]) {
    resetCatalog();
    await build(label);
    checkLondonPair(ukId, caFormat);
  }
  resetCatalog();
  await build('mixedLondon');
  const dualLondon = read(catalog);
  await build('reversedMixedLondon');
  assert.equal(read(catalog), dualLondon);
  await build('mixedLondon', undefined, { VITE_GTE_ISOLATED_PREVIEW: '1' });
  resetCatalog();
  for (const label of ['londonMissing', 'reversedLondonMissing', 'londonTba', 'reversedLondonTba', 'londonUnknown']) {
    await build(label, /duplicate edition/);
  }
  for (const label of ['onlyLondonMissing', 'onlyLondonTba', 'onlyLondonUnknown']) {
    await build(label, /duplicate physical edition/);
  }
  const londonPages = JSON.parse(dualLondon);
  const badSaved = londonPages.map(p => p.slug === london.id + '-2' ? { ...p, country: 'TBA' } : p);
  fs.writeFileSync(file(catalog), JSON.stringify(badSaved));
  await build('mixedLondon', /duplicate physical edition/);
  await build('mixedLondon', /duplicate physical edition/, { VITE_GTE_ISOLATED_PREVIEW: '1' });
  console.log('PASS cross-country London editions, reuse/isolated builds, and conservative missing/TBA/unknown country guards');
  resetCatalog();
  await build('two', /duplicate edition/);
  await build('resolvetwo');
  const first = verify();
  assert.equal(first.get(tech.id), tech.id);
  assert.deepEqual(fs.readdirSync(file('public/events')).filter(slug => slug.startsWith(tech.id)), [tech.id]);
  for (const doc of ['public/events/index.html', 'public/sitemap.xml']) assert.ok(!read(doc).includes(tech.id + '-'));
  const savedCatalog = read(catalog);
  for (const label of ['idyear', 'wrongCity', 'wrongHost', 'wrongDay', 'idformat', 'idmanual', 'idcountry', 'idcountryMissing', 'idcountryTba']) {
    await build(label, /bound ID conflicts/);
  }
  await build('boundClaims', /ambiguous edition/);
  assert.equal(read(catalog), savedCatalog);
  for (const label of ['reordered', 'shuffled', 'complete']) {
    await build(label);
    assert.equal(read(catalog), savedCatalog);
  }
  await build('tweaks');
  assert.equal(rows.length, 1005);
  const updated = JSON.parse(read(catalog));
  assert.deepEqual(new Map(updated.map(p => [p.slug, p.eventId])), first);
  for (const slug of renamed) assert.equal(updated.find(p => p.slug === slug).eventName, bySlug.get(slug).eventName + ' updated');
  console.log('PASS single URL after recovery, stable reversed/shuffled/repeated sync, 1005 rows with 3 bound title updates');
  // With no prior binding, a different date gets its own page alongside the manual FAQ.
  resetCatalog();
  await build('changed');
  checkLeads(JSON.parse(read(catalog)), ['mwc-barcelona-2027', 'nvidia-gtc-2027', 'token2049-dubai-2027']);
  const nrf = bySlug.get('nrf-2027');
  assert.deepEqual(checkDetail(nrf.slug, undefined, nrf.city, nrf.officialUrl, '2027-01-10', '2027-01-12',
    /10-12 January/), nrf);
  checkDetail('nrf-2027-2', nrf.slug, nrf.city, nrf.officialUrl, '2027-01-09', '2027-01-12', /January 9, 2027/);

  // Restore only the temporary input catalog and generated directory for first sync.
  let saved;
  for (const [label, clean] of [['clash', true], ['reversedClash', true], ['clash', false]]) {
    if (clean) resetCatalog();
    await build(label);
    checkDetail(tokyo.id, tokyo.id, 'Tokyo', tokyo.links.officialSite, '2026-01-25', '2026-01-25', /January 25/);
    checkDetail(tokyo.id + '-2', osaka.id, 'Osaka', osaka.links.source, '2026-01-25', '2026-01-25', /January 25/);
    const stripe = bySlug.get('stripe-sessions-2027');
    assert.deepEqual(checkDetail(stripe.slug, undefined, stripe.city, stripe.officialUrl, '2027-05-04', '2027-05-06',
      /4-6 May/), stripe);
    checkDetail(stripe.slug + '-2', seoul.id, 'Seoul', seoul.links.officialSite, '2027-02-09', '2027-02-10', /February 9/);
    saved ??= read(catalog);
    assert.equal(read(catalog), saved);
  }
  console.log('PASS Tokyo/Osaka and Stripe/Seoul distinct on first, reversed and repeated sync, manual copy and schema intact');
} finally {
  if (server.listening) await new Promise(resolve => server.close(resolve));
  fs.rmSync(sandbox, { recursive: true, force: true });
  console.log('Mock server stopped and sandbox removed');
}
