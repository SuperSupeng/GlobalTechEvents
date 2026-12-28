// Used only by the isolated build. Sanitize intrinsic elements before React
// creates them, including links in guides, legal pages and future components.
import { jsx as render } from 'react/jsx-runtime';
import { isPreviewDestination, previewNotice } from './preview';
export { Fragment } from 'react/jsx-runtime';

export function jsx(type: React.ElementType, props: Record<string, unknown>, key?: React.Key) {
  if (type === 'a' && (props.download != null || !isPreviewDestination(String(props.href)))) {
    return render('a', {
      children: props.children, className: props.className, role: 'button', tabIndex: 0,
      'data-preview-blocked': true, title: 'Disabled in isolated preview',
      onClick: previewNotice,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); previewNotice(); }
      },
    }, key);
  }
  if (type === 'form') {
    return render('form', {
      children: props.children, className: props.className, noValidate: true,
      onSubmit: (e: React.FormEvent) => { e.preventDefault(); previewNotice(); },
    }, key);
  }
  if (type === 'button' && (props.type === 'submit' || props['data-download-ics'])) {
    return render('button', { ...props, type: 'button', 'data-preview-blocked': true, onClick: previewNotice }, key);
  }
  return render(type, props, key);
}

export { jsx as jsxs };
