// Small byte helpers shared across the crypto layer. Uint8Array everywhere so
// the same code runs in Node and the browser.

/** BigInt/decimal-string -> big-endian Uint8Array of length n. */
export function beBytes(dec, n) {
  let hex = BigInt(dec).toString(16);
  if (hex.length > n * 2) throw new Error(`overflow: ${dec} > ${n} bytes`);
  hex = hex.padStart(n * 2, "0");
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function concatBytes(arrays) {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

export function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
