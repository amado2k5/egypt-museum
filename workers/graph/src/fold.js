// The form of a label that the search compares: lower case, no diacritics, every other sign as one space.
// The projection (tools/graph/project.ts) stores this form in the node property `key`. The Worker folds the text of
// a visitor in the same way. One function serves both, so the two forms cannot differ.

const MARKS = /\p{M}+/gu;
// Apostrophes and the signs that transliteration uses for ayn and hamza. They are removed, not made a space:
// "Sa'd" and "Saʿd" both become "sad".
const QUOTES = /['\u0060\u00b4\u2018\u2019\u02bb\u02bc\u02be\u02bf]/g;
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;

/**
 * Folds a label or a search text. "Ḥatshepsut" gives "hatshepsut"; "Al-Azhar Mosque" gives "al azhar mosque".
 * @param {unknown} text
 * @returns {string}
 */
export function foldLabel(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(MARKS, '')
    .replace(QUOTES, '')
    .toLowerCase()
    .replace(NOT_LETTER_OR_DIGIT, ' ')
    .trim()
    .normalize('NFC');
}
