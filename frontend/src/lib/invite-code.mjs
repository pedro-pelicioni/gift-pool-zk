// Invite-code onboarding, shared by the frontend (browser) AND the deploy script
// (Node, via a relative import). Environment-agnostic: Web Crypto only, NO Poseidon
// and NO ffjavascript, so it bundles cleanly in the browser.
//
// Production guest model: a guest joins with a private invite code "<index>.<hex>".
// The secret is derived from the whole code by a domain-separated SHA-256 reduced
// into the BLS12-381 scalar field, and is NEVER published, only the guest's code
// yields it. What ships in the public app config is the Merkle path (public
// commitments) per index, never a secret and never a nullifier (a published
// nullifier would deanonymize the giver once it appears on-chain).

// BLS12-381 scalar field order == circom -p bls12381 / poseidon-bls Fr.
export const FR_ORDER =
  0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000001n;

const enc = new TextEncoder();

async function sha256ToBig(str) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(str));
  let x = 0n;
  for (const b of new Uint8Array(digest)) x = (x << 8n) | BigInt(b);
  return x;
}

/**
 * The guest secret (canonical Fr element, decimal string) derived from an invite
 * code. Domain-tagged so nothing else derived from the code collides with it, and
 * so that no published value ever reveals it.
 */
export async function secretFromCode(code) {
  const x = await sha256ToBig("giftpoolzk:secret:v1|" + String(code));
  return (x % FR_ORDER).toString();
}

/** The guest's leaf index is the "<index>." prefix of the code. */
export function indexFromCode(code) {
  const s = String(code).trim();
  const dot = s.indexOf(".");
  const idx = Number.parseInt(dot >= 0 ? s.slice(0, dot) : s, 10);
  if (!Number.isInteger(idx) || idx < 0) throw new Error("Invalid invite code.");
  return idx;
}

/** Generate a fresh invite code "<index>.<32 hex>" for a guest index. */
export function makeCode(index) {
  const r = new Uint8Array(16);
  crypto.getRandomValues(r);
  const hex = [...r].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${index}.${hex}`;
}
