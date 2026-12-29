import fs from 'node:fs';
import path from 'node:path';
import { WHATSAPP_GROUP_URL } from '../src/config/constants.ts';
import { renderEventGuideDocument } from './event-guide-html.ts';

const policy = "default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'none'";

// Work on the output tree only. Vite copies public/ HTML without transformIndexHtml.
function isolateHtml(source, file) {
  // Static documents don't mount React. Keep their real local destinations
  // usable without an external script, even if preview-guard.js is unavailable.
  const forms = '<a href="/events#submit-event-form">Submit Event</a> <a href="/events#newsletter-form">Join Newsletter</a>';
  if (/^events\/[^/]+\/index\.html$/.test(file)) {
    source = source.replace('<nav class="footer-nav" aria-label="Footer">', '$&' + forms);
  } else if (/^(?:events|guides(?:\/[^/]+)?|for-agents)\/index\.html$/.test(file)) {
    source = source.replace('</nav>', forms + '</nav>');
  }
  const html = source
    .replace(/href="\/">(View Calendar|Calendar|Event calendar)<\/a>/g, 'href="/#calendar">View Calendar</a>')
    .replace(/<link\b[^>]*(?:preconnect|dns-prefetch|fonts\.(?:googleapis|gstatic)\.com)[^>]*>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, tag => tag.includes('/api/track-') ? '' : tag)
    .replace(/<a\b[^>]*>/gi, tag => tag.replace(/href="(?:[a-z][a-z0-9+.-]*:|\/\/|\/api\/)[^"]*"/i,
      'role="button" tabindex="0" title="Disabled in isolated preview" data-preview-blocked'))
    .replace(/<button\b[^>]*data-download-ics[^>]*>/gi, tag => tag.replace('<button', '<button data-preview-blocked'))
    .replace(/<head>/i, `<head>
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta http-equiv="x-dns-prefetch-control" content="off">
    <script>
      document.addEventListener('click', function(e) {
        if (!e.target.closest('[data-preview-blocked]') || document.getElementById('root')) return;
        e.preventDefault();
        const note = document.createElement('div');
        note.setAttribute('role', 'status');
        note.id = 'preview-notice';
        note.style.cssText = 'position:fixed;bottom:16px;left:5%;right:5%;z-index:9999;background:white;color:black;padding:12px;text-align:center';
        note.textContent = 'Isolated preview · External links and downloads are disabled.';
        document.getElementById('preview-notice')?.remove();
        document.body.append(note);
        setTimeout(() => note.remove(), 3500);
      });
    </script>
    <script async src="/preview-guard.js"></script>`);
  if (!html.includes('/preview-guard.js') || /fonts\.(?:googleapis|gstatic)\.com|\/api\/track-|\/insights\/script|<script[^>]+src="https?:/i.test(html)) {
    throw new Error('Cannot isolate preview document');
  }
  return html;
}

export function isolatedPreviewPlugin() {
  return {
    name: 'gte-isolated-preview',
    apply: 'build',
    enforce: 'pre',
    transform(_, id) {
      if (id.endsWith('/src/api/leadForms.ts')) {
        return `export const submitNewsletterSignup = async () => { throw Error('Isolated preview: submissions disabled.'); };
          export const submitEventSubmission = submitNewsletterSignup;`;
      }
      if (!id.endsWith('/src/utils/analytics.ts')) return;
      // Eliminate the page-view fetch and all analytics imports in this bundle only.
      return ['createEventSlug', 'trackAddToCalendar', 'trackCustomEvent', 'trackLandingPageView', 'trackOutboundClick']
        .map(name => `export const ${name} = () => {};`).join('\n');
    },
    writeBundle({ dir }) {
      if (path.resolve(dir) !== path.resolve('dist-preview')) throw new Error('Unexpected preview output directory');
      fs.copyFileSync('scripts/preview-guard.js', path.join(dir, 'preview-guard.js'));
      // Preview skips upstream sync. Render the saved catalog into the output
      // tree so it cannot inherit obsolete calendar markup from public/.
      const pages = JSON.parse(fs.readFileSync('src/data/generatedSEOEventPages.json', 'utf8'));
      for (const page of pages) {
        const target = path.join(dir, 'events', page.slug);
        fs.mkdirSync(target, { recursive: true });
        fs.writeFileSync(path.join(target, 'index.html'), renderEventGuideDocument(page, WHATSAPP_GROUP_URL));
      }
      const files = fs.readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.html'));
      for (const file of files) {
        const target = path.join(dir, file);
        fs.writeFileSync(target, isolateHtml(fs.readFileSync(target, 'utf8'), file));
      }
      console.log(`Isolated preview: guarded ${files.length} HTML files in dist-preview`);
    },
  };
}
