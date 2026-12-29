import fs from 'node:fs';
import path from 'node:path';
import { INDEXABLE_SHELLS } from '../src/content/shells/registry.ts';
import { writeSpaRouteShells } from './spa-route-shells.mjs';
import { loadAuthors, loadGuides } from './generate-guide-static.mjs';
import { evaluateGuidePublishGate } from '../src/content/guides/publishGate.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EventRows, HomeLead } from '../src/components/EventRows.tsx';
import { groupEventGuides, featuredGuides, formatGuideDates, homepageLeads, statusLabel, LOCAL_DATE_NOTICE, venueSchedule } from '../src/utils/eventSchedule.ts';
import { eventsDirectorySchema, getHomeSEO } from '../src/utils/seo.ts';
import {
  AGENT_HANDOFF_DESCRIPTION,
  AGENT_HANDOFF_PROMPT,
  AGENT_HANDOFF_TITLE,
  EVENTS_API_URL,
  FOR_AGENTS_CANONICAL_URL,
  LLMS_TXT_URL,
  agentHandoffChatGptUrl,
  agentHandoffClaudeUrl,
} from '../src/content/agentHandoff.ts';

const PUBLIC_DIR = path.resolve('public');
const EVENTS_DIR = path.join(PUBLIC_DIR, 'events');
const INDEX_HTML = path.resolve('index.html');
const EVENTS_JSON = path.resolve('src/data/generatedSEOEventPages.json');
const SITE_URL = 'https://www.globaltechevents.xyz';
const HOME_START = '<!-- gte:home-shell:start -->';
const HOME_END = '<!-- gte:home-shell:end -->';
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function assertEnglish(label, text) {
  if (CJK.test(text)) {
    throw new Error(`${label} contains CJK characters. Production copy must stay English.`);
  }
}

function readWhatsAppUrl() {
  const raw = fs.readFileSync(path.resolve('src/config/constants.ts'), 'utf8');
  const match = raw.match(/WHATSAPP_GROUP_URL = '([^']+)'/);
  return match?.[1] || `${SITE_URL}/`;
}

// Both full and hub-only builds must preserve the published directory before
// writing. Legacy manual pages have printed dates but no database timestamps.
export function validateCatalog(pages, { preserve } = {}) {
  if (!Array.isArray(pages) || !pages.length) {
    throw new Error('SEO build stopped: empty catalog. No files changed.');
  }
  const slugs = new Set();
  const ids = new Set();
  for (const page of pages) {
    if (!/^[a-z0-9-]+$/.test(page?.slug ?? '') || slugs.has(page.slug) || (page.eventId && ids.has(page.eventId))) {
      throw new Error('SEO build stopped: invalid or duplicate slug or identity. No files changed.');
    }
    slugs.add(page.slug);
    if (page.eventId) ids.add(page.eventId);
    if (page.eventId || page.startTime !== undefined || page.endTime !== undefined) {
      const dates = venueSchedule(page.startTime, page.endTime, page.timezone);
      if (!dates || dates.startDate !== page.startDate || dates.endDate !== page.endDate) {
        throw new Error(`SEO build stopped: invalid venue dates or timezone for ${page.slug}. No files changed.`);
      }
    }
  }
  if (!preserve) return;
  const required = new Set(preserve.map(page => page.slug));
  for (const entry of fs.readdirSync(EVENTS_DIR, { withFileTypes: true })) {
    if (entry.isDirectory() && fs.existsSync(path.join(EVENTS_DIR, entry.name, 'index.html'))) required.add(entry.name);
  }
  const hub = path.join(EVENTS_DIR, 'index.html');
  if (fs.existsSync(hub)) {
    for (const [, slug] of fs.readFileSync(hub, 'utf8').matchAll(/href="\/events\/([a-z0-9-]+)"/g)) required.add(slug);
  }
  const lost = [...required].filter(slug => !slugs.has(slug));
  if (lost.length) {
    throw new Error(`SEO build stopped: ${lost.length} missing existing slugs. No files changed. ${lost.slice(0, 4).join(', ')}`);
  }
}

function loadEventPages() {
  const pages = JSON.parse(fs.readFileSync(EVENTS_JSON, 'utf8'));
  validateCatalog(pages, { preserve: pages });
  return pages;
}

function liveGuides(guides) {
  return guides.filter((guide) => evaluateGuidePublishGate(guide).indexable);
}

function formatDay(iso) {
  if (!iso) return '';
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function placeLabel(event) {
  if (event.format === 'online') return 'Online';
  const clean = (value) => {
    const text = String(value || '').trim();
    if (!text || text.toUpperCase() === 'TBA') return '';
    return text;
  };
  const city = clean(event.city);
  const country = clean(event.country);
  if (city && country && country !== city) return `${city}, ${country}`;
  return city || country || 'Location to be announced';
}

function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function renderNav(whatsapp) {
  return `<nav>
      <a class="brand" href="/">GlobalTechEvents</a>
      <a href="/">View Calendar</a>
      <a href="/events">Events directory</a>
      <a href="/guides">Guides</a>
      <a href="${escapeHtml(whatsapp)}" rel="noopener noreferrer">WhatsApp</a>
    </nav>`;
}

const HUB_CSS = `
      :root { color-scheme: dark; }
      body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #050505; color: #f5f5f5; line-height: 1.7; }
      a { color: #fdba74; }
      nav { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; padding: 20px; border-bottom: 1px solid rgba(255,255,255,.08); }
      nav a { color: #fff; text-decoration: none; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; }
      .brand { font-weight: 700; letter-spacing: 0; text-transform: none; font-size: 18px; margin-right: auto; }
      .wrap { max-width: 960px; margin: 0 auto; padding: 32px 20px 80px; }
      h1 { font-size: 42px; line-height: 1.1; margin: 12px 0 16px; }
      h2 { font-size: 26px; margin: 36px 0 12px; }
      p, li { color: rgba(255,255,255,.84); }
      .eyebrow { color: #fdba74; text-transform: uppercase; letter-spacing: .14em; font-size: 12px; }
      .links { padding-left: 20px; }
      .links li { overflow-wrap: anywhere; }
      .links a { color: #fdba74; }
      footer { margin-top: 40px; color: rgba(255,255,255,.55); font-size: 14px; }
      footer a { color: rgba(255,255,255,.75); }
      .card { background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.1); border-radius: 16px; padding: 18px; margin: 20px 0; }
      .btn-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-top: 14px; }
      button.btn, a.btn { display: inline-flex; align-items: center; justify-content: center; max-width: 100%; padding: 12px 18px; border-radius: 12px; background: #f59e0b; color: #111; text-decoration: none; font-weight: 700; border: 0; cursor: pointer; font: inherit; font-size: 15px; white-space: normal; text-align: center; }
      a.btn-secondary { background: rgba(255,255,255,.06); color: #fff; border: 1px solid rgba(255,255,255,.12); }
      pre.prompt { white-space: pre-wrap; overflow-wrap: anywhere; max-width: 100%; background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.1); border-radius: 16px; padding: 16px; color: rgba(255,255,255,.9); font-size: 14px; line-height: 1.6; }
      .status { color: #86efac; font-size: 14px; }
`;

export function renderEventsHub({ upcoming, past, undated, archiveTitle }, guides, now) {
  const canonical = `${SITE_URL}/events`;
  const events = [...upcoming, ...undated, ...past];
  const startLinks = featuredGuides(upcoming, now).map((guide) =>
    `<a href="/events/${guide.slug}">${escapeHtml(guide.name)}</a>`,
  ).join('');
  const guideLinks = guides
    .map(
      (guide) =>
        `<li><a href="/guides/${escapeHtml(guide.slug)}">${escapeHtml(guide.title)}</a></li>`,
    )
    .join('');
  const eventLinks = (items) => renderToStaticMarkup(createElement(EventRows, { items })).replaceAll('</li>', '</li>\n');
  const itemList = eventsDirectorySchema(events);
  const whatsapp = readWhatsAppUrl();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Tech events directory | GlobalTechEvents</title>
    <meta name="description" content="Directory of major tech event guides. Open a conference for dates and location, then confirm registration on the official site." />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Tech events directory | GlobalTechEvents" />
    <meta property="og:description" content="Directory of major tech event guides. Open a conference for dates and location, then confirm registration on the official site." />
    <meta name="twitter:title" content="Tech events directory | GlobalTechEvents" />
    <meta name="twitter:description" content="Directory of major tech event guides. Open a conference for dates and location, then confirm registration on the official site." />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="GlobalTechEvents" />
    <script type="application/ld+json">${jsonForScript(itemList)}</script>
    <style>${HUB_CSS}
      .links { list-style: none; padding: 0; }
      .links li { padding: 8px 0; border-bottom: 1px solid #ffffff12; }
      ${fs.readFileSync('src/components/eventRows.css', 'utf8')}
      .start { display: flex; flex-wrap: wrap; gap: 8px 20px; }
      summary { cursor: pointer; font-size: 24px; font-weight: 700; }
      @media (max-width: 540px) {
        h1 { font-size: 32px; }
        .links a { font-weight: 600; }
      }
    </style>
  </head>
  <body>
    ${renderNav(whatsapp)}
    <main class="wrap">
      <p class="eyebrow">Events directory</p>
      <h1>Upcoming 2027 events</h1>
      <p>${escapeHtml(LOCAL_DATE_NOTICE)}</p>
      ${upcoming.length ? eventLinks(upcoming) : '<p>No upcoming dates listed.</p>'}
${startLinks ? `      <h2>Start here</h2><div class="start">${startLinks}</div>` : ''}
${undated.length ? `      <h2>Dates to be confirmed</h2>${eventLinks(undated)}` : ''}
      <aside class="card" aria-label="Agent handoff">
        <p class="eyebrow">For agents</p>
        <h2>Ask ChatGPT, Claude, or Cursor</h2>
        <p>Copy a prompt that fetches the live catalog. The catalog is public. No API key.</p>
        <div class="btn-row">
          <button type="button" class="btn" data-copy-agent-prompt data-copy-status="events-copy-status">Copy prompt</button>
          <a class="btn btn-secondary" href="/for-agents">Open handoff page</a>
          <span id="events-copy-status" class="status" role="status"></span>
        </div>
      </aside>
      <details>
        <summary>${escapeHtml(archiveTitle)} (${past.length})</summary>
        ${eventLinks(past)}
        <h3>2026 conference guides</h3>
        <ul class="links">${guideLinks}</ul>
      </details>
      <ul class="links">
        <li><a href="/">Event calendar</a></li>
        <li><a href="/guides">Guides</a></li>
        <li><a href="/resources">Resources</a></li>
      </ul>
      <footer>
        <a href="/privacy">Privacy</a>
        ·
        <a href="/terms">Terms</a>
      </footer>
    </main>
    ${agentPromptEmbed()}
  </body>
</html>`;
}

export function renderHomeShell(guides, pages = loadEventPages(), now = Date.now()) {
  const picks = featuredGuides(pages, now);
  const cards = homepageLeads(pages, now).map(page => {
    const pick = picks.find(item => item.slug === page.slug);
    const details = pick ? `${pick.dates} (${pick.label}) · ${pick.place} · ${pick.venue}`
      : `${formatGuideDates(page.startDate, page.endDate)} · ${page.city}`;
    return `<li><a href="/events/${page.slug}">${escapeHtml(pick?.name ?? page.eventName)}</a> — ${statusLabel[page.phase]} · ${escapeHtml(details)}</li>`;
  }).join('');
  const guideLinks = guides
    .map(
      (guide) =>
        `<li><a href="/guides/${escapeHtml(guide.slug)}">${escapeHtml(guide.title)}</a></li>`,
    )
    .join('');
  return `${HOME_START}
      <style>#gte-home-shell{display:none}</style>
      <noscript><style>#gte-home-shell{display:block !important}</style></noscript>
      <main id="gte-home-shell" style="max-width:860px;margin:0 auto;padding:48px 20px 80px;font-family:Inter,system-ui,sans-serif;line-height:1.7;">
        <p style="letter-spacing:.14em;text-transform:uppercase;font-size:12px;margin:0 0 12px;">GlobalTechEvents</p>
        <h1 style="font-size:40px;line-height:1.15;margin:0 0 16px;">The 2027 global tech events calendar — subscribe once</h1>
        ${renderToStaticMarkup(createElement(HomeLead, { items: picks }))}
        <nav aria-label="Primary">
          <ul>
            <li><a href="/api/calendar">Subscribe to the 2027 calendar</a> · Free · Auto-updates</li>
            <li><a href="/events">Browse all upcoming 2027 events</a></li>
            <li><a href="/for-agents">Copy an agent prompt</a></li>
          </ul>
        </nav>
        ${cards ? `<h2>Featured 2027 conferences</h2><ul>${cards}</ul>` : ''}
        <nav aria-label="Guides and resources">
          <ul>
            <li><a href="/guides">Guides</a></li>
            ${guideLinks}
            <li><a href="/resources">Resources</a></li>
          </ul>
        </nav>
        <footer>© 2027 GlobalTechEvents</footer>
      </main>
      <script>
        if (location.pathname !== '/' && location.pathname !== '') {
          document.getElementById('gte-home-shell')?.remove();
        }
      </script>
      ${HOME_END}`;
}

function upsertHomeShell(shell) {
  if (!fs.existsSync(INDEX_HTML)) {
    throw new Error('index.html is missing; the home shell is injected into the Vite entry.');
  }
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  if (!html.includes('<div id="root">')) {
    throw new Error('index.html is missing <div id="root">');
  }
  let next;
  if (html.includes(HOME_START) && html.includes(HOME_END)) {
    next = html.replace(new RegExp(`${HOME_START}[\\s\\S]*?${HOME_END}`), shell.trim());
  } else {
    next = html.replace('<div id="root">', `<div id="root">\n      ${shell.trim()}\n    `);
  }
  if (!next.includes('<h1') || !next.includes('href="/events"') || !next.includes('href="/guides"')) {
    throw new Error('Home shell is missing an H1 or primary internal links.');
  }
  assertEnglish('index.html home shell', next.slice(next.indexOf(HOME_START), next.indexOf(HOME_END) + HOME_END.length));
  fs.writeFileSync(INDEX_HTML, next);
}

function markdownLabel(value) {
  return String(value || '')
    .replace(/[\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderLlmsTxt({ upcoming, past, undated, archiveTitle }, guides) {
  const home = getHomeSEO();
  const lines = [
    '# GlobalTechEvents',
    '',
    `> ${home.description}`,
    '',
    'GlobalTechEvents publishes English pages for the home calendar, the events directory, and conference guides. Confirm dates and registration on the organizer site.',
    '',
    `The public event catalog is live. GET ${SITE_URL}/api/events returns JSON: an events array. Each item has name, dates.start, dates.end (YYYY-MM-DD), city, url, and slug. url is the organizer site when one is listed, otherwise the event guide on this site.`,
    '',
    '## Hubs',
    '',
    `- [Home calendar](${SITE_URL}/): ${home.title}.`,
    `- [Events directory](${SITE_URL}/events): Index of crawlable event guides.`,
    `- [Guides](${SITE_URL}/guides): Evergreen compare and best-of guides.`,
    `- [For agents](${SITE_URL}/for-agents): Humans can copy a prompt on this page for ChatGPT, Claude, or Cursor that fetches the live catalog.`,
    ...INDEXABLE_SHELLS.filter((shell) => shell.kind === 'topic').map(
      (shell) => `- [${markdownLabel(shell.h1)}](${SITE_URL}${shell.path}): ${shell.metaDescription}`,
    ),
    '',
  ];

  for (const [heading, events] of [['Upcoming 2027 events', upcoming], ['Dates to be confirmed', undated], [archiveTitle, past]]) {
    if (!events.length) continue;
    lines.push(`## ${heading}`, '');
    for (const event of events) {
      const when = formatDay(event.startDate);
      const where = placeLabel(event);
      const detail = [statusLabel[event.phase], when, where].filter(Boolean).join(', ');
      lines.push(
        `- [${markdownLabel(event.eventName)}](${SITE_URL}/events/${event.slug}): ${detail || 'Event guide.'}`,
      );
    }
    lines.push('');
  }

  lines.push('## Guides', '');
  for (const guide of guides) {
    const blurb = String(guide.description || guide.title || '').replace(/\s+/g, ' ').trim();
    lines.push(`- [${markdownLabel(guide.title)}](${SITE_URL}/guides/${guide.slug}): ${blurb}`);
  }

  const authors = loadAuthors();
  lines.push('', '## Event catalog', '');
  lines.push(
    `- [Public event JSON](${SITE_URL}/api/events): Live GET catalog. Response shape is \`{ "events": [{ "name", "dates": { "start", "end" }, "city", "url", "slug" }] }\`.`,
  );

  if (authors.length > 0) {
    lines.push('', '## Authors', '');
    for (const author of authors) {
      const href = String(author.url || `${SITE_URL}/authors/${author.slug}`);
      lines.push(`- [${markdownLabel(author.name)}](${href}): Author page.`);
    }
  }

  lines.push(
    '',
    '## Other crawlable pages',
    '',
    `- [Resources](${SITE_URL}/resources): How to follow the calendar.`,
    `- [Privacy](${SITE_URL}/privacy): Privacy policy.`,
    `- [Terms](${SITE_URL}/terms): Terms of service.`,
    `- [Sitemap](${SITE_URL}/sitemap.xml): Indexable URLs.`,
    '',
  );

  return `${lines.join('\n')}\n`;
}

function agentPromptEmbed() {
  return `<script type="application/json" id="gte-agent-prompt">${jsonForScript(AGENT_HANDOFF_PROMPT)}</script>
    <script>
      (function () {
        var node = document.getElementById('gte-agent-prompt');
        var buttons = document.querySelectorAll('[data-copy-agent-prompt]');
        if (!node || !buttons.length) return;
        var prompt = JSON.parse(node.textContent || '""');
        function copyText(text) {
          if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
          }
          return new Promise(function (resolve, reject) {
            var area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.left = '-9999px';
            document.body.appendChild(area);
            area.select();
            var ok = document.execCommand('copy');
            document.body.removeChild(area);
            if (ok) resolve();
            else reject(new Error('copy failed'));
          });
        }
        buttons.forEach(function (button) {
          button.addEventListener('click', function () {
            var statusId = button.getAttribute('data-copy-status');
            var status = statusId ? document.getElementById(statusId) : null;
            copyText(prompt).then(function () {
              if (status) status.textContent = 'Copied';
            }).catch(function () {
              if (status) status.textContent = 'Select the prompt and copy it manually.';
            });
          });
        });
      })();
    </script>`;
}

function renderForAgentsPage() {
  const chatGptUrl = agentHandoffChatGptUrl();
  const claudeUrl = agentHandoffClaudeUrl();
  const pageSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Copy a prompt for the live event catalog',
    url: FOR_AGENTS_CANONICAL_URL,
    description: AGENT_HANDOFF_DESCRIPTION,
    isPartOf: {
      '@type': 'WebSite',
      name: 'GlobalTechEvents',
      url: `${SITE_URL}/`,
    },
  };
  const whatsapp = readWhatsAppUrl();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(AGENT_HANDOFF_TITLE)}</title>
    <meta name="description" content="${escapeHtml(AGENT_HANDOFF_DESCRIPTION)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${FOR_AGENTS_CANONICAL_URL}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(AGENT_HANDOFF_TITLE)}" />
    <meta property="og:description" content="${escapeHtml(AGENT_HANDOFF_DESCRIPTION)}" />
    <meta name="twitter:title" content="${escapeHtml(AGENT_HANDOFF_TITLE)}" />
    <meta name="twitter:description" content="${escapeHtml(AGENT_HANDOFF_DESCRIPTION)}" />
    <meta property="og:url" content="${FOR_AGENTS_CANONICAL_URL}" />
    <meta property="og:site_name" content="GlobalTechEvents" />
    <script type="application/ld+json">${jsonForScript(pageSchema)}</script>
    <style>${HUB_CSS}
    </style>
  </head>
  <body>
    ${renderNav(whatsapp)}
    <main class="wrap">
      <p class="eyebrow">For agents</p>
      <h1>Copy a prompt for the live event catalog</h1>
      <p>Paste this prompt into ChatGPT, Claude, or Cursor. It tells the agent to fetch the live catalog and answer from that JSON only.</p>
      <section class="card" aria-label="Copy the agent prompt">
        <h2>Prompt</h2>
        <p>Leave the placeholder, then replace it with your question before you send the prompt.</p>
        <div class="btn-row">
          <button type="button" class="btn" data-copy-agent-prompt data-copy-status="for-agents-copy-status">Copy prompt</button>
          <a class="btn btn-secondary" href="${escapeHtml(chatGptUrl)}" target="_blank" rel="noopener noreferrer">Open in ChatGPT</a>
          <a class="btn btn-secondary" href="${escapeHtml(claudeUrl)}" target="_blank" rel="noopener noreferrer">Open in Claude</a>
          <span id="for-agents-copy-status" class="status" role="status"></span>
        </div>
        <pre class="prompt">${escapeHtml(AGENT_HANDOFF_PROMPT)}</pre>
      </section>
      <section class="card" aria-label="Public catalog">
        <h2>Public catalog</h2>
        <p>Public. No API key.</p>
        <ul class="links">
          <li><a href="${escapeHtml(EVENTS_API_URL)}">${escapeHtml(EVENTS_API_URL)}</a></li>
          <li><a href="${escapeHtml(LLMS_TXT_URL)}">/llms.txt</a> — ${escapeHtml(LLMS_TXT_URL)}</li>
        </ul>
      </section>
      <footer>
        <a href="/events">Events directory</a>
        ·
        <a href="/privacy">Privacy</a>
        ·
        <a href="/terms">Terms</a>
      </footer>
    </main>
    ${agentPromptEmbed()}
  </body>
</html>`;
}

function assertForAgentsHtml(html) {
  assertEnglish('public/for-agents/index.html', html);
  if (!/<h1>Copy a prompt for the live event catalog<\/h1>/.test(html)) {
    throw new Error('For-agents shell is missing its unique H1.');
  }
  if (/The \d{4} global tech events calendar — subscribe once/.test(html)) {
    throw new Error('For-agents shell still contains the homepage H1.');
  }
  if (!html.includes('>Copy prompt<')) {
    throw new Error('For-agents shell is missing the Copy prompt control.');
  }
  if (!html.includes(EVENTS_API_URL) || !html.includes('Public. No API key.')) {
    throw new Error('For-agents shell must show the public catalog URL and that no API key is required.');
  }
  if (!html.includes('href="/llms.txt"') && !html.includes(LLMS_TXT_URL)) {
    throw new Error('For-agents shell is missing /llms.txt.');
  }
  if (!html.includes('https://chatgpt.com/?q=') || !html.includes('https://claude.ai/new?q=')) {
    throw new Error('For-agents shell is missing ChatGPT or Claude deep links.');
  }
  const match = html.match(/<script type="application\/json" id="gte-agent-prompt">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('For-agents shell is missing the prompt payload.');
  const parsed = JSON.parse(match[1]);
  if (parsed !== AGENT_HANDOFF_PROMPT) {
    throw new Error('For-agents prompt payload does not match the canonical prompt.');
  }
}

function ensureForAgentsInSitemap() {
  const sitemapPath = path.join(PUBLIC_DIR, 'sitemap.xml');
  if (!fs.existsSync(sitemapPath)) return;
  let xml = fs.readFileSync(sitemapPath, 'utf8');
  const loc = FOR_AGENTS_CANONICAL_URL;
  if (xml.includes(`<loc>${loc}</loc>`)) return;
  const today = new Date().toISOString().slice(0, 10);
  const block = `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.3</priority>\n  </url>\n`;
  xml = xml.replace('</urlset>', `${block}</urlset>`);
  fs.writeFileSync(sitemapPath, xml);
}

export function writeHubStaticPages() {
  const events = loadEventPages();
  const now = Date.now();
  const groups = groupEventGuides(events, now);
  const guides = liveGuides(loadGuides());
  const home = renderHomeShell(guides, events, now);
  if (!home.includes('href="/for-agents"')) {
    throw new Error('Home shell is missing the /for-agents link.');
  }
  fs.mkdirSync(EVENTS_DIR, { recursive: true });

  const eventsHtml = renderEventsHub(groups, guides, now);
  assertEnglish('public/events/index.html', eventsHtml);
  if (!/<h1>[^<]+<\/h1>/.test(eventsHtml)) {
    throw new Error('Events hub shell is missing a text H1.');
  }
  if (!eventsHtml.includes('href="/guides/best-ai-conferences-2026"') && guides.some((guide) => guide.slug === 'best-ai-conferences-2026')) {
    throw new Error('Events hub is missing the live Best AI conferences 2026 link.');
  }
  fs.writeFileSync(path.join(EVENTS_DIR, 'index.html'), eventsHtml);
  if (!eventsHtml.includes('>Copy prompt<') || !eventsHtml.includes('href="/for-agents"')) {
    throw new Error('Events hub is missing the agent handoff callout.');
  }

  const forAgentsDir = path.join(PUBLIC_DIR, 'for-agents');
  fs.mkdirSync(forAgentsDir, { recursive: true });
  const forAgentsHtml = renderForAgentsPage();
  assertForAgentsHtml(forAgentsHtml);
  fs.writeFileSync(path.join(forAgentsDir, 'index.html'), forAgentsHtml);

  upsertHomeShell(home);
  writeSpaRouteShells();

  const llms = renderLlmsTxt(groups, guides);
  assertEnglish('public/llms.txt', llms);
  if (!llms.includes(`${SITE_URL}/events`) || !llms.includes(`${SITE_URL}/guides`)) {
    throw new Error('llms.txt is missing hub links.');
  }
  if (guides.some((guide) => guide.slug === 'best-ai-conferences-2026') && !llms.includes(`${SITE_URL}/guides/best-ai-conferences-2026`)) {
    throw new Error('llms.txt is missing the live Best AI conferences 2026 URL.');
  }
  if (!llms.includes(`${SITE_URL}/api/events`)) {
    throw new Error('llms.txt is missing the live GET /api/events catalog.');
  }
  if (!llms.includes(`${SITE_URL}/for-agents`)) {
    throw new Error('llms.txt is missing the human handoff page at /for-agents.');
  }
  if (/agent feed is not published|not available yet|feed\.xml|agent-feed/i.test(llms)) {
    throw new Error('llms.txt still describes the catalog as unpublished or invents a feed URL.');
  }
  fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llms);
  ensureForAgentsInSitemap();

  console.log(
    `Hub shells: home + /events (${events.length} event links, ${guides.length} live guides), /for-agents, and public/llms.txt`,
  );
}
