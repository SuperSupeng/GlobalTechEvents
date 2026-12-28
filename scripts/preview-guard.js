// Loaded synchronously before the app on each isolated preview document.
(() => {
  let timer;
  function notice(event) {
    event?.preventDefault();
    event?.stopImmediatePropagation();
    let message = document.getElementById('preview-notice');
    if (!message) {
      message = document.createElement('div');
      message.id = 'preview-notice';
      message.setAttribute('role', 'status');
      message.style.cssText = 'position:fixed;z-index:9999;bottom:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:90vw;box-sizing:border-box;padding:12px 20px;background:#fff4e6;color:#361504;font:14px/1.4 system-ui;border-radius:12px;pointer-events:none';
      document.body.append(message);
    }
    message.textContent = 'Isolated preview · External links and submissions are disabled.';
    clearTimeout(timer);
    timer = setTimeout(() => message.remove(), 3500);
    return null;
  }

  function isolate(link) {
    if (!link.hasAttribute('href')) return;
    const url = new URL(link.href, location.href);
    if (url.origin === location.origin && url.protocol === location.protocol && !/^\/(api|_vercel)(\/|$)/.test(url.pathname)) return;
    link.removeAttribute('href');
    link.setAttribute('role', 'link');
    link.tabIndex = 0;
    link.dataset.previewBlocked = '';
  }

  // Also disarm newly mounted React links, including context-menu and middle clicks.
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes' && change.target.matches('a')) isolate(change.target);
      for (const node of change.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches('a')) isolate(node);
        node.querySelectorAll('a[href]').forEach(isolate);
      }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ['href'] });

  for (const type of ['click', 'auxclick', 'keydown']) {
    document.addEventListener(type, event => {
      if (type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest('a');
      if (link) isolate(link);
      if (event.target.closest('[data-preview-blocked], [data-track-event="add_to_calendar"], [data-download-ics], form button[type="submit"]')) notice(event);
    }, true);
  }
  document.addEventListener('submit', notice, true);
  window.open = () => notice();
})();
