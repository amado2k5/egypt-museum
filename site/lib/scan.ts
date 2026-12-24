// The address of a page of a scanned book in the reader of the Internet Archive. `tools/cite/citelib.py`
// (`leaf_address`) makes the same address for the markers in prose. Design: docs/engineering/10, section 1.

/** One volume of a source record (`x.vols`): `ia` is the item, `file` the PDF when the item has several. */
export type ScanVolume = { v: string; ia?: string; file?: string };

/** The volume and the page of a locator such as "v.2 p.100", or null. The page is the page of the scan, from 1. */
export function volumeAndPage(loc: string | undefined): { v: string; page: number } | null {
  const m = /^v\.(\S+) p\.(\d+)$/.exec(loc ?? '');
  return m ? { v: m[1], page: Number(m[2]) } : null;
}

/** The reader counts leaves from 0, so page 100 is n99. Undefined when the record cannot name the file of the page. */
export function scanAddress(vols: ScanVolume[] | undefined, loc: string | undefined): string | undefined {
  const at = volumeAndPage(loc);
  const vol = at && vols?.find((x) => x.v === at.v);
  if (!at || !vol?.ia || at.page < 1) return undefined;
  const alone = vols!.filter((x) => x.ia === vol.ia).length === 1;
  if (!alone && !vol.file) return undefined;
  return `https://archive.org/details/${vol.ia}${vol.file ? `/${encodeURIComponent(vol.file)}` : ''}/page/n${at.page - 1}`;
}
