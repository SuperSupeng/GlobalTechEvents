import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import 'tsx/esm';
import { classifyEvent, featuredGuides, groupEventGuides, guideStatus, selectActiveEvents, venueDay, venueSchedule } from '../src/utils/eventSchedule.ts';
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
          assert.equal(cutoff, now - 14 * 3_600_000, 'buffered end_time filter must precede range');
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
console.log('PASS 6 | end_time >= now - 14h before range | 100 ended → row 101 on first page, 100 invalid zones → row 101 on second page');

const changed = { ...nrf, endDate: '2027-01-15' };
const mwc = pages.find(page => page.slug === 'mwc-barcelona-2027');
assert.equal(featuredGuides([changed, { ...nrf, endDate: '' }, { ...mwc, status: 'postponed' }], now).length, 0);
assert.doesNotMatch(renderHomeShell([], [changed, { ...mwc, status: 'postponed' }], now), /href="\/events\//);
assert.doesNotMatch(renderHomeShell([], pages, Date.parse('2027-03-06T00:00:00Z')), /mwc-barcelona-2027/);
console.log('PASS 7 | changed, missing, postponed or expired editorial picks fail closed, no stale lead links');

const inverted = { ...timed, startTime: '2027-03-01T18:00:00Z', endTime: '2027-03-01T09:00:00Z' };
for (const at of [now, Date.parse('2027-03-01T12:00:00Z'), Date.parse('2027-03-02T00:00:00Z')]) {
  assert.equal(classifyEvent(inverted, at), 'unverified');
  assert.equal(selectActiveEvents([inverted], at, true).length, 0);
}
assert.equal(venueSchedule(inverted.startTime, inverted.endTime, 'UTC'), null);
console.log('PASS 8 | same-day inversion 18:00Z → 09:00Z always unverified, no Featured or generated guide');

for (const [slug, timezone, endDate] of [
  ['mwc-barcelona-2027', 'Europe/Madrid', '2027-03-05'],
  ['stripe-sessions-2027', 'America/Los_Angeles', '2027-05-07'],
]) {
  for (const change of [{ timezone, endDate }, { timezone: 'UTC' }, { status: 'postponed' }, { status: 'ended' }]) {
    const edited = pages.map(p => p.slug === slug ? { ...p, ...change } : p);
    assert.ok(!featuredGuides(edited, now).some(p => p.slug === slug));
    assert.ok(!renderHomeShell([], edited, now).includes('/events/' + slug));
    if (change.endDate) assert.ok(groupEventGuides(edited, now).upcoming.some(p => p.slug === slug));
  }
}
console.log('PASS 9 | changed dates with valid zone, conflicting zone, postponed or expired MWC / Stripe removed from Featured and fixed HomeLead');

const ny = venueSchedule('2027-01-11T02:00:00Z', '2027-01-13T02:00:00Z', 'America/New_York');
assert.deepEqual(ny, { startDate: '2027-01-10', endDate: '2027-01-12', faqDates: 'January 10, 2027 - January 12, 2027', isWholeDayPlaceholder: false });
const dubaiDates = venueSchedule('2027-04-20T22:00:00Z', '2027-04-21T21:00:00Z', 'Asia/Dubai');
assert.equal(dubaiDates.faqDates, 'April 21, 2027 - April 22, 2027');
console.log('PASS 10 | venue FAQ New York Jan 10–12 and Dubai Apr 21–22 match local dates across UTC boundaries');

const active = { ...timed, status: 'live', startTime: '2027-01-12T20:00:00-05:00', endTime: '2027-01-12T21:00:00-05:00' };
const rejects = [
  inverted, { ...active, endTime: '2027-01-12T20:59:59-05:00' },
  ...[{ status: 'unverified' }, { status: 'tbd' }, { status: 'ended' }, { status: null },
    { timezone: '' }, { timezone: 'Nowhere/Unknown' }, { startTime: '2027-02-01' }, { endTime: null },
    { tags: [] }, { tags: 'NotFeatured' }, { isAllDay: true }].map(fields => ({ ...timed, ...fields })),
];
assert.deepEqual(selectActiveEvents([...rejects, timed, active], now, true), [active, timed]);
assert.deepEqual(selectActiveEvents([active], now + 1, true), []);
console.log('PASS 11 | normal Featured accepts only valid live/upcoming instants, zone and exact Featured tag; inclusive end, excluded at +1ms');

const nrfRow = { ...valid, start_time: '2027-01-10T00:00:00+00:00', end_time: '2027-01-12T23:59:59+00:00' };
const query = {
  contains() { return this; },
  from() { return this; }, select() { return this; }, in() { return this; }, order() { return this; },
  gte(field, value) { assert.equal(field, 'end_time'); this.cutoff = Date.parse(value); return this; },
  range() { return { data: Date.parse(nrfRow.end_time) >= this.cutoff ? [nrfRow] : [] }; },
};
const [lastEvening] = await readEventPage(query, {}, now);
assert.equal(lastEvening.status, 'live');
assert.ok(lastEvening.isWholeDayPlaceholder && lastEvening.isAllDay);
assert.deepEqual(await readEventPage(query, { tag: 'Featured' }, now), []);
assert.deepEqual(await readEventPage(query, {}, Date.parse('2027-01-13T05:00:00Z')), []);
console.log('PASS 12 | NRF UTC sentinel survives buffered query at Jan 13 02:00Z, live through EST evening, gone at 05:00Z, no normal Featured');

for (const [slug, startDate, endDate, timezone, first, after] of [
  ['ces-2027', '2027-01-06', '2027-01-09', 'America/Los_Angeles', '2027-01-06T08:00Z', '2027-01-10T08:00Z'],
  ['nrf-2027', '2027-01-10', '2027-01-12', 'America/New_York', '2027-01-10T05:00Z', '2027-01-13T05:00Z'],
  ['mwc-barcelona-2027', '2027-03-01', '2027-03-04', 'Europe/Madrid', '2027-02-28T23:00Z', '2027-03-04T23:00Z'],
  ['nvidia-gtc-2027', '2027-03-15', '2027-03-18', 'America/Los_Angeles', '2027-03-15T07:00Z', '2027-03-19T07:00Z'],
  ['token2049-dubai-2027', '2027-04-21', '2027-04-22', 'Asia/Dubai', '2027-04-20T20:00Z', '2027-04-22T20:00Z'],
  ['waic-up-2027', '2026-12-10', '2026-12-11', 'Asia/Hong_Kong', '2026-12-09T16:00Z', '2026-12-11T16:00Z'],
  ['spring-forward', '2027-03-14', '2027-03-14', 'America/Los_Angeles', '2027-03-14T08:00Z', '2027-03-15T07:00Z'],
  ['fall-back', '2027-11-07', '2027-11-07', 'America/New_York', '2027-11-07T04:00Z', '2027-11-08T05:00Z'],
]) {
  for (const [start, end] of [['T00:00:00+00:00', 'T23:59:59+00:00'], ['T00:00:00.000Z', 'T23:59:59.999Z']]) {
    const entry = { ...timed, slug, timezone, startDate, endDate, startTime: startDate + start, endTime: endDate + end };
    const dates = venueSchedule(entry.startTime, entry.endTime, timezone);
    assert.deepEqual([dates.startDate, dates.endDate, dates.isWholeDayPlaceholder], [startDate, endDate, true]);
    for (const [instant, phase] of [[Date.parse(first) - 1, 'upcoming'], [Date.parse(first), 'live'],
      [Date.parse(after) - 1, 'live'], [Date.parse(after), 'ended']]) {
      assert.equal(classifyEvent(entry, instant), phase);
      assert.equal(guideStatus(entry, instant), phase);
      assert.deepEqual(selectActiveEvents([entry], instant, true), []);
      assert.equal(selectActiveEvents([entry], instant).length, phase === 'ended' ? 0 : 1);
    }
  }
  console.log('PASS 13 |', slug, startDate, endDate, timezone, 'live [' + first + ', ' + after + ') ±1ms checks');
}

for (const [startTime, endTime] of [
  ['2026-11-11T09:00:00+00:00', '2026-11-14T18:00:00+00:00'],
  ['2027-01-11T02:00:00Z', '2027-01-13T02:00:00Z'],
  ['2027-01-10T00:00:00Z', '2027-01-12T23:59:58Z'],
  ['2027-01-10T00:00:01Z', '2027-01-12T23:59:59Z'],
  ['2027-01-10T00:00:00+01:00', '2027-01-12T23:59:59+01:00'],
]) {
  const entry = { ...timed, startTime, endTime };
  assert.equal(venueSchedule(startTime, endTime, timed.timezone).isWholeDayPlaceholder, false);
  for (const phase of [classifyEvent, guideStatus]) {
    assert.equal(phase(entry, Date.parse(startTime) - 1), 'upcoming');
    assert.equal(phase(entry, Date.parse(startTime)), 'live');
    assert.equal(phase(entry, Date.parse(endTime)), 'live');
    assert.equal(phase(entry, Date.parse(endTime) + 1), 'ended');
  }
}
assert.equal(venueSchedule('2027-03-02T00:00:00Z', '2027-03-01T23:59:59Z', 'Europe/Madrid'), null);
assert.equal(venueSchedule('2027-03-01T00:00:00Z', '2027-03-02T23:59:59Z', '+01:00'), null);
console.log('PASS 14 | exact instants for timed and near-sentinel ranges; inverted days and non-IANA offsets rejected');
