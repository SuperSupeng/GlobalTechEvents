import fs from 'node:fs';
import path from 'node:path';

const policy = "default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'none'";

// Work on the output tree only. Vite copies public/ HTML without transformIndexHtml.
function isolateHtml(source) {
  const html = source
    .replace(/<link\b[^>]*(?:preconnect|dns-prefetch|fonts\.(?:googleapis|gstatic)\.com)[^>]*>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, tag => tag.includes('/api/track-') ? '' : tag)
    .replace(/<a\b[^>]*>/gi, tag => tag.replace(/href="(?:[a-z][a-z0-9+.-]*:|\/\/|\/api\/)[^"]*"/i,
      'role="link" tabindex="0" data-preview-blocked'))
    .replace(/<head>/i, `<head>
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta http-equiv="x-dns-prefetch-control" content="off">
    <script src="/preview-guard.js"></script>`);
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
      const files = fs.readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.html'));
      for (const file of files) {
        const target = path.join(dir, file);
        fs.writeFileSync(target, isolateHtml(fs.readFileSync(target, 'utf8')));
      }
      console.log(`Isolated preview: guarded ${files.length} HTML files in dist-preview`);
    },
  };
}
