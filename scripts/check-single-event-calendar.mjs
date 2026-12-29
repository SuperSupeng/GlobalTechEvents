import assert from 'node:assert/strict';
import { SEO_EVENT_PAGES } from '../src/data/seoEventPages.ts';
import { buildSeoEventJsonLd } from '../src/data/seoEventSchema.ts';
import { generateICS, getGoogleCalendarUrl } from '../src/utils/calendar.ts';
import { venueSchedule } from '../src/utils/eventSchedule.ts';
import { renderEventGuideDocument } from './event-guide-html.ts';

const nrf = SEO_EVENT_PAGES.find(p => p.slug === 'nrf-2027');
const stripe = SEO_EVENT_PAGES.find(p => p.slug === 'stripe-sessions-2027');
const timezone = 'America/New_York';
const synced = (startTime, endTime) => ({
  ...nrf, startTime, endTime, timezone, ...venueSchedule(startTime, endTime, timezone),
});
const cases = [
  [nrf, '20270110/20270113'],
  [synced('2027-01-10T00:00:00+00:00', '2027-01-12T23:59:59+00:00'), '20270110/20270113'],
  [stripe, '20270504/20270507'],
  [synced('2027-12-31T00:00:00.000Z', '2027-12-31T23:59:59.000Z'), '20271231/20280101'],
  [synced('2027-01-08T04:30:00Z', '2027-01-08T05:30:00Z'), '20270108T043000Z/20270108T053000Z'],
  [synced('2027-03-14T01:30:00-05:00', '2027-03-14T03:30:00-04:00'), '20270314T063000Z/20270314T073000Z'],
  [synced('2027-11-07T01:30:00-04:00', '2027-11-07T01:30:00-05:00'), '20271107T053000Z/20271107T063000Z'],
];

for (const zone of ['Asia/Shanghai', 'America/Los_Angeles', 'America/New_York']) {
  process.env.TZ = zone;
  for (const [page, expected] of cases) {
    const event = {
      id: page.slug, title: page.eventName, summary: page.whyItMatters,
      startTime: page.startTime ?? page.startDate, endTime: page.endTime ?? page.endDate, timezone,
      organizer: { name: page.shortName }, links: { officialSite: page.officialUrl }, location: page,
    };
    const allDay = !expected.includes('T');
    const [start, end] = expected.split('/');
    const type = allDay ? ';VALUE=DATE' : '';
    const dates = 'DTSTART' + type + ':' + start + '\r\nDTEND' + type + ':' + end;
    const html = renderEventGuideDocument(page, 'https://example.invalid/');
    const google = html.match(/href="(https:\/\/calendar\.google\.com\/[^"]+)"/)[1].replaceAll('&amp;', '&');
    for (const url of [google, getGoogleCalendarUrl(event), getGoogleCalendarUrl(page)]) {
      assert.equal(new URL(url).searchParams.get('dates'), expected);
    }
    const embedded = JSON.parse(html.match(/const icsContent = (.*);/)[1]);
    for (const ics of [embedded, generateICS(event), generateICS(page)]) assert.ok(ics.includes(dates), dates);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.deepEqual(ld, buildSeoEventJsonLd(page));
    assert.deepEqual([ld.startDate, ld.endDate], allDay
      ? [page.startDate, page.endDate] : [page.startTime, page.endTime]);
    if (!allDay) assert.equal(Date.parse(ld.endDate) - Date.parse(ld.startDate), 3_600_000);
    console.log('PASS static, guide, runtime | Google, ICS, schema |', zone, expected);
  }
}
