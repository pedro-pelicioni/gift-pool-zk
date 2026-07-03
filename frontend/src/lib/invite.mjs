// Resolve a guest's invite code against the app config into a ready-to-prove
// invite. The secret is derived from the code in the browser; the Merkle path is
// read from the public config (safe commitments). No secret ever ships in config.
import { secretFromCode, indexFromCode } from "./invite-code.mjs";

/**
 * @returns { index, name, secret, pathElements, pathIndices } — the shape
 *   prove.mjs / contributeAnonymously consume. Throws on a malformed / out-of-range
 *   code. A code with a valid index but wrong secret resolves here, but the proof
 *   won't match the pool root (surfaced downstream as "code doesn't match").
 */
export async function resolveInvite(config, code) {
  const trimmed = String(code || "").trim();
  if (!trimmed) throw new Error("Enter your invite code.");

  // Demo shortcut: a bare number N (1..count) maps to that guest's published
  // demoCode, so judges can try the flow without a private link.
  if (/^\d+$/.test(trimmed)) {
    const entry = config.invites[Number(trimmed) - 1];
    if (!entry?.demoCode) {
      throw new Error(`For the demo, enter a number from 1 to ${config.invites.length}.`);
    }
    return resolveInvite(config, entry.demoCode);
  }

  const index = indexFromCode(trimmed);
  const entry = config.invites[index];
  if (!entry) throw new Error("That invite code isn't valid for this pool.");
  const secret = await secretFromCode(trimmed);
  return {
    index,
    name: entry.name,
    secret,
    pathElements: entry.pathElements,
    pathIndices: entry.pathIndices,
  };
}
