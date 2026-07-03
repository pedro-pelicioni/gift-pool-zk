// Browser data layer for the Gift Pool ZK app: proving + contract calls.
import { Buffer } from "buffer";
import { rpc, scValToNative } from "@stellar/stellar-sdk";
import { PoolClient, UsdcClient } from "./clients.js";
import { proveMembership } from "./prove.mjs";
import { revealCommitment } from "./commitment.mjs";
import { beBytes } from "./bytes.mjs";
import { randomKeypair, fundWithFriendbot, clientOptions, makeServer } from "./stellar.mjs";
import { ensureGuestWallet, submitWithPasskey } from "./passkey.js";

const WASM_URL = "/circuits/membership.wasm";
const ZKEY_URL = "/circuits/membership_final.zkey";

export async function loadConfig() {
  const res = await fetch("/config.json");
  if (!res.ok) throw new Error("config.json not found - run the deploy script");
  return res.json();
}

function readonlyPool(config) {
  return new PoolClient({
    contractId: config.pool.id,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    publicKey: config.deployer,
  });
}

/** Which invites have already been used on the live pool (by nullifier). */
export async function getUsedInvites(config) {
  const pool = readonlyPool(config);
  return Promise.all(
    config.invites.map(async (inv) => {
      try {
        return (await pool.is_nullifier_used({ nullifier: buf(beBytes(inv.nullifier, 32)) })).result;
      } catch {
        return false;
      }
    })
  );
}

export async function getStats(config) {
  const pool = readonlyPool(config);
  const [principal, yieldNow, count] = (await pool.stats()).result.unwrap();
  const settled = (await pool.is_settled()).result;
  return {
    principal: BigInt(principal),
    yieldNow: BigInt(yieldNow),
    count: Number(count),
    settled,
  };
}

const buf = (u8) => Buffer.from(u8);

// A funded, throwaway account to submit a transaction. For contribute this is
// the "guest wallet" (the passkey smart wallet in production); for permissionless
// calls (reveal, settle) it is just a relayer stand-in.
async function fundedAccount() {
  const kp = randomKeypair();
  await fundWithFriendbot(kp.publicKey());
  return kp;
}

/**
 * The star of the show: contribute anonymously, authorized by a real passkey.
 * onStage(stage) is called with 'passkey' | 'proving' | 'funding' | 'submitting'.
 */
export async function contributeAnonymously({ config, inviteIndex, amountStroops, message, onStage }) {
  const invite = config.invites[inviteIndex];

  // 1. Passkey smart wallet (Touch ID). Done first so WebAuthn create() keeps the
  //    button click's user activation. This is the account that sends the gift.
  onStage?.("passkey");
  const { kit, address: walletAddress } = await ensureGuestWallet(config);

  // 2. Prove membership in the browser — the anonymity step (hides *which* guest).
  onStage?.("proving");
  const { proofBuffers, pubSignals, nullifier, ms } = await proveMembership({
    snarkjs: window.snarkjs,
    wasm: WASM_URL,
    zkey: ZKEY_URL,
    invite,
    root: config.pool.guestRoot,
    poolId: config.pool.poolId,
  });

  // 3. Fund the wallet with mock USDC (stands in for the card charge). faucet
  //    takes no wallet auth, so an ephemeral submitter credits the balance.
  onStage?.("funding");
  const funder = await fundedAccount();
  const usdc = new UsdcClient(clientOptions(config.contracts.mockUsdc, config, funder));
  await (await usdc.faucet({ to: walletAddress, amount: BigInt(amountStroops) })).signAndSend();

  // 4. Contribute: from = the passkey wallet. Built with the kit's funded deployer
  //    as the fee source; the passkey signs the wallet's auth entry at submit.
  //    reveal commitment binds secret+message only — never the amount.
  onStage?.("submitting");
  const revealC = await revealCommitment(invite.secret, message || "");
  const pool = new PoolClient({
    contractId: config.pool.id,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    publicKey: kit.deployerPublicKey,
  });
  const at = await pool.contribute({
    from: walletAddress,
    proof: { a: buf(proofBuffers.a), b: buf(proofBuffers.b), c: buf(proofBuffers.c) },
    pub_signals: pubSignals,
    amount: BigInt(amountStroops),
    reveal_c: buf(revealC),
  });
  const sent = await submitWithPasskey(kit, at);

  // signAndSubmit returns { success, hash } (no return value) — read the count back.
  const count = Number((await readonlyPool(config).stats()).result.unwrap()[2]);
  return { count, provingMs: ms, nullifier, txHash: sent.hash, walletAddress };
}

/** Selective disclosure: open a reveal commitment (knowledge of the secret is
 *  the auth). Reveals name/message only — never the amount. */
export async function revealGift({ config, secretDec, message }) {
  const submitter = await fundedAccount();
  const pool = new PoolClient(clientOptions(config.pool.id, config, submitter));
  const at = await pool.reveal({
    secret: buf(beBytes(secretDec, 32)),
    message: Buffer.from(message || "", "utf8"),
  });
  const sent = await at.signAndSend();
  return { txHash: sent.sendTransactionResponse?.hash };
}

/** Release principal + yield to the organizer (permissionless after event_date). */
export async function settlePool({ config, poolId }) {
  const submitter = await fundedAccount();
  const pool = new PoolClient(clientOptions(poolId || config.pool.id, config, submitter));
  const at = await pool.settle();
  const sent = await at.signAndSend();
  return { payout: sent.result.unwrap() };
}

/**
 * Read the pool's on-chain events for the dashboard: anonymous contributions
 * (the "blockchain view") and opened reveals (the mural).
 */
export async function getPoolActivity(config, poolId = config.pool.id) {
  const server = makeServer(config.rpcUrl);
  const contributions = [];
  const reveals = [];
  try {
    const latest = await server.getLatestLedger();
    const startLedger = Math.max(1, latest.sequence - 9000);
    const res = await server.getEvents({
      startLedger,
      filters: [{ type: "contract", contractIds: [poolId] }],
      limit: 200,
    });
    for (const ev of res.events) {
      let kind;
      try {
        kind = scValToNative(ev.topic[0]);
      } catch {
        continue;
      }
      const val = scValToNative(ev.value);
      if (kind === "contributed") {
        contributions.push({ count: Number(val.count), amount: BigInt(val.amount) });
      } else if (kind === "revealed") {
        // Revealed event carries only a message (no amount, by design).
        const raw = val && typeof val === "object" && "message" in val ? val.message : val;
        const message = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
        reveals.push({ message });
      }
    }
  } catch (e) {
    console.warn("getPoolActivity failed (events may be pruned):", e.message);
  }
  contributions.sort((a, b) => a.count - b.count);
  return { contributions, reveals };
}
