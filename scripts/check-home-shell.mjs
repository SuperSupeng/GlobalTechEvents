import assert from 'node:assert/strict';
import fs from 'node:fs';
import 'tsx/esm';
import { getHomeSEO } from '../src/utils/seo.ts';
import { classifyEvent, featuredGuides, groupEventGuides, homepageLeads, selectActiveEvents } from '../src/utils/eventSchedule.ts';

const guides = [
  { slug: 'best-ai-conferences-2026', title: 'Best AI conferences 2026' },
];
const { renderHomeShell } = await import('./generate-hub-static.mjs');

function assertCrawlableShell(html, label) {
  assert.match(
    html,
    /<h1[^>]*>The 2027 global tech events calendar — subscribe once<\/h1>/,
    `${label} must keep the home H1 in the HTML`,
  );
  for (const href of ['/api/calendar', '/events', '/guides', '/resources', '/for-agents']) {
    assert.ok(html.includes(`href="${href}"`), `${label} must keep href="${href}" in the HTML`);
  }
  assert.doesNotMatch(html, /href="\/events\/[^"]*-2026"/);
  assert.match(html, /Subscribe to the 2027 calendar[\s\S]*Free · Auto-updates[\s\S]*Browse all upcoming 2027 events[\s\S]*Copy an agent prompt/);
}

function assertHiddenBeforeParseWhenScripting(html, label) {
  const mainAt = html.indexOf('<main id="gte-home-shell"');
  assert.ok(mainAt !== -1, `${label} is missing #gte-home-shell`);
  const beforeMain = html.slice(0, mainAt);
  assert.match(
    beforeMain,
    /<style>#gte-home-shell\{display:none\}<\/style>/,
    `${label} must hide #gte-home-shell before the element is parsed`,
  );
  assert.match(
    beforeMain,
    /<noscript><style>#gte-home-shell\{display:block !important\}<\/style><\/noscript>/,
    `${label} must show #gte-home-shell when scripting is disabled`,
  );
}

function assertOtherRoutesStillStripShell(html, label) {
  assert.match(
    html,
    /if \(location\.pathname !== '\/' && location\.pathname !== ''\) \{\s*document\.getElementById\('gte-home-shell'\)\?\.remove\(\);\s*\}/,
    `${label} must still remove the home shell off /`,
  );
}

const generated = renderHomeShell(guides, undefined, Date.parse('2027-01-01T12:00:00Z'));
assert.match(generated, /href="\/events\/mwc-barcelona-2027".*href="\/events\/stripe-sessions-2027"/);
assertCrawlableShell(generated, 'renderHomeShell');
assertHiddenBeforeParseWhenScripting(generated, 'renderHomeShell');
assertOtherRoutesStillStripShell(generated, 'renderHomeShell');
assert.ok(
  generated.includes('href="/guides/best-ai-conferences-2026"'),
  'renderHomeShell must include live guide links',
);

const indexHtml = fs.readFileSync('index.html', 'utf8');
const home = getHomeSEO();
for (const link of renderHomeShell(guides).matchAll(/href="\/events\/[^"]+"/g)) {
  assert.ok(indexHtml.includes(link[0]), `Missing active detail link ${link[0]}`);
}
assert.ok(indexHtml.includes(`<title>${home.title}</title>`));
assert.ok(indexHtml.includes(`<meta name="description" content="${home.description}"`));
assertCrawlableShell(indexHtml, 'index.html');
assertHiddenBeforeParseWhenScripting(indexHtml, 'index.html');
assertOtherRoutesStillStripShell(indexHtml, 'index.html');

console.log('home shell: crawlable HTML, hidden before JS paint, stripped off /');

// Isolated fixtures. Never turn the guide calendar days into synthetic DB rows.
const now = Date.parse('2027-01-01T12:00:00Z');
const future = { id: 'future', status: 'upcoming', startTime: '2027-01-01T08:00:00-05:00', endTime: '2027-01-01T10:00:00-05:00', timezone: 'America/New_York', tags: ['Featured'] };
const live = { ...future, id: 'live', startTime: '2027-01-01T06:00:00-05:00' };
const stale = { ...live, endTime: '2027-01-01T06:59:59-05:00' };
const cases = [
  [live, 'live'], [future, 'upcoming'], [stale, 'ended'],
  [{ ...future, status: 'TBD' }, 'tbd'], [{ ...future, status: 'postponed' }, 'tbd'],
  [{ ...future, timezone: '' }, 'unverified'], [{ ...future, timezone: 'Unknown' }, 'unverified'],
  [{ ...future, status: undefined }, 'unverified'], [{ ...future, status: 'unverified' }, 'unverified'],
  [{ ...future, startTime: '2027-01-01' }, 'unverified'], [{ ...future, endTime: null }, 'unverified'],
];
for (const [event, status] of cases) assert.equal(classifyEvent(event, now), status);
assert.equal(classifyEvent(future, Date.parse(future.endTime)), 'live');
assert.equal(classifyEvent(future, Date.parse(future.endTime) + 1), 'ended');
const rows = cases.map(([event]) => event).reverse();
assert.deepEqual(selectActiveEvents(rows, now).map(row => row.id), ['live', 'future']);
assert.deepEqual(selectActiveEvents([...rows, { ...future, isAllDay: true }, { ...future, tags: [] }], now, true).map(row => row.id), ['live', 'future']);
console.log('synthetic schedule: live first, upcoming next, stale upcoming → ended, TBD/postponed → tbd, invalid/missing timezone, status or time → unverified, Featured → tagged live + future only');

const pages = JSON.parse(fs.readFileSync('src/data/generatedSEOEventPages.json', 'utf8'));
const slugs = items => items.map(item => item.slug);
const picks = ['nrf-2027', 'mwc-barcelona-2027', 'token2049-dubai-2027', 'stripe-sessions-2027'];
assert.deepEqual(slugs(featuredGuides(pages, now)), picks);
assert.deepEqual(slugs(featuredGuides(pages, Date.parse('2027-01-13T04:59:59Z'))), picks);
assert.deepEqual(slugs(featuredGuides(pages, Date.parse('2027-01-13T05:00:00Z'))), picks.slice(1));
assert.deepEqual(slugs(featuredGuides(pages.map(p => p.slug === 'nrf-2027' ? { ...p, endDate: '' } : p), now)), picks.slice(1));
const { upcoming, past } = groupEventGuides(pages, now);
assert.deepEqual(slugs(upcoming).filter(slug => picks.includes(slug)), picks);
assert.ok(past.every(item => item.endDate < '2027-01-01'));
assert.ok(upcoming.every((item, index) => !index || item.startDate >= upcoming[index - 1].startDate));
console.log('catalog: 4 approved date ranges in order, local end-date cutoff and UTC archive checked');

const local = picks.map(slug => pages.find(page => page.slug === slug));
const [nrf, mwc, dubai, stripe] = local;
const gtc = { ...mwc, slug: 'nvidia-gtc-2027', eventName: 'NVIDIA GTC 2027', status: 'upcoming',
  city: 'San Jose', timezone: 'America/Los_Angeles', startDate: '2027-03-15', endDate: '2027-03-18' };
const ces = { ...gtc, slug: 'ces-2027', eventName: 'CES 2027', city: 'Las Vegas',
  startDate: '2027-01-06', endDate: '2027-01-09' };
const rejected = [
  { ...nrf, city: '   ' }, { ...mwc, startDate: '2027-03-02' }, { ...gtc, city: 'In person' },
  { ...gtc, status: 'tbd' }, { ...gtc, status: 'unverified' }, { ...gtc, timezone: 'UTC' },
  { ...gtc, city: 'Las Vegas' }, { ...gtc, eventName: 'Another event' }, { ...gtc, status: 'ended' },
  { ...gtc, format: 'online' }, { ...gtc, slug: 'other' }, { ...gtc, endDate: '2027-03-19' },
  { ...gtc, startTime: '2027-03-13T00:00:00Z', endTime: '2027-03-18T23:59:59Z' },
];
for (const page of rejected) assert.deepEqual(homepageLeads([page], now), []);
function checkLeads(sample, expected, at = now) {
  assert.deepEqual(slugs(homepageLeads(sample, at)), slugs(expected));
  const cards = renderHomeShell([], sample, at).split('Featured 2027 conferences</h2>')[1]?.split('</ul>')[0] ?? '';
  assert.deepEqual([...cards.matchAll(/href="\/events\/([^"]+)"/g)].map(match => match[1]), slugs(expected));
}

const chronological = [ces, nrf, mwc, gtc, dubai, stripe];
const shuffled = [dubai, nrf, gtc, ces, stripe, mwc];
for (let mask = 0; mask < (1 << chronological.length); mask++) {
  const subset = chronological.filter((_, i) => mask & (1 << i));
  for (const sample of [subset, subset.toReversed(), shuffled.filter(page => subset.includes(page))]) {
    checkLeads(sample, subset.slice(0, 3));
  }
}
for (let count = 0; count <= 3; count++) {
  const eligible = [mwc, gtc, dubai].slice(0, count);
  checkLeads([{ ...nrf, city: 'TBA' }, ...eligible.toReversed(), { ...gtc, slug: 'other' }], eligible);
}
checkLeads(chronological, [ces, nrf, mwc], Date.parse('2027-01-10T07:59:59.999Z'));
checkLeads(chronological, [nrf, mwc, gtc], Date.parse('2027-01-10T08:00:00Z'));
checkLeads(chronological, [mwc, gtc, dubai], Date.parse('2027-01-13T05:00:00Z'));
const drifted = [{ ...ces, city: '' }, { ...nrf, startDate: '2027-01-09' }, mwc];
checkLeads([...drifted, gtc, dubai, stripe], [mwc, gtc, dubai]);
const oakland = { ...gtc, city: 'Oakland' };
checkLeads([...drifted, oakland, dubai, stripe], [mwc, dubai, stripe]);
checkLeads([...drifted, oakland, { ...dubai, startDate: '2027-04-20' }, stripe], [mwc, stripe]);
console.log('PASS verified homepage and static HTML | 64 subsets × 3 orders, CES/NRF expiry, city/date mismatch, no padding');
