export const isIsolatedPreview = import.meta.env?.VITE_GTE_ISOLATED_PREVIEW === '1';

// The React app must be safe even when the separate static-page guard is missing.
export function previewNotice() {
  let message = document.getElementById('preview-notice');
  if (!message) {
    message = document.createElement('div');
    message.id = 'preview-notice';
    message.setAttribute('role', 'status');
    message.style.cssText = 'position:fixed;z-index:9999;bottom:16px;left:5%;right:5%;padding:12px;background:#fff4e6;color:#361504;text-align:center;border-radius:12px;pointer-events:none';
    document.body.append(message);
    setTimeout(() => message?.remove(), 3500);
  }
  message.textContent = 'Isolated preview · External links, downloads and submissions are disabled.';
}

export function isPreviewDestination(href: string) {
  try {
    const url = new URL(href, window.location.href);
    return url.origin === location.origin && url.protocol === location.protocol
      && !/^\/(api|_vercel)(\/|$)/i.test(decodeURIComponent(url.pathname));
  } catch {
    return false;
  }
}
