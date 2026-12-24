// Reading the parameters of a request. Everything a visitor sends is checked here against a closed form before any
// of it goes on, and it reaches a statement only as a parameter value. A text that fails its check is a 400 answer
// that names the parameter. A number outside its range is moved to the nearest end of the range.
import { foldLabel } from './fold.js';

export class BadRequest extends Error {
  constructor(message, param) {
    super(message);
    this.status = 400;
    this.param = param;
  }
}
export class NotFound extends Error {
  constructor(message) {
    super(message);
    this.status = 404;
  }
}

/** The form of a record id: a class, a slash, a slug. */
export const ID = /^[a-z]+\/[a-z0-9-]{1,96}$/;

/** A record id, for example `person/hatshepsut`. */
export function recordId(value, param) {
  const v = typeof value === 'string' ? value : '';
  if (!v) throw new BadRequest(`"${param}" is required: a record id such as person/hatshepsut.`, param);
  if (!ID.test(v)) throw new BadRequest(`"${param}" must be a record id of the form class/slug.`, param);
  return v;
}

/** A whole number moved into [min, max]. `fallback` when the value is absent or is not a whole number. */
export function clamp(value, min, max, fallback) {
  if (typeof value !== 'string' || !/^-?\d{1,9}$/.test(value.trim())) return fallback;
  return Math.min(max, Math.max(min, Number(value.trim())));
}

/** One of a closed list of words. */
export function oneOf(value, param, allowed, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !allowed.includes(value)) throw new BadRequest(`"${param}" must be one of: ${allowed.join(', ')}.`, param);
  return value;
}

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 80;

/** The text of a search, folded as the stored labels are folded: lower case, no diacritics, single spaces. */
export function searchText(value, param) {
  const raw = typeof value === 'string' ? value : '';
  if (raw.length > 200) throw new BadRequest(`"${param}" is too long.`, param);
  const q = foldLabel(raw).slice(0, SEARCH_MAX).trim();
  if (q.length < SEARCH_MIN) throw new BadRequest(`"${param}" needs at least ${SEARCH_MIN} letters or digits.`, param);
  return q;
}
