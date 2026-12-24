// Structural similarity (SSIM) of two pictures of the same size, on luma, in 8 × 8 windows with a step of 4.
// Wang, Bovik, Sheikh and Simoncelli, "Image quality assessment: from error visibility to structural similarity",
// IEEE Transactions on Image Processing 13 (2004). 1 means identical.

/** Luma (BT.601) of interleaved 8-bit pixels with `channels` channels (3 or 4; 1 is returned as it is). */
export function luma(data: Uint8Array, channels: number): Float32Array {
  const n = Math.floor(data.length / channels);
  const out = new Float32Array(n);
  if (channels === 1) { for (let i = 0; i < n; i++) out[i] = data[i]; return out; }
  for (let i = 0, p = 0; i < n; i++, p += channels) out[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  return out;
}

export function ssim(a: Float32Array, b: Float32Array, width: number, height: number): number {
  if (a.length !== b.length || a.length !== width * height) throw new Error('ssim: the two pictures differ in size');
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const W = Math.min(8, width, height);
  const STEP = Math.max(1, W >> 1);
  let total = 0;
  let count = 0;
  for (let y = 0; y + W <= height; y += STEP) {
    for (let x = 0; x + W <= width; x += STEP) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let j = 0; j < W; j++) {
        let p = (y + j) * width + x;
        for (let i = 0; i < W; i++, p++) {
          const va = a[p], vb = b[p];
          sa += va; sb += vb; saa += va * va; sbb += vb * vb; sab += va * vb;
        }
      }
      const n = W * W;
      const ma = sa / n, mb = sb / n;
      const va = saa / n - ma * ma, vb = sbb / n - mb * mb, cov = sab / n - ma * mb;
      total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      count++;
    }
  }
  return count ? total / count : 1;
}
