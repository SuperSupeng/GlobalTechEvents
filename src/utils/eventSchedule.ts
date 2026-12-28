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

export function classifyEvent(event: Schedule, now: number): 'live' | 'upcoming' | 'ended' | 'tbd' | 'unverified' {
  const status = event.status?.trim().toLowerCase();
  if (status === 'tbd' || status === 'postponed') return 'tbd';
  const end = instant(event.endTime);
  if (status === 'ended' || end < now) return 'ended';
  const start = instant(event.startTime);
  if ((status !== 'upcoming' && status !== 'live') || !Number.isFinite(start)
      || !Number.isFinite(end) || end < start || !event.timezone?.trim()) return 'unverified';
  try {
    new Intl.DateTimeFormat('en', { timeZone: event.timezone });
  } catch {
    return 'unverified';
  }
  return start <= now ? 'live' : 'upcoming';
}

export function selectActiveEvents(events: TechEvent[], now: number, featuredOnly = false) {
  return events.flatMap((event) => {
    const status = classifyEvent(event, now);
    if (status !== 'live' && status !== 'upcoming') return [];
    if (featuredOnly && (event.isAllDay || !event.tags?.includes('Featured'))) return [];
    return [{ ...event, status } satisfies TechEvent];
  }).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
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

// Guide dates are inclusive calendar days. Do not infer session timestamps from them.
export function groupEventGuides(pages: SEOEventPageData[], now: number) {
  const today = new Date(now).toISOString().slice(0, 10);
  const upcoming: SEOEventPageData[] = [];
  const past: SEOEventPageData[] = [];
  const undated: SEOEventPageData[] = [];
  for (const page of pages) {
    if (!isDate(page.startDate) || !isDate(page.endDate) || page.endDate < page.startDate) {
      undated.push(page);
    } else if (page.endDate < today) {
      past.push(page);
    } else {
      upcoming.push(page);
    }
  }
  const byStart = (a: SEOEventPageData, b: SEOEventPageData) =>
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

// Organizer-confirmed local date ranges for the four approved 2027 guides only.
// A catalog edit to either date requires fresh confirmation before promotion.
const verifiedGuides = [
  { slug: 'nrf-2027', start: '2027-01-10', end: '2027-01-12', zone: 'America/New_York', label: 'EST, UTC-5', place: 'New York City, NY, USA', venue: 'Jacob K. Javits Convention Center' },
  { slug: 'mwc-barcelona-2027', start: '2027-03-01', end: '2027-03-04', zone: 'Europe/Madrid', label: 'CET, UTC+1', place: 'Barcelona, Spain', venue: 'Fira Gran Via' },
  { slug: 'token2049-dubai-2027', start: '2027-04-21', end: '2027-04-22', zone: 'Asia/Dubai', label: 'GST, UTC+4', place: 'Dubai, UAE', venue: 'Madinat Jumeirah' },
  { slug: 'stripe-sessions-2027', start: '2027-05-04', end: '2027-05-06', zone: 'America/Los_Angeles', label: 'PDT, UTC-7', place: 'San Francisco, CA, USA', venue: 'Moscone North & South' },
];

export function featuredGuides(pages: SEOEventPageData[], now: number) {
  return verifiedGuides.flatMap(({ slug, start, end, zone, label, place, venue }) => {
    const page = pages.find(item => item.slug === slug);
    if (!page || page.startDate !== start || page.endDate !== end) return [];
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(now);
    if (end < today) return [];
    const name = slug === 'nrf-2027' ? "NRF 2027: Retail's Big Show" : page.eventName;
    const dates = formatGuideDates(start, end);
    return [{ slug, name, start, dates, label, place, venue, status: start > today ? 'Upcoming' : 'In progress' }];
  }).sort((a, b) => a.start.localeCompare(b.start));
}
