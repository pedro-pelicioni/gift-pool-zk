// Circuit tests for membership.circom: a valid witness proves and verifies; a
// leaf outside the tree fails to prove; the nullifier changes iff the secret
// changes (which also transitively checks the JS Poseidon matches the circuit).
//
// Run: npm test   (from circuits/). Requires `./build.sh membership` first.
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import assert from "assert";
import * as snarkjs from "snarkjs";
import {
  buildHasher, buildMerkleTree, leafFromSecret, nullifierFromSecret, makeMembershipInput,
} from "../lib/tree.mjs";
import { DEMO_SECRETS, DEMO_POOL_ID } from "../scripts/prove.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const B = resolve(__dirname, "../build/membership");
const WASM = `${B}/membership_js/membership.wasm`;
const ZKEY = `${B}/membership_final.zkey`;
const VKEY = JSON.parse(readFileSync(`${B}/verification_key.json`, "utf8"));

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ok  ${name}`);
    passed++;
  } catch (e) {
    console.error(`FAIL  ${name}\n      ${e.message}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log("membership.circom");

  await test("valid witness proves and verifies with matching public signals", async () => {
    const guest = 3;
    const { input, root, nullifier } = await makeMembershipInput({
      secrets: DEMO_SECRETS, guestIndex: guest, poolId: DEMO_POOL_ID,
    });
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM, ZKEY);
    assert.strictEqual(await snarkjs.groth16.verify(VKEY, publicSignals, proof), true, "verify");
    assert.strictEqual(publicSignals[0], nullifier.toString(), "nullifier public signal");
    assert.strictEqual(publicSignals[1], root.toString(), "root public signal");
    assert.strictEqual(publicSignals[2], DEMO_POOL_ID.toString(), "poolId public signal");
  });

  await test("nullifier changes iff the secret changes (JS Poseidon matches circuit)", async () => {
    const hasher = await buildHasher();
    const a = nullifierFromSecret(hasher, DEMO_SECRETS[0], DEMO_POOL_ID);
    const b = nullifierFromSecret(hasher, DEMO_SECRETS[1], DEMO_POOL_ID);
    const aAgain = nullifierFromSecret(hasher, DEMO_SECRETS[0], DEMO_POOL_ID);
    assert.notStrictEqual(a.toString(), b.toString(), "different secrets -> different nullifier");
    assert.strictEqual(a.toString(), aAgain.toString(), "deterministic");

    // And it equals what the circuit outputs for that secret.
    const { input } = await makeMembershipInput({ secrets: DEMO_SECRETS, guestIndex: 0, poolId: DEMO_POOL_ID });
    const { publicSignals } = await snarkjs.groth16.fullProve(input, WASM, ZKEY);
    assert.strictEqual(publicSignals[0], a.toString(), "circuit nullifier matches JS");
  });

  await test("a leaf outside the tree fails to prove (soundness)", async () => {
    const hasher = await buildHasher();
    const leaves = DEMO_SECRETS.map((s) => leafFromSecret(hasher, s));
    const tree = buildMerkleTree(hasher, leaves);
    const { pathElements, pathIndices } = tree.proof(3);
    // A secret NOT in the tree, using a real guest's path: recomputed root won't
    // match the public root, so the `root === mp.root` constraint is violated.
    const badInput = {
      secret: (DEMO_SECRETS[3] + 999n).toString(),
      pathElements: pathElements.map(String),
      pathIndices: pathIndices.map(String),
      root: tree.root.toString(),
      poolId: DEMO_POOL_ID.toString(),
    };
    let threw = false;
    try {
      await snarkjs.groth16.fullProve(badInput, WASM, ZKEY);
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true, "expected witness generation to fail");
  });

  console.log(`\n${passed}/3 circuit tests passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
