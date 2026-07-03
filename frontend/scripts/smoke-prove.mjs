// Headless smoke test: the browser proving path runs against a fixture and the
// proof verifies locally; the proof/commitment byte layouts are the right size.
// No network. Run: npm run smoke   (from frontend/).
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import assert from "assert";
import * as snarkjs from "snarkjs";
import { proveMembership } from "../src/lib/prove.mjs";
import { revealCommitment } from "../src/lib/commitment.mjs";

const config = JSON.parse(readFileSync(new URL("../public/config.json", import.meta.url)));
const WASM = fileURLToPath(new URL("../public/circuits/membership.wasm", import.meta.url));
const ZKEY = fileURLToPath(new URL("../public/circuits/membership_final.zkey", import.meta.url));
const VKEY = JSON.parse(readFileSync(new URL("../public/circuits/verification_key.json", import.meta.url)));

async function main() {
  const invite = config.invites[0];

  const { proofBuffers, pubSignals, publicSignals, rawProof, ms } = await proveMembership({
    snarkjs, wasm: WASM, zkey: ZKEY, invite,
    root: config.pool.guestRoot, poolId: config.pool.poolId,
  });

  assert.strictEqual(await snarkjs.groth16.verify(VKEY, publicSignals, rawProof), true, "proof verifies");
  assert.strictEqual(proofBuffers.a.length, 96, "G1 a is 96 bytes");
  assert.strictEqual(proofBuffers.b.length, 192, "G2 b is 192 bytes");
  assert.strictEqual(proofBuffers.c.length, 96, "G1 c is 96 bytes");
  assert.strictEqual(pubSignals.length, 3, "3 public signals");
  assert.strictEqual(pubSignals[1].toString(), config.pool.guestRoot, "root binds to pool");
  assert.strictEqual(pubSignals[0].toString(), invite.nullifier, "nullifier matches config");

  const commit = await revealCommitment(invite.secret, "hello");
  assert.strictEqual(commit.length, 32, "reveal commitment is 32 bytes");

  console.log(`smoke ok: proof verifies (${ms} ms), byte layouts correct, commitment 32 bytes`);
}

main().catch((e) => {
  console.error("SMOKE FAILED:", e.message || e);
  process.exit(1);
});
