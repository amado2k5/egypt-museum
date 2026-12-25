// The families of packs. A family is a group of pictures that is packed on its own, so that two helpers can make
// pictures at the same time and their packs never get the same number. Each family has its own prefix for the
// names of its packs and its own files in the index; `packs.json` lists the packs of every family.
// Pure functions: no file access.

export type Family = {
  name: string;
  /** The packs are `<prefix>-0001.tar`, `<prefix>-0002.tar`, … */
  prefix: string;
  /** The files of the index are `files-<tag>00.jsonl`, `files-<tag>01.jsonl`, … */
  tag: string;
  /** The first part of the keys of the family (`description/1267830-960.avif`). */
  folders: string[];
};

/** The family of every key that no other family names. */
export const MAIN: Family = { name: 'main', prefix: 'pack', tag: '', folders: [] };
export const FAMILIES: Family[] = [
  MAIN,
  { name: 'plates', prefix: 'plates', tag: 'plates', folders: ['description'] },
  // Films, sounds and the 3D scans: a film changes its key when it changes, so these packs are never written again.
  { name: 'av', prefix: 'av', tag: 'av', folders: ['film', 'sound', 'petrie'] },
  { name: 'later', prefix: 'later', tag: 'later', folders: ['later'] },
  // The preview cards of all pictures (tools/media/share.ts).
  { name: 'share', prefix: 'share', tag: 'share', folders: ['share'] },
];

export function familyOfKey(key: string): Family {
  const folder = key.slice(0, key.indexOf('/'));
  return FAMILIES.find((f) => f.folders.includes(folder)) ?? MAIN;
}

export function familyOfPack(pack: string): Family | undefined {
  return FAMILIES.find((f) => new RegExp(`^${f.prefix}-\\d{4,}\\.tar$`).test(pack));
}

export function familyNamed(name: string): Family {
  const f = FAMILIES.find((x) => x.name === name);
  if (!f) throw new Error(`There is no family of packs "${name}". Known: ${FAMILIES.map((x) => x.name).join(', ')}`);
  return f;
}

/** The family of a file of the index, or undefined when the name is not one of an index file. */
export function familyOfIndexFile(file: string): Family | undefined {
  return FAMILIES.find((f) => new RegExp(`^files-${f.tag}\\d+\\.jsonl$`).test(file));
}
