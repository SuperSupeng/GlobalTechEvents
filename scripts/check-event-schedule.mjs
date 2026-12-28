import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import 'tsx/esm';
import { classifyEvent, featuredGuides, groupEventGuides, guideStatus, selectActiveEvents, venueDay } from '../src/utils/eventSchedule.ts';
const { EventRows } = await import('../src/components/EventRows.tsx');
const { readEventPage } = await import('../src/api/events.ts');
const { renderEventsHub, renderHomeShell, renderLlmsTxt } = await import('./generate-hub-static.mjs');

const pages = JSON.parse(fs.readFileSync('src/data/generatedSEOEventPages.json', 'utf8'));
const nrf = pages.find(page => page.slug === 'nrf-2027');
const now = Date.parse('2027-01-13T02:00:00Z');
const groups = groupEventGuides(pages, now);
const home = renderHomeShell([], pages, now);
const list = renderToStaticMarkup(createElement(EventRows, { items: groups.upcoming }));
const hub = renderEventsHub(groups, [], now);
const llms = renderLlmsTxt(groups, []);
assert.equal(guideStatus(nrf, now), 'live');
assert.equal(venueDay('2027-01-13T02:00:00Z', 'America/New_York'), '2027-01-12');
assert.equal(featuredGuides(pages, now)[0].status, 'Live');
assert.match(home, /nrf-2027">[^<]+<\/a> — Live/);
for (const html of [list, hub]) assert.match(html, /data-status="live" href="\/events\/nrf-2027"/);
assert.match(llms, /\/events\/nrf-2027\): Live,/);
console.log('PASS 1 | 2027-01-13T02:00:00Z = Jan 12 21:00 EST | NRF live in home, React rows, static directory, llms.txt');

const dubai = pages.find(page => page.slug === 'token2049-dubai-2027');
for (const [item, midnight] of [[nrf, '2027-01-13T05:00:00Z'], [dubai, '2027-04-22T20:00:00Z']]) {
  const end = Date.parse(midnight);
  assert.equal(guideStatus(item, end - 1), 'live');
  assert.equal(guideStatus(item, end), 'ended');
  assert.equal(featuredGuides([item], end).length, 0);
}
console.log('PASS 2 | New York 05:00Z and Dubai 20:00Z local midnight | live at -1ms, ended at +0ms');

const later = Date.parse('2028-01-01T00:00:00Z');
const expired = groupEventGuides(pages, later);
assert.equal(expired.upcoming.length, 0);
assert.equal(expired.past.length, pages.length);
assert.equal(featuredGuides(pages, later).length, 0);
assert.doesNotMatch(renderHomeShell([], pages, later), /href="\/events\//);
assert.match(renderEventsHub(expired, [], later), /No upcoming dates listed/);
console.log(`PASS 3 | all expired | 0 upcoming, ${pages.length} archived, 0 Featured, no dead home detail links`);

const timed = { status: 'upcoming', tags: ['Featured'], timezone: 'America/New_York',
  startTime: '2027-02-01T10:00:00-05:00', endTime: '2027-02-01T16:00:00-05:00' };
for (const status of ['postponed', 'TBD']) {
  assert.equal(classifyEvent({ ...timed, status }, now), 'tbd');
  assert.equal(guideStatus({ ...nrf, status }, now), 'tbd');
  assert.equal(featuredGuides([{ ...nrf, status }], now).length, 0);
  assert.equal(selectActiveEvents([{ ...timed, status }], now, true).length, 0);
}
console.log('PASS 4 | postponed and TBD → tbd, 0 Featured');

for (const record of [{ ...timed, timezone: null }, { ...timed, endTime: undefined }]) {
  assert.equal(classifyEvent(record, now), 'unverified');
  assert.equal(selectActiveEvents([record], now, true).length, 0);
}
assert.equal(guideStatus({ ...nrf, timezone: null }, now), 'unverified');
console.log('PASS 5 | missing timezone or end_time → unverified, 0 Featured');

const valid = { id: '101', status: 'upcoming', tags: ['Featured'], start_time: timed.startTime, end_time: timed.endTime, timezone: timed.timezone };
for (const invalid of [{ end_time: '2026-12-31T22:00:00Z' }, { timezone: '' }]) {
  const rows = Array.from({ length: 100 }, (_, i) => ({ ...valid, id: String(i + 1), ...invalid })).concat(valid);
  const ranges = [];
  const client = {
    from() {
      let cutoff;
      return {
        select() { return this; }, in() { return this; }, order() { return this; },
        gte(field, value) { assert.equal(field, 'end_time'); cutoff = Date.parse(value); return this; },
        range(from, to) {
          assert.equal(cutoff, now, 'end_time filter must precede range');
          ranges.push([from, to]);
          return { data: rows.filter(row => Date.parse(row.end_time) >= cutoff).slice(from, to + 1) };
        },
      };
    },
  };
  const result = await readEventPage(client, {}, now);
  assert.deepEqual(result.map(item => item.id), ['101']);
  assert.deepEqual(ranges, invalid.end_time ? [[0, 99]] : [[0, 99], [100, 199]]);
}
console.log('PASS 6 | end_time >= now before range | 100 ended → row 101 on first page, 100 invalid zones → row 101 on second page');

const changed = { ...nrf, endDate: '2027-01-15' };
const mwc = pages.find(page => page.slug === 'mwc-barcelona-2027');
assert.equal(featuredGuides([changed, { ...nrf, endDate: '' }, { ...mwc, status: 'postponed' }], now).length, 0);
assert.doesNotMatch(renderHomeShell([], [changed, { ...mwc, status: 'postponed' }], now), /href="\/events\//);
assert.doesNotMatch(renderHomeShell([], pages, Date.parse('2027-03-06T00:00:00Z')), /mwc-barcelona-2027/);
console.log('PASS 7 | changed, missing, postponed or expired editorial picks fail closed, no stale lead links');
