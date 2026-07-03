// Generate a Groth16 proof for the membership circuit and verify it off-chain.
//
// Usage:
//   node scripts/prove.mjs                 # deterministic demo fixture, guest #3
//   node scripts/prove.mjs <guestIndex>    # choose which guest proves
//
// Writes build/membership/{input,proof,public}.json and prints the public
// signals in [nullifier, root, poolId] order.
import { writeFileSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import * as snarkjs from "snarkjs";
import { buildHasher, buildMerkleTree, leafFromSecret, makeMembershipInput } from "../lib/tree.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD = resolve(__dirname, "../build/membership");

// Deterministic demo pool: 8 guests with fixed secrets, fixed pool id. Used for
// both the local demo and the on-chain contract test fixture, so results are
// reproducible.
export const DEMO_POOL_ID = 424242n;
export const DEMO_SECRETS = [
  111111111111111111n, 222222222222222222n, 333333333333333333n, 444444444444444444n,
  555555555555555555n, 666666666666666666n, 777777777777777777n, 888888888888888888n,
];

async function main() {
  const guestIndex = Number(process.argv[2] ?? 3);
  const { input, root, nullifier } = await makeMembershipInput({
    secrets: DEMO_SECRETS,
    guestIndex,
    poolId: DEMO_POOL_ID,
  });

  mkdirSync(BUILD, { recursive: true });
  writeFileSync(`${BUILD}/input.json`, JSON.stringify(input, null, 2));

  console.log(`Proving membership for guest #${guestIndex}...`);
  const t0 = Date.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    `${BUILD}/membership_js/membership.wasm`,
    `${BUILD}/membership_final.zkey`
  );
  const ms = Date.now() - t0;

  writeFileSync(`${BUILD}/proof.json`, JSON.stringify(proof, null, 2));
  writeFileSync(`${BUILD}/public.json`, JSON.stringify(publicSignals, null, 2));

  const vkey = JSON.parse(
    (await import("fs")).readFileSync(`${BUILD}/verification_key.json`, "utf8")
  );
  const ok = await snarkjs.groth16.verify(vkey, publicSignals, proof);

  console.log(`\nProof generated in ${ms} ms; off-chain verify: ${ok ? "OK" : "FAIL"}`);
  console.log("public signals [nullifier, root, poolId]:");
  console.log("  nullifier =", publicSignals[0]);
  console.log("  root      =", publicSignals[1]);
  console.log("  poolId    =", publicSignals[2]);
  console.log("expected root      =", root.toString());
  console.log("expected nullifier =", nullifier.toString());

  if (!ok) process.exit(1);
  if (publicSignals[1] !== root.toString() || publicSignals[0] !== nullifier.toString()) {
    console.error("MISMATCH: JS-computed values disagree with circuit public signals");
    process.exit(1);
  }
  console.log("\nAll consistent. Milestone: valid proof verifies off-chain.");
}

// Only run when invoked directly, not when imported (e.g. by the tests).
import { pathToFileURL } from "url";
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
