// Writes a tar file in the plain "ustar" form, the same bytes on every run: no times, no owner names, the
// files in the order given. So the SHA-256 of a pack depends only on its files.

/** The 512-byte header of one regular file. */
export function tarHeader(name: string, size: number): Buffer {
  const bytes = Buffer.from(name, 'utf8');
  if (bytes.length > 100) throw new Error(`The name ${name} is longer than 100 bytes`);
  if (!Number.isInteger(size) || size < 0 || size > 0o77777777777) throw new Error(`The size of ${name} does not fit a tar header`);
  const h = Buffer.alloc(512);
  bytes.copy(h, 0);
  h.write('0000644\0', 100, 'ascii'); // mode
  h.write('0000000\0', 108, 'ascii'); // owner id
  h.write('0000000\0', 116, 'ascii'); // group id
  h.write(size.toString(8).padStart(11, '0') + '\0', 124, 'ascii');
  h.write('00000000000\0', 136, 'ascii'); // time of change: none
  h.write('        ', 148, 'ascii'); // the checksum field counts as spaces while the sum is made
  h.write('0', 156, 'ascii'); // a regular file
  h.write('ustar\0' + '00', 257, 'ascii');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return h;
}

/** The zero bytes that fill the data of a file up to a full block of 512. */
export function tarPadding(size: number): Buffer {
  return Buffer.alloc((512 - (size % 512)) % 512);
}

/** The end mark of a tar file: two blocks of zero bytes. */
export const TAR_END = Buffer.alloc(1024);
