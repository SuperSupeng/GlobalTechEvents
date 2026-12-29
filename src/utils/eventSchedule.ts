import type { TechEvent } from '../types';
import type { SEOEventPageData } from '../data/seoEventPages';

type Schedule = {
  status?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  timezone?: string | null;
};

function isDate(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
    && new Date(day).toISOString().slice(0, 10) === day;
}

// Supabase TIMESTAMPTZ must identify an instant, independent of the viewer's clock.
function instant(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value)
      || !isDate(value.slice(0, 10))) return NaN;
  return Date.parse(value);
}

// Only the exact UTC sentinel pair means "printed dates", not two instants.
// Require an IANA zone so midnight follows venue DST rules, not a fixed offset.
const venueCalendars = new Map<string, Intl.DateTimeFormat>();
function calendar(zone: string) {
  if (!zone || typeof zone !== 'string' || /^[+-]/.test(zone)) return null;
  let formatter = venueCalendars.get(zone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
      venueCalendars.set(zone, formatter);
    } catch {
      return null;
    }
  }
  return formatter;
}

function interval(start?: string | null, end?: string | null, zone?: string | null) {
  if (!start || !end || !zone || !calendar(zone)) return null;
  const from = instant(start);
  const to = instant(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) return null;
  const wholeDay = /T00:00:00(?:\.000)?(?:Z|\+00:00)$/.test(start)
    && /T23:59:59(?:\.999)?(?:Z|\+00:00)$/.test(end);
  return { from, to, wholeDay, zone, start, end };
}

export function isWholeDayPlaceholder(start: string, end: string, zone: string) {
  return interval(start, end, zone)?.wholeDay === true;
}

export function classifyEvent(event: Schedule, now: number): 'live' | 'upcoming' | 'ended' | 'tbd' | 'unverified' {
  const status = event.status?.trim().toLowerCase();
  if (status === 'tbd' || status === 'postponed') return 'tbd';
  const range = interval(event.startTime, event.endTime, event.timezone);
  if (!range) return 'unverified';
  if (status === 'ended') return 'ended';
  if (status !== 'upcoming' && status !== 'live') return 'unverified';
  if (range.wholeDay) {
    return calendarPhase(range.start.slice(0, 10), range.end.slice(0, 10), range.zone, now);
  }
  return now > range.to ? 'ended' : now < range.from ? 'upcoming' : 'live';
}

export function selectActiveEvents(events: TechEvent[], now: number, featuredOnly = false) {
  return events.flatMap((event) => {
    const status = classifyEvent(event, now);
    if (status !== 'live' && status !== 'upcoming') return [];
    const wholeDay = isWholeDayPlaceholder(event.startTime, event.endTime, event.timezone);
    if (featuredOnly && (wholeDay || event.isAllDay || !Array.isArray(event.tags) || !event.tags.includes('Featured'))) return [];
    return [{ ...event, status, ...(wholeDay && { isAllDay: true, isWholeDayPlaceholder: true }) } satisfies TechEvent];
  }).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}

// Date-only records keep their printed date in the viewer's calendar grid.
export function calendarDate(event: TechEvent, field: 'startTime' | 'endTime' = 'startTime') {
  const value = event[field];
  return new Date(event.isWholeDayPlaceholder ? value.slice(0, 10) + 'T00:00:00' : value);
}

export const LOCAL_DATE_NOTICE = "Dates are shown in local event time—confirm final dates on the organizer's official site before booking travel.";

export function formatGuideDates(start: string, end: string) {
  const date = (day: string, year: boolean) => new Date(day).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: year ? 'numeric' : undefined, timeZone: 'UTC',
  });
  if (start === end) return date(start, true);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${date(start, false)}–${Number(end.slice(-2))}, ${end.slice(0, 4)}`;
  }
  return `${date(start, start.slice(0, 4) !== end.slice(0, 4))} – ${date(end, true)}`;
}

// Organizer-confirmed local date ranges for the four approved 2027 guides only.
// A catalog edit to either date requires fresh confirmation before promotion.
const verifiedGuides = [
  { slug: 'nrf-2027', start: '2027-01-10', end: '2027-01-12', zone: 'America/New_York', label: 'EST, UTC-5', place: 'New York City, NY, USA', venue: 'Jacob K. Javits Convention Center' },
  { slug: 'mwc-barcelona-2027', start: '2027-03-01', end: '2027-03-04', zone: 'Europe/Madrid', label: 'CET, UTC+1', place: 'Barcelona, Spain', venue: 'Fira Gran Via' },
  { slug: 'token2049-dubai-2027', start: '2027-04-21', end: '2027-04-22', zone: 'Asia/Dubai', label: 'GST, UTC+4', place: 'Dubai, UAE', venue: 'Madinat Jumeirah' },
  { slug: 'stripe-sessions-2027', start: '2027-05-04', end: '2027-05-06', zone: 'America/Los_Angeles', label: 'PDT, UTC-7', place: 'San Francisco, CA, USA', venue: 'Moscone North & South' },
];

type Guide = SEOEventPageData;
export type DatedGuide = Guide & { phase: ReturnType<typeof classifyEvent> };
export const statusLabel = { live: 'Live', upcoming: 'Upcoming', ended: 'Ended', tbd: 'TBD', unverified: 'Unverified' };

function confirmedRange(page: Guide) {
  return verifiedGuides.find(range => range.slug === page.slug && range.start === page.startDate && range.end === page.endDate);
}

// Convert precise instants into the venue's calendar. Whole-day placeholders
// already carry that calendar's dates, so never project those through UTC.
export function venueDay(time: number | string, zone: string) {
  const value = typeof time === 'number' ? time : instant(time);
  return Number.isFinite(value) ? calendar(zone)?.format(value) ?? null : null;
}

function calendarPhase(start: string, end: string, zone: string, now: number): DatedGuide['phase'] {
  const today = venueDay(now, zone);
  if (!today) return 'unverified';
  return today > end ? 'ended' : today < start ? 'upcoming' : 'live';
}

export function venueSchedule(start: string, end: string, zone: string) {
  const range = interval(start, end, zone);
  if (!range) return null;
  const startDate = range.wholeDay ? start.slice(0, 10) : venueDay(range.from, zone);
  const endDate = range.wholeDay ? end.slice(0, 10) : venueDay(range.to, zone);
  if (!startDate || !endDate || endDate < startDate) return null;
  const faqDates = `${longDate.format(new Date(startDate))} - ${longDate.format(new Date(endDate))}`;
  return { startDate, endDate, faqDates, isWholeDayPlaceholder: range.wholeDay };
}

const longDate = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
});

// Printed dates include the entire final day in the venue's time zone.
// Singapore is a single-zone venue. Its directory entry is not an editorial pick.
export function guideStatus(page: Guide, now: number): DatedGuide['phase'] {
  // Synced guides retain the source instants as well as their printed dates.
  if (page.startTime !== undefined || page.endTime !== undefined) return classifyEvent(page, now);
  const status = page.status?.toLowerCase();
  if (status === 'postponed' || status === 'tbd') return 'tbd';
  if (status === 'ended') return 'ended';
  if (status && status !== 'upcoming' && status !== 'live') return 'unverified';
  const { startDate, endDate } = page;
  if (!isDate(startDate) || !isDate(endDate) || startDate > endDate) return 'unverified';
  const zone = page.timezone === undefined
    ? confirmedRange(page)?.zone ?? (page.country === 'Singapore' ? 'Asia/Singapore' : undefined)
    : page.timezone;
  if (!zone) {
    // Legacy pages without a zone can only be archived once the date has ended everywhere.
    return endDate < new Date(now - 12 * 3_600_000).toISOString().slice(0, 10) ? 'ended' : 'unverified';
  }
  return calendarPhase(startDate, endDate, zone, now);
}

export function groupEventGuides(pages: Guide[], now: number) {
  const upcoming: DatedGuide[] = [];
  const past: DatedGuide[] = [];
  const undated: DatedGuide[] = [];
  for (const page of pages) {
    const phase = guideStatus(page, now);
    const group = phase === 'ended' ? past : phase === 'live' || phase === 'upcoming' ? upcoming : undated;
    group.push({ ...page, phase });
  }
  const byStart = (a: DatedGuide, b: DatedGuide) =>
    a.startDate.localeCompare(b.startDate) || a.eventName.localeCompare(b.eventName);
  const archiveYear = past[0]?.startDate.slice(0, 4);
  return {
    upcoming: upcoming.sort(byStart),
    past: past.sort(byStart),
    undated,
    archiveTitle: archiveYear && past.every(page => page.startDate.startsWith(archiveYear))
      ? `Past / ${archiveYear} Archive` : 'Past events',
  };
}

export function featuredGuides(pages: Guide[], now: number) {
  return groupEventGuides(pages, now).upcoming.flatMap(page => {
    const range = confirmedRange(page);
    if (!range || (page.timezone !== undefined && page.timezone !== range.zone)) return [];
    const { slug, start, end, label, place, venue } = range;
    const name = slug === 'nrf-2027' ? "NRF 2027: Retail's Big Show" : page.eventName;
    return [{ slug, name, start, dates: formatGuideDates(start, end), label, place, venue, status: statusLabel[page.phase] }];
  });
}
