// Reveal commitment, byte-identical to the contract's `reveal_commitment`:
//   reveal_c = sha256( secret(32B BE) || message-utf8 )
// NO amount by design: signing your gift must never expose what you gave (and
// the amount would otherwise travel in the public reveal-tx args). Uses
// WebCrypto's subtle.digest, a global in both browsers and Node 18+.
import { beBytes, concatBytes } from "./bytes.mjs";

export async function revealCommitment(secretDec, message) {
  const secret = beBytes(secretDec, 32);
  const msg = new TextEncoder().encode(message ?? "");
  const pre = concatBytes([secret, msg]);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", pre);
  return new Uint8Array(digest);
}
