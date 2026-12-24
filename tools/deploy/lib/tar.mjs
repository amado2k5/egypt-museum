// Reads the list of members of a plain tar file (a media pack) without unpacking it: for each regular file, its
// name, and where its bytes are in the tar. The publisher then uploads a member straight from the tar.
// It understands the old ustar header, the long names of GNU tar (type L) and the extended headers of pax
// (type x), which are what the common tar tools write. A damaged header stops the reading.
import { open } from 'node:fs/promises';

const BLOCK = 512;
const text = (bytes) => {
  const end = bytes.indexOf(0);
  return Buffer.from(end < 0 ? bytes : bytes.subarray(0, end)).toString('utf8');
};

/** A number field of a tar header: octal digits, or (for a very large file) a binary number with the top bit set. */
function numberOf(field) {
  if (field[0] & 0x80) {
    let n = 0n;
    for (let i = 1; i < field.length; i++) n = (n << 8n) | BigInt(field[i]);
    return Number(n);
  }
  const digits = text(field).trim();
  return digits === '' ? 0 : parseInt(digits, 8);
}

/** The sum that a header carries of itself: every byte, with the eight bytes of the sum counted as spaces. */
function checksumOf(header) {
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : header[i];
  return sum;
}

/** The records of a pax extended header: "<length> <key>=<value>\n", one after the other. */
function paxRecords(bytes) {
  const records = {};
  let at = 0;
  while (at < bytes.length) {
    const space = bytes.indexOf(32, at);
    if (space < 0) break;
    const length = Number(Buffer.from(bytes.subarray(at, space)).toString('ascii'));
    if (!Number.isInteger(length) || length <= 0) break;
    const record = Buffer.from(bytes.subarray(space + 1, at + length - 1)).toString('utf8');
    const equals = record.indexOf('=');
    if (equals > 0) records[record.slice(0, equals)] = record.slice(equals + 1);
    at += length;
  }
  return records;
}

/**
 * The regular files of a tar: a Map of name to { offset, size }, where `offset` is the place of the file's first
 * byte in the tar. A leading "./" of a name is dropped. When a name comes twice, the later member wins, as in tar.
 */
export async function readTarIndex(file) {
  const handle = await open(file, 'r');
  try {
    const { size: total } = await handle.stat();
    const members = new Map();
    const header = Buffer.alloc(BLOCK);
    let at = 0;
    let longName = null;
    let pax = {};
    const readData = async (offset, length) => {
      const data = Buffer.alloc(length);
      const { bytesRead } = await handle.read(data, 0, length, offset);
      if (bytesRead !== length) throw new Error(`${file}: the tar ends inside a member`);
      return data;
    };
    while (at + BLOCK <= total) {
      const { bytesRead } = await handle.read(header, 0, BLOCK, at);
      if (bytesRead !== BLOCK) throw new Error(`${file}: the tar ends inside a header`);
      // A block of zeros ends the tar.
      if (header.every((b) => b === 0)) break;
      if (numberOf(header.subarray(148, 156)) !== checksumOf(header)) throw new Error(`${file}: the header at byte ${at} is damaged (its checksum is wrong)`);
      const type = String.fromCharCode(header[156] || 48);
      let size = numberOf(header.subarray(124, 136));
      const dataAt = at + BLOCK;
      if (dataAt + size > total) throw new Error(`${file}: the member at byte ${at} is longer than the tar`);
      if (type === 'L') longName = text(await readData(dataAt, size));
      else if (type === 'x') pax = paxRecords(await readData(dataAt, size));
      else if (type === 'g') { /* a global pax header: nothing in it names a member */ } else {
        const prefix = text(header.subarray(257, 262)) === 'ustar' ? text(header.subarray(345, 500)) : '';
        let name = pax.path ?? longName ?? (prefix ? `${prefix}/${text(header.subarray(0, 100))}` : text(header.subarray(0, 100)));
        if (pax.size !== undefined) size = Number(pax.size);
        while (name.startsWith('./')) name = name.slice(2);
        if (type === '0' || type === '7') members.set(name, { offset: dataAt, size });
        longName = null;
        pax = {};
      }
      at = dataAt + Math.ceil(size / BLOCK) * BLOCK;
    }
    return members;
  } finally {
    await handle.close();
  }
}
