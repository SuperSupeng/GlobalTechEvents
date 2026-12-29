import fs from 'node:fs';
import path from 'node:path';
import { renderEventGuideDocument } from './event-guide-html.ts';
import { ensureGuidesInExistingSitemap, indexableAuthorUrls, indexableGuideUrls, writeGuideStaticPages } from './generate-guide-static.mjs';
import { validateCatalog, writeHubStaticPages } from './generate-hub-static.mjs';
import { ensureShellsInExistingSitemap, indexableShellUrls, writeIndexableShells } from './generate-indexable-shells.mjs';
import { indexableRecapUrls } from '../src/content/recaps/pages.ts';
import { guideStatus, guideTitles, normalizeEventTitle, venueSchedule } from '../src/utils/eventSchedule.ts';

const SOURCE = path.resolve('src/data/seoEventPages.ts');
const GENERATED_SOURCE = path.resolve('src/data/generatedSEOEventPages.json');
const PUBLIC_DIR = path.resolve('public');
const EVENTS_DIR = path.join(PUBLIC_DIR, 'events');
const SITE_URL = 'https://www.globaltechevents.xyz';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://qtxtekomhkybxkvgyscf.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_A9r7qjV8gKfMrdcX7YadpA_oy_JoZwn';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadManualPages() {
  const raw = fs.readFileSync(SOURCE, 'utf8');
  const match = raw.match(/export const SEO_EVENT_PAGES:[\s\S]*?=\s*(\[[\s\S]*?\n\]);/);
  if (!match) throw new Error('Failed to locate SEO_EVENT_PAGES array');
  const arrayLiteral = match[1];
  const factory = new Function(`return ${arrayLiteral};`);
  return factory();
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildUniqueSlug(baseSlug, usedSlugs, fallbackId) {
  let slug = baseSlug || `event-${fallbackId}`;
  if (!usedSlugs.has(slug)) {
    usedSlugs.add(slug);
    return slug;
  }

  let counter = 2;
  while (usedSlugs.has(`${slug}-${counter}`)) {
    counter += 1;
  }

  const unique = `${slug}-${counter}`;
  usedSlugs.add(unique);
  return unique;
}

function truncate(value, maxLength = 155) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function readWhatsAppUrl() {
  const raw = fs.readFileSync(path.resolve('src/config/constants.ts'), 'utf8');
  const match = raw.match(/WHATSAPP_GROUP_URL = '([^']+)'/);
  if (!match) throw new Error('WHATSAPP_GROUP_URL missing from src/config/constants.ts');
  return match[1];
}

function renderPage(page, whatsappUrl) {
  return renderEventGuideDocument(page, whatsappUrl);
}

function generateSitemap(pages, guides = []) {
  const staticUrls = ['/', '/privacy', '/terms', '/resources', '/events', '/guides', '/for-agents', '/cities', '/topics', '/tracks', '/authors'];
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    ...staticUrls.map((p) => `${SITE_URL}${p}`),
    ...pages.map((page) => `${SITE_URL}/events/${page.slug}`),
    ...indexableGuideUrls(guides),
    ...indexableAuthorUrls(),
    ...indexableShellUrls(),
    ...indexableRecapUrls(),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map((url, idx) => {
    const isHome = idx === 0;
    const isEventPage = url.includes('/events/');
    const isEventsHub = url.endsWith('/events');
    const isGuidePage = url.includes('/guides/');
    const isGuidesHub = url.endsWith('/guides');
    const isAuthorPage = url.includes('/authors/');
    const isDirectoryIndex = /\/(cities|topics|tracks|authors)$/.test(url);
    const isIndexableShell = url.includes('/cities/') || url.includes('/tracks/') || url.includes('/topics/');
    const isRecapPage = url.includes('/recaps/');
    const changefreq = isHome ? 'daily' : isEventPage || isGuidePage || isGuidesHub || isAuthorPage || isIndexableShell || isDirectoryIndex || isRecapPage ? 'weekly' : 'monthly';
    const priority = isHome
      ? '1.0'
      : isEventPage || isGuidePage || isRecapPage
        ? '0.8'
        : isAuthorPage
          ? '0.6'
        : isEventsHub
          ? '0.9'
          : isGuidesHub || isIndexableShell || isDirectoryIndex
            ? '0.7'
            : '0.3';
    return `  <url>\n    <loc>${url}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
  })
  .join('\n')}
</urlset>`;
}

async function fetchEvents() {
  // Fetch the entire public catalog. Only the consumers decide what is current.
  const batch = 500;
  const maxPages = 200;
  const params = new URLSearchParams({
    select: 'id,title,summary,start_time,end_time,timezone,format,location,links,tags,organizer,status',
    order: 'start_time.asc,id.asc',
  });
  const events = [];
  const ids = new Set();
  let total;
  do {
    const from = events.length;
    const response = await fetch(`${SUPABASE_URL}/rest/v1/events?${params}`, {
      redirect: 'error',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        Range: `${from}-${from + batch - 1}`,
        Prefer: 'count=exact',
      },
    });
    if (!response.ok) throw new Error(`Failed to fetch events from Supabase: ${response.status}`);
    const rows = await response.json();
    const range = response.headers.get('content-range')?.match(/^(\d+)-(\d+)\/(\d+)$/);
    total ??= Number(range?.[3]);
    if (!range || !total || total > batch * maxPages || Number(range[3]) !== total
        || !Array.isArray(rows) || rows.length !== Math.min(batch, total - from)
        || Number(range[1]) !== from || Number(range[2]) !== from + rows.length - 1) {
      throw new Error('SEO build stopped: empty, partial or uncounted upstream response. No files changed.');
    }
    for (const row of rows) {
      const id = String(row?.id ?? '').trim();
      if (!id || ids.has(id) || typeof row.title !== 'string' || !row.title.trim()) {
        throw new Error('SEO build stopped: duplicate ID or missing identity. No files changed.');
      }
      ids.add(id);
      events.push({ ...row, id });
    }
  } while (events.length < total);
  return events;
}

function eventSchedule(event) {
  const schedule = venueSchedule(event.start_time, event.end_time, event.timezone);
  if (!schedule) {
    throw new Error(`SEO build stopped: invalid venue dates or timezone for ${event.id}. No files changed.`);
  }
  const { faqDates, ...dates } = schedule;
  return {
    faqDates,
    fields: { ...dates, eventId: event.id, startTime: event.start_time, endTime: event.end_time,
      timezone: event.timezone, status: event.status || 'unverified' },
  };
}

function buildGenericPage(event, slug, faqDates) {
  const location = event.location || {};
  const city = event.format === 'online' ? 'Online' : location.city || 'TBA';
  const country = event.format === 'online' ? 'Global' : location.country || 'TBA';
  const officialUrl = event.links?.officialSite || event.links?.source || `${SITE_URL}/events/${slug}`;
  const tags = Array.isArray(event.tags) && event.tags.length ? event.tags : ['Technology'];
  const summary = truncate(event.summary || `${event.title} is listed on GlobalTechEvents for teams tracking important tech conferences and industry gatherings.`);
  const shortName = String(event.title || '').replace(/\s+20\d{2}\b/g, '').trim() || event.title;

  return {
    slug,
    eventName: event.title,
    shortName,
    city,
    country,
    format: event.format || 'offline',
    officialUrl,
    registrationUrl: event.links?.registration,
    primaryKeyword: `${event.title} dates`,
    secondaryKeywords: [`${event.title} location`, `${event.title} registration`, `${event.title} agenda`],
    seoTitle: `${event.title} Dates, Location & Event Guide | GlobalTechEvents`,
    metaDescription: truncate(`${event.title} dates, location, format, and registration info. ${summary}`),
    whyItMatters: summary,
    whoShouldAttend: [
      `Teams tracking ${tags.slice(0, 2).join(' and ')} trends`,
      event.format === 'online'
        ? 'Remote attendees looking for accessible global tech events'
        : `Professionals attending in or around ${city}`,
      'Founders, operators, and investors scanning the market',
    ],
    topics: tags.slice(0, 5),
    faq: [
      {
        q: `When is ${event.title}?`,
        a: `${event.title} is scheduled for ${faqDates}.`,
      },
      {
        q: `Where is ${event.title} held?`,
        a:
          event.format === 'online'
            ? `${event.title} is listed as an online event.`
            : `${event.title} is listed in ${city}, ${country}.`,
      },
      {
        q: `Where can I find ${event.title} registration details?`,
        a: `Use the official event website for the latest registration, agenda, and ticket updates.`,
      },
    ],
  };
}

function sourceHost(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

function normalizeCountry(value, format = 'offline') {
  if (format === 'online') return '';
  if (typeof value !== 'string') return '';
  const country = value.trim().replace(/\s+/g, ' ').toLowerCase();
  return !country || /^(tba|tbd|unknown)$/i.test(country) ? '' : country;
}

function distinctCountries(a, b) {
  return Boolean(a && b && a !== b);
}

function eventIdentity(event) {
  const format = event.format || 'offline';
  const city = format === 'online' ? 'online' : event.location?.city;
  return { title: normalizeEventTitle(event.title), format,
    city: typeof city === 'string' ? city.trim().toLowerCase() : '',
    country: normalizeCountry(event.location?.country, format),
    host: sourceHost(event.links?.officialSite || event.links?.source) };
}

function pageIdentity(page) {
  const format = page.format || 'offline';
  const city = format === 'online' ? 'online' : page.city;
  return { title: normalizeEventTitle(page.eventName), format,
    city: typeof city === 'string' ? city.trim().toLowerCase() : '',
    country: normalizeCountry(page.country, format),
    host: sourceHost(page.officialUrl) };
}

// Hybrid and offline both have a physical venue. Keep the actual format for
// publication and bound-ID validation, even when it is not a separate edition.
function attendance(format) {
  return format === 'hybrid' ? 'offline' : format;
}

function editionKey(title, dates, city, format, host) {
  return JSON.stringify([title, dates.startDate, dates.endDate, city, attendance(format), host]);
}

function conflicting(a, b) {
  return a && b && a !== b;
}

function checkPublishedEditions(pages) {
  const editions = new Map();
  for (const page of pages) {
    const id = pageIdentity(page);
    const key = editionKey(id.title, page, id.city, id.format, id.host);
    const group = editions.get(key) ?? [];
    const other = group.find(item => !distinctCountries(item.country, id.country));
    if (other) {
      const kind = attendance(id.format) === 'offline' ? 'physical edition' : 'edition';
      throw new Error(`SEO build stopped: duplicate ${kind} at /events/${other.page.slug} and /events/${page.slug}`
        + ' (same title, dates, city, host and non-distinct country). No files changed.');
    }
    group.push({ page, country: id.country });
    editions.set(key, group);
  }
}

function matchesIdentity(page, { event, fields, format, city, country, host }, { claim = false, legacy = false } = {}) {
  const online = format === 'online';
  const pageId = pageIdentity(page);
  const venueDates = fields.startDate === page.startDate && fields.endDate === page.endDate;
  // The original generator saved both timestamp prefixes, before venue projection.
  // Replay that exact conversion only for a historical, unbound generic page.
  const legacyDates = legacy && !page.startTime && !page.endTime && !fields.isWholeDayPlaceholder
    && page.startDate === event.start_time.slice(0, 10) && page.endDate === event.end_time.slice(0, 10)
    && (online || !!country);
  const sameFormat = claim ? attendance(format) === attendance(pageId.format) : format === pageId.format;
  return (venueDates || legacyDates) && sameFormat
    && !!city && city === pageId.city
    && (online || country === pageId.country)
    && !!host && host === pageId.host;
}

function isPublishedHistory(page, now) {
  // Require valid dates that have ended even in UTC-12, independently of a
  // possibly stale status (an "ended" flag alone cannot archive future dates).
  const { startDate, endDate } = page;
  const text = value => typeof value === 'string' && !!value.trim();
  return guideStatus({ startDate, endDate }, now) === 'ended' && guideStatus(page, now) === 'ended'
    && [page.eventName, page.shortName, page.city, page.country, page.seoTitle, page.metaDescription,
      page.whyItMatters, page.primaryKeyword].every(text)
    && ![page.city, page.country].some(value => /^(TBA|TBD)$/i.test(value.trim()))
    && ['offline', 'hybrid', 'online'].includes(page.format)
    && !!sourceHost(page.officialUrl) && sourceHost(page.officialUrl) !== sourceHost(SITE_URL)
    && [page.whoShouldAttend, page.topics, page.secondaryKeywords].every(items =>
      Array.isArray(items) && items.length && items.every(text))
    && Array.isArray(page.faq) && page.faq.length > 0 && page.faq.every(item => text(item?.q) && text(item?.a))
    && fs.existsSync(path.join(EVENTS_DIR, page.slug, 'index.html'));
}

function mergePages(manualPages, events, baseline) {
  const manual = new Map(manualPages.map(page => [page.slug, page]));
  const now = Date.now();
  const history = new Set(baseline.filter(page => !manual.has(page.slug) && isPublishedHistory(page, now)));
  const known = new Map(baseline.map(page => [page.slug, page]));
  for (const page of manualPages) if (!known.has(page.slug)) known.set(page.slug, page);
  // Reserve all published URLs, including ones that fail to match.
  const usedSlugs = new Set(known.keys());
  const rows = events.map(event => ({ event, ...eventSchedule(event), ...eventIdentity(event) }))
    .sort((a, b) => Date.parse(a.event.start_time) - Date.parse(b.event.start_time)
      || a.event.id.localeCompare(b.event.id));
  const byId = new Map(rows.map(row => [row.event.id, row]));
  const byTitle = new Map();
  const editions = new Map();
  for (const row of rows) {
    const { title, fields, city, country, format, host } = row;
    const key = editionKey(title, fields, city, format, host);
    const group = editions.get(key) ?? [];
    const other = group.find(item => !distinctCountries(item.country, country));
    if (other) {
      const event = row.event;
      const prev = other.event;
      // Contradictory venue or organizer details need review, not a silent merge.
      const ambiguous = conflicting(prev.location?.venue ?? prev.location?.address, event.location?.venue ?? event.location?.address)
        || conflicting(prev.organizer?.name, event.organizer?.name)
        || conflicting(prev.links?.registration, event.links?.registration);
      throw new Error(`SEO build stopped: ${ambiguous ? 'ambiguous' : 'duplicate'} edition for ${event.id} and ${prev.id}. No files changed.`);
    }
    group.push(row);
    editions.set(key, group);
    if (!byTitle.has(title)) byTitle.set(title, []);
    byTitle.get(title).push(row);
  }
  for (const page of known.values()) {
    const copy = manual.get(page.slug);
    const titles = guideTitles(copy ?? page);
    const attached = byId.get(page.eventId);
    // A generic title may change, but a bound ID cannot change editions or
    // contradict the printed facts of a manual guide.
    if (attached && (!matchesIdentity(page, attached)
        || (copy && (!titles.has(attached.title) || !matchesIdentity(copy, attached))))) {
      throw new Error(`SEO build stopped: bound ID conflicts with ${page.slug}. No files changed.`);
    }
    // Include already claimed rows so neither direction can hide competition.
    const candidates = new Set([...titles].flatMap(title => byTitle.get(title) ?? [])
      .filter(row => matchesIdentity(copy ?? page, row, {
        claim: true, legacy: !page.eventId && history.has(page) && guideStatus(row.fields, now) === 'ended',
      })));
    if (attached) candidates.add(attached);
    for (const row of candidates) {
      // Only an unbound generic page may accept a format correction. Never
      // override printed manual facts or a conflicting registration target.
      const formatConflict = row.format !== page.format
        && (copy || conflicting(page.registrationUrl, row.event.links?.registration));
      if (candidates.size > 1 || row.slug || (page.eventId && row !== attached) || formatConflict) {
        throw new Error(`SEO build stopped: ambiguous edition for ${page.slug}. No files changed.`);
      }
      row.slug = page.slug;
    }
  }
  const bound = new Set(rows.map(row => row.slug));
  const archived = [...history].filter(page => !bound.has(page.slug));
  const verifiedCount = history.size - archived.length;
  if (history.size && (!rows.some(row => row.fields.status === 'ended') || verifiedCount * 2 <= history.size)) {
    throw new Error(`SEO build stopped: upstream history incomplete (${verifiedCount}/${history.size} verified). No files changed.`);
  }
  if (archived.length) {
    console.log(`Preserving ${archived.length} unmatched published events in the archive.`);
  }
  const pages = rows.map(({ event, slug, faqDates, fields }) => {
    const key = slug ?? buildUniqueSlug(slugify(event.title), usedSlugs, event.id.slice(0, 8));
    const page = manual.get(key) ?? buildGenericPage(event, key, faqDates);
    manual.delete(key);
    return { ...page, ...fields };
  });
  return [...pages, ...manual.values(), ...archived.map(page => ({ ...page, status: 'ended' }))];
}

function writeGeneratedSource(allPages) {
  fs.writeFileSync(GENERATED_SOURCE, `${JSON.stringify(allPages, null, 2)}\n`);
}

async function main(baseline) {
  const manualPages = loadManualPages();
  const whatsappUrl = readWhatsAppUrl();
  validateCatalog(manualPages);
  const events = await fetchEvents();
  const allPages = mergePages(manualPages, events, baseline).filter(
    (page) => !/neurips|icml|cvpr/i.test(`${page.slug} ${page.eventName}`),
  );

  validateCatalog(allPages, { preserve: baseline });
  checkPublishedEditions(allPages);
  fs.mkdirSync(EVENTS_DIR, { recursive: true });

  for (const page of allPages) {
    const outDir = path.join(EVENTS_DIR, page.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'index.html'), renderPage(page, whatsappUrl));
  }

  const guides = writeGuideStaticPages();
  const shells = writeIndexableShells(allPages);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), generateSitemap(allPages, guides));
  writeGeneratedSource(allPages);
  writeHubStaticPages();
  console.log(`Generated ${allPages.length} crawlable SEO pages and sitemap entries into public/events/*`);
  console.log(`Generated ${guides.length} guide shell pages into public/guides/*`);
  console.log(`Generated ${shells.length} indexable city, track, and topic shells`);
}

// A copy-only rerender must not revert a synced event to date-only evaluation.
function refreshCopy(saved, manual) {
  if (!manual) return saved;
  if (!saved.eventId) return manual;
  if (!guideTitles(manual).has(normalizeEventTitle(saved.eventName))
      || saved.startDate !== manual.startDate || saved.endDate !== manual.endDate
      || saved.city !== manual.city || saved.country !== manual.country
      || sourceHost(saved.officialUrl) !== sourceHost(manual.officialUrl)) {
    throw new Error(`Conflicting manual facts for ${manual.slug}. Run a full sync before refreshing copy.`);
  }
  const { eventId, startDate, endDate, startTime, endTime, timezone, status, isWholeDayPlaceholder } = saved;
  return { ...manual, eventId, startDate, endDate, startTime, endTime, timezone, status, isWholeDayPlaceholder };
}

function writeOneEventPage(slug, pages) {
  const manualPages = loadManualPages();
  const manual = manualPages.find((page) => page.slug === slug);
  if (!manual) throw new Error(`No manual page for ${slug}`);
  const index = pages.findIndex((page) => page.slug === slug);
  if (index < 0) throw new Error(`Slug ${slug} is not in ${GENERATED_SOURCE}`);
  pages[index] = refreshCopy(pages[index], manual);
  fs.writeFileSync(GENERATED_SOURCE, `${JSON.stringify(pages, null, 2)}\n`);
  const outDir = path.join(EVENTS_DIR, slug);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), renderPage(pages[index], readWhatsAppUrl()));
  console.log(`Updated /events/${slug} from the manual page`);
}

// Do not republish a previously split edition, even if one row is now absent.
const savedPages = JSON.parse(fs.readFileSync(GENERATED_SOURCE, 'utf8'));
validateCatalog(savedPages);
checkPublishedEditions(savedPages);
const onlySlugFlag = process.argv.indexOf('--slug');
if (onlySlugFlag !== -1) {
  const slug = process.argv[onlySlugFlag + 1];
  if (!slug || slug.startsWith('--')) {
    console.error('Usage: node scripts/generate-seo-static-pages.mjs --slug <event-slug>');
    process.exit(1);
  }
  try {
    writeOneEventPage(slug, savedPages);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
} else if (process.argv.includes('--hubs-only') || process.env.VITE_GTE_ISOLATED_PREVIEW === '1') {
  try {
    writeHubStaticPages();
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
} else if (process.argv.includes('--guides-only')) {
  try {
    const guides = writeGuideStaticPages();
    ensureGuidesInExistingSitemap(guides);
    writeHubStaticPages();
    console.log(`Generated ${guides.length} guide shell pages into public/guides/*`);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
} else if (process.argv.includes('--rerender')) {
  try {
    const manualPages = loadManualPages();
    const manualBySlug = new Map(manualPages.map((page) => [page.slug, page]));
    const merged = savedPages.map((page) => refreshCopy(page, manualBySlug.get(page.slug)));
    const known = new Set(merged.map((page) => page.slug));
    for (const page of manualPages) {
      if (!known.has(page.slug)) merged.push(page);
    }
    fs.writeFileSync(GENERATED_SOURCE, `${JSON.stringify(merged, null, 2)}\n`);
    const whatsappUrl = readWhatsAppUrl();
    for (const page of merged) {
      const outDir = path.join(EVENTS_DIR, page.slug);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'index.html'), renderPage(page, whatsappUrl));
    }
    console.log(`Rerendered ${merged.length} event pages from the saved catalog`);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
} else if (process.argv.includes('--shells-only')) {
  const shells = writeIndexableShells(savedPages);
  ensureShellsInExistingSitemap();
  console.log(`Generated ${shells.length} indexable city, track, and topic shells`);
} else {
  main(savedPages).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
