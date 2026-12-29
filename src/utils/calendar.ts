import type { TechEvent } from '../types';
import type { SEOEventPageData } from '../data/seoEventPages';
import { isWholeDayPlaceholder } from './eventSchedule.js';

type CalendarEvent = TechEvent | SEOEventPageData;

// Printed dates (including the UTC sentinel pair) are inclusive. A timed
// event retains the source offsets and instants, even across a venue midnight.
export function calendarRange(event: CalendarEvent) {
  const start = 'slug' in event ? event.startTime ?? event.startDate : event.startTime;
  const end = 'slug' in event ? event.endTime ?? event.endDate : event.endTime;
  const allDay = (start.length === 10 && end.length === 10)
    || isWholeDayPlaceholder(start, end, event.timezone ?? 'UTC');
  return allDay
    ? { allDay, start: start.slice(0, 10), end: end.slice(0, 10) }
    : { allDay, start, end };
}

function compact(value: string) {
  return value.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

// Only export formats use the exclusive day after the last printed day.
function calendarExport(event: CalendarEvent) {
  const range = calendarRange(event);
  const start = range.allDay ? range.start : new Date(range.start).toISOString();
  const endDate = new Date(range.end);
  if (range.allDay) endDate.setUTCDate(endDate.getUTCDate() + 1);
  const end = range.allDay ? endDate.toISOString().slice(0, 10) : endDate.toISOString();
  const guide = 'slug' in event;
  const title = guide ? event.eventName : event.title;
  const summary = guide ? event.whyItMatters : event.summary;
  const organizer = guide ? event.shortName : event.organizer.name;
  const url = guide ? event.officialUrl : event.links.officialSite;
  const place = guide ? event : event.location;
  const location = event.format === 'online' ? 'Online Event'
    : [place?.city, place?.country].filter(Boolean).join(', ');
  const details = `${summary}\n\nOrganizer: ${organizer}\n\nMore info: ${url}`;
  return { allDay: range.allDay, start, end, title, location, details, url };
}

function icsText(text: string) {
  return text.replace(/[\\,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n');
}

export function generateICS(event: CalendarEvent): string {
  const { allDay, start, end, title, location, details, url } = calendarExport(event);
  const type = allDay ? ';VALUE=DATE' : '';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GlobalTechEvents//Event Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `DTSTART${type}:${compact(start)}`,
    `DTEND${type}:${compact(end)}`,
    `DTSTAMP:${compact(new Date().toISOString())}`,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(details)}`,
    `LOCATION:${icsText(location)}`,
    `URL:${url}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    `UID:${'slug' in event ? event.slug : event.id}@globaltechevents.com`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadICS(event: CalendarEvent): void {
  const blob = new Blob([generateICS(event)], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  const name = 'slug' in event ? event.slug : event.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  link.download = `${name}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}

export function getGoogleCalendarUrl(event: CalendarEvent): string {
  const { start, end, title, location, details } = calendarExport(event);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${compact(start)}/${compact(end)}`,
    details,
    location,
    sprop: 'website:globaltechevents.com',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

export function getOutlookUrl(event: TechEvent): string {
  const { allDay, start, end, title, location, details } = calendarExport(event);
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: title,
    startdt: start,
    enddt: end,
    ...(allDay && { allday: 'true' }),
    body: details,
    location,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params}`;
}

export const addToAppleCalendar = downloadICS;
