// End-to-end test against the LIVE testnet deployment: prove membership with
// snarkjs, fund an ephemeral guest, faucet mock USDC, contribute anonymously,
// and verify the on-chain effects (stats + nullifier + reveal).
//
// Run: npm run e2e   (from frontend/)
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { Buffer } from "buffer";
import * as snarkjs from "snarkjs";
import { Client as PoolClient } from "../src/packages/gift-pool/index.node.mjs";
import { Client as UsdcClient } from "../src/packages/mock-usdc/index.node.mjs";
import { proveMembership } from "../src/lib/prove.mjs";
import { revealCommitment } from "../src/lib/commitment.mjs";
import { beBytes } from "../src/lib/bytes.mjs";
import { randomKeypair, fundWithFriendbot, clientOptions } from "../src/lib/stellar.mjs";
import { resolveInvite } from "../src/lib/invite.mjs";
import { secretFromCode } from "../src/lib/invite-code.mjs";
import { buildHasher, nullifierFromSecret } from "../../circuits/lib/tree.mjs";

const config = JSON.parse(readFileSync(new URL("../public/config.json", import.meta.url)));
const codes = JSON.parse(readFileSync(new URL("../../circuits/invite-codes.json", import.meta.url)));
const WASM = fileURLToPath(new URL("../public/circuits/membership.wasm", import.meta.url));
const ZKEY = fileURLToPath(new URL("../public/circuits/membership_final.zkey", import.meta.url));

const AMOUNT = 250n * 10_000_000n; // 250 USDC (7 decimals)
const MESSAGE = "So happy for you both! - the e2e bot";

function buf(u8) {
  return Buffer.from(u8);
}

async function readonlyPool() {
  return new PoolClient({
    contractId: config.pool.id,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    publicKey: config.deployer,
  });
}

async function pickUnusedCode(pool, hasher) {
  for (const { code } of codes) {
    const secret = await secretFromCode(code);
    const nullifier = nullifierFromSecret(hasher, secret, config.pool.poolId).toString();
    const used = (await pool.is_nullifier_used({ nullifier: buf(beBytes(nullifier, 32)) })).result;
    if (!used) return code;
  }
  throw new Error("all invite codes already used on this pool - redeploy for a fresh run");
}

async function main() {
  const roPool = await readonlyPool();
  const before = (await roPool.stats()).result.unwrap();
  console.log("Pool:", config.pool.id);
  console.log("Stats before:", before.map(String));

  const hasher = await buildHasher();
  const code = await pickUnusedCode(roPool, hasher);
  const invite = await resolveInvite(config, code);
  console.log(`\nGuest #${invite.index} (${invite.name}) will contribute anonymously.`);

  // 1. Prove membership (this is what the browser does).
  const { proofBuffers, pubSignals, nullifier, ms } = await proveMembership({
    snarkjs,
    wasm: WASM,
    zkey: ZKEY,
    invite,
    root: config.pool.guestRoot,
    poolId: config.pool.poolId,
  });
  console.log(`Proof generated in ${ms} ms. nullifier=${nullifier.slice(0, 12)}...`);

  // 2. Ephemeral guest wallet: fund fees + faucet mock USDC.
  const guest = randomKeypair();
  console.log("Ephemeral guest:", guest.publicKey());
  await fundWithFriendbot(guest.publicKey());
  const usdc = new UsdcClient(clientOptions(config.contracts.mockUsdc, config, guest));
  await (await usdc.faucet({ to: guest.publicKey(), amount: AMOUNT })).signAndSend();
  const bal = (await usdc.balance({ id: guest.publicKey() })).result;
  console.log("Guest USDC balance:", (Number(bal) / 1e7).toFixed(2));

  // 3. Contribute (on-chain Groth16 verification happens here).
  const revealC = await revealCommitment(invite.secret, MESSAGE);
  const pool = new PoolClient(clientOptions(config.pool.id, config, guest));
  const at = await pool.contribute({
    from: guest.publicKey(),
    proof: { a: buf(proofBuffers.a), b: buf(proofBuffers.b), c: buf(proofBuffers.c) },
    pub_signals: pubSignals,
    amount: AMOUNT,
    reveal_c: buf(revealC),
  });
  const sent = await at.signAndSend();
  const count = sent.result.unwrap();
  console.log(`\ncontribute() OK -> contribution #${count}`);

  // 4. Verify on-chain effects.
  const after = (await roPool.stats()).result.unwrap();
  console.log("Stats after:", after.map(String));
  const usedNow = (await roPool.is_nullifier_used({ nullifier: buf(beBytes(nullifier, 32)) })).result;

  // 5. Reveal (selective disclosure by the giver).
  const rev = await pool.reveal({
    secret: buf(beBytes(invite.secret, 32)),
    message: Buffer.from(MESSAGE, "utf8"),
  });
  await rev.signAndSend();
  console.log("reveal() OK - message published on-chain");

  // 6. Replay must fail (nullifier already used).
  let replayRejected = false;
  try {
    const replay = await pool.contribute({
      from: guest.publicKey(),
      proof: { a: buf(proofBuffers.a), b: buf(proofBuffers.b), c: buf(proofBuffers.c) },
      pub_signals: pubSignals,
      amount: AMOUNT,
      reveal_c: buf(revealC),
    });
    await replay.signAndSend();
  } catch (e) {
    replayRejected = true;
  }

  const principalUp = BigInt(after[0]) - BigInt(before[0]) === AMOUNT;
  const countUp = after[2] === before[2] + 1;
  console.log("\n--- assertions ---");
  console.log("principal increased by amount:", principalUp);
  console.log("contribution count +1:", countUp);
  console.log("nullifier now used:", usedNow);
  console.log("replay rejected:", replayRejected);

  if (principalUp && countUp && usedNow && replayRejected) {
    console.log("\nE2E PASSED: live anonymous contribution verified on-chain.");
  } else {
    console.error("\nE2E FAILED: see assertions above.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("E2E ERROR:", e?.message || e);
  process.exit(1);
});
