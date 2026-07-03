// Prove a valid blind derangement and verify it off-chain, then check soundness:
// a fixed point (sigma[i] == i) and a non-permutation must both fail to prove.
//
// Run: node scripts/prove-derangement.mjs
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import * as snarkjs from "snarkjs";
import { buildHasher } from "../lib/tree.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = resolve(__dirname, "../build/derangement");
const WASM = `${BUILD}/derangement_js/derangement.wasm`;
const ZKEY = `${BUILD}/derangement_final.zkey`;
const VKEY = JSON.parse((await import("fs")).readFileSync(`${BUILD}/verification_key.json`, "utf8"));

const N = 8;
const BLINDINGS = [1001n, 1002n, 1003n, 1004n, 1005n, 1006n, 1007n, 1008n];

function invert(sigma) {
  const inv = new Array(sigma.length);
  sigma.forEach((v, i) => (inv[v] = i));
  return inv;
}

async function buildInput(sigma, hasher) {
  const sigmaInv = invert(sigma);
  const commit = sigma.map((s, i) => hasher.hash2(BigInt(s), BLINDINGS[i]));
  const input = {
    sigma: sigma.map(String),
    sigmaInv: sigmaInv.map((v) => String(v ?? 0)),
    r: BLINDINGS.map(String),
  };
  return { input, commit };
}

async function tryProve(sigma, hasher) {
  const { input, commit } = await buildInput(sigma, hasher);
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM, ZKEY);
  const ok = await snarkjs.groth16.verify(VKEY, publicSignals, proof);
  const commitMatch = commit.every((c, i) => publicSignals[i] === c.toString());
  return { ok, commitMatch };
}

async function main() {
  const hasher = await buildHasher();

  // Happy path: a cyclic shift is a derangement (no fixed point).
  const good = [1, 2, 3, 4, 5, 6, 7, 0];
  const { ok, commitMatch } = await tryProve(good, hasher);
  console.log(`valid derangement -> verifies: ${ok}, commitments match: ${commitMatch}`);
  if (!ok || !commitMatch) throw new Error("valid derangement failed to verify");

  // Soundness 1: a fixed point (sigma[0] == 0) must fail to prove.
  let fixedPointRejected = false;
  try {
    await tryProve([0, 2, 3, 4, 5, 6, 7, 1], hasher);
  } catch {
    fixedPointRejected = true;
  }
  console.log(`fixed point rejected: ${fixedPointRejected}`);
  if (!fixedPointRejected) throw new Error("SOUNDNESS BUG: fixed point was accepted");

  // Soundness 2: a non-permutation (two 1s, missing 2) must fail.
  let nonPermRejected = false;
  try {
    await tryProve([1, 1, 3, 4, 5, 6, 7, 0], hasher);
  } catch {
    nonPermRejected = true;
  }
  console.log(`non-permutation rejected: ${nonPermRejected}`);
  if (!nonPermRejected) throw new Error("SOUNDNESS BUG: non-permutation was accepted");

  console.log("\nDerangement circuit: valid proof verifies; fixed points and non-permutations rejected.");
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
