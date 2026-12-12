/** Small validation helpers shared by the API routes. */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function text(value, max = 255) {
  const out = String(value ?? '').trim();
  return out.length > max ? out.slice(0, max) : out;
}

export function optionalText(value, max = 255) {
  const out = text(value, max);
  return out || null;
}

export function isEmail(value) {
  return value.length <= 254 && EMAIL_RE.test(value);
}

/** Returns a French error message, or null when the password is strong enough. */
export function passwordIssue(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Le mot de passe doit contenir au moins 8 caractères';
  }
  if (password.length > 200) {
    return 'Le mot de passe est trop long (200 caractères maximum)';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Le mot de passe doit contenir au moins une majuscule';
  }
  if (!/[a-z]/.test(password)) {
    return 'Le mot de passe doit contenir au moins une minuscule';
  }
  if (!/[0-9]/.test(password)) {
    return 'Le mot de passe doit contenir au moins un chiffre';
  }
  return null;
}

export function numberOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

export function inRange(value, min, max) {
  return typeof value === 'number' && value >= min && value <= max;
}

export function idOrNull(value) {
  const n = numberOrNull(value);
  return n === null || Number.isNaN(n) ? null : Math.trunc(n);
}

/** Splits a comma separated tag list, trims, deduplicates and caps lengths. */
export function tagList(input, maxTags = 20, maxLength = 40) {
  if (!input) return [];
  const list = Array.isArray(input) ? input : String(input).split(',');
  return [...new Set(list.map((t) => text(t, maxLength)).filter(Boolean))].slice(0, maxTags);
}
