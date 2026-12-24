export function telHref(phone) {
  const raw = String(phone ?? '').trim();
  return raw ? `tel:${raw}` : null;
}

export function mailHref(email) {
  const raw = String(email ?? '').trim();
  return raw ? `mailto:${raw}` : null;
}

export function telegramHref(username) {
  const raw = String(username ?? '')
    .trim()
    .replace(/^@/, '');
  return raw ? `https://t.me/${encodeURIComponent(raw)}` : null;
}

export function externalHref(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}
