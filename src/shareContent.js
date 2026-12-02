export async function shareBoliContent({ title = 'BOLI', text = '', url }) {
  if (!url) throw new Error('This BOLI link is unavailable.');
  const payload = { title, text, url };
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return { shared: true, copied: false, cancelled: false };
    } catch (error) {
      if (error?.name === 'AbortError') return { shared: false, copied: false, cancelled: true };
    }
  }
  let copied = false;
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      copied = true;
    }
  } catch { /* Try the legacy clipboard path below. */ }
  if (!copied) {
    const field = document.createElement('textarea');
    field.value = url;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    field.style.top = '0';
    document.body.appendChild(field);
    field.focus();
    field.select();
    try { copied = document.execCommand('copy'); } catch { copied = false; }
    field.remove();
  }
  if (!copied) throw new Error('Sharing is not available in this browser. Copy the page link from your browser address bar.');
  return { shared: false, copied: true, cancelled: false };
}
