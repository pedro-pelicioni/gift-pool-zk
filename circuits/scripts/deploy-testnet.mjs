// Deploy Gift Pool ZK to Stellar testnet and initialize demo pools.
//
//  - deploys MockUsdc + two GiftPools sharing one 8-guest Poseidon tree
//  - Pool A "live": long contribute window (open for the demo + morning testing)
//  - Pool B "settle-demo": short window, pre-seeded with contributions + yield
//    reserve, so `settle` can be demoed live once the window lapses
//  - writes deployments.json (root) and frontend/public/config.json (for the app)
//
// Prereqs: `stellar keys generate hushfund-deployer --network testnet --fund`,
//          `stellar contract build`, and `npm install` in frontend/.
import { execFileSync } from "child_process";
import { writeFileSync, mkdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import * as snarkjs from "snarkjs";
import { buildHasher, buildMerkleTree, leafFromSecret } from "../lib/tree.mjs";
import { makeCode, secretFromCode } from "../../frontend/src/lib/invite-code.mjs";
import { proveMembership } from "../../frontend/src/lib/prove.mjs";
import { randomKeypair, fundWithFriendbot, clientOptions } from "../../frontend/src/lib/stellar.mjs";
import { Client as PoolClient } from "../../frontend/src/packages/gift-pool/index.node.mjs";
import { Client as UsdcClient } from "../../frontend/src/packages/mock-usdc/index.node.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "../..");
const WASM_DIR = `${ROOT}/contracts/target/wasm32v1-none/release`;
const CIRCUIT_WASM = `${ROOT}/circuits/build/membership/membership_js/membership.wasm`;
const CIRCUIT_ZKEY = `${ROOT}/circuits/build/membership/membership_final.zkey`;

const IDENTITY = "hushfund-deployer";
const NETWORK = "testnet";
const RPC_URL = "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";

const POOL_A_ID = 700701n; // live pool nullifier domain
const POOL_B_ID = 800801n; // settle-demo pool nullifier domain
const APR_BPS = 800; // 8% mock yield
const MIN = "50000000"; // 5 USDC
const MAX = "50000000000"; // 5,000 USDC
const LIVE_WINDOW = 30 * 24 * 3600; // 30 days, keep the demo open through judging
const SETTLE_WINDOW = 600; // 10 min, then settle-ready
const SEED_AMOUNTS = [120, 250]; // USDC contributions to pre-seed pool B
const RESERVE = 40 * 10_000_000; // yield reserve minted to pool B

// Named demo guests, padded out to GUEST_COUNT so the anonymity set looks real.
// Circuit depth 8 caps a pool at 256 guests.
const NAMED_GUESTS = [
  "Aunt Rose", "Marcus (best man)", "Priya & Sam", "Grandpa Lee",
  "The Okonkwos", "Dana from work", "Cousin Théo", "Yuki",
];
const GUEST_COUNT = 48;
const GUESTS = Array.from({ length: GUEST_COUNT }, (_, i) => NAMED_GUESTS[i] ?? `Guest ${i + 1}`);

// Passkey smart-account infra (release-matched to smart-account-kit@0.2.10).
// Written into the app config so re-running this deploy preserves it.
const PASSKEY = {
  accountWasmHash: "a12e8fa9621efd20315753bd4007d974390e31fbcb4a7ddc4dd0a0dec728bf2e",
  webauthnVerifierAddress: "CBSHV66WG7UV6FQVUTB67P3DZUEJ2KJ5X6JKQH5MFRAAFNFJUAJVXJYV",
  ed25519VerifierAddress: "CDGMOL3BP6Y6LYOXXTRNXBNJ2SLNTQ47BGG3LOS2OBBE657E3NYCN54B",
  nativeToken: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
};

const config = {
  network: NETWORK, rpcUrl: RPC_URL, networkPassphrase: NETWORK_PASSPHRASE,
};

function sh(args) {
  return execFileSync("stellar", args, { cwd: ROOT, encoding: "utf8" }).trim();
}
const toHex32 = (bi) => BigInt(bi).toString(16).padStart(64, "0");
const buf = (u8) => Buffer.from(u8);

function deployPool(usdc, deployer, guestRoot, poolId, windowSecs) {
  const pool = sh(["contract", "deploy", "--wasm", `${WASM_DIR}/gift_pool.wasm`,
    "--source", IDENTITY, "--network", NETWORK]);
  const eventDate = Math.floor(Date.now() / 1000) + windowSecs;
  const cfg = {
    organizer: deployer, token: usdc,
    guest_root: toHex32(guestRoot), pool_id: toHex32(poolId),
    min: MIN, max: MAX, event_date: eventDate, apr_bps: APR_BPS, mode: 0,
  };
  sh(["contract", "invoke", "--id", pool, "--source", IDENTITY, "--network", NETWORK,
    "--", "init", "--cfg", JSON.stringify(cfg)]);
  return { id: pool, eventDate };
}

async function seedContribution(poolId, poolAddr, secrets, tree, guestIndex, usdcAmount) {
  const invite = {
    secret: secrets[guestIndex].toString(),
    ...tree.proof(guestIndex),
  };
  invite.pathElements = invite.pathElements.map(String);
  invite.pathIndices = invite.pathIndices.map(String);
  const { proofBuffers, pubSignals } = await proveMembership({
    snarkjs, wasm: CIRCUIT_WASM, zkey: CIRCUIT_ZKEY, invite,
    root: tree.root.toString(), poolId: poolId.toString(),
  });
  const amount = BigInt(usdcAmount) * 10_000_000n;
  const guest = randomKeypair();
  await fundWithFriendbot(guest.publicKey());
  const usdcClient = new UsdcClient(clientOptions(config.contracts.mockUsdc, config, guest));
  await (await usdcClient.faucet({ to: guest.publicKey(), amount })).signAndSend();
  const pool = new PoolClient(clientOptions(poolAddr, config, guest));
  const at = await pool.contribute({
    from: guest.publicKey(),
    proof: { a: buf(proofBuffers.a), b: buf(proofBuffers.b), c: buf(proofBuffers.c) },
    pub_signals: pubSignals, amount, reveal_c: buf(new Uint8Array(32)),
  });
  await at.signAndSend();
}

async function main() {
  const deployer = sh(["keys", "address", IDENTITY]);
  console.log("Deployer:", deployer);

  console.log("Deploying MockUsdc...");
  const usdc = sh(["contract", "deploy", "--wasm", `${WASM_DIR}/mock_usdc.wasm`,
    "--source", IDENTITY, "--network", NETWORK]);
  sh(["contract", "invoke", "--id", usdc, "--source", IDENTITY, "--network", NETWORK,
    "--", "init", "--admin", deployer, "--decimals", "7", "--name", "Test USDC", "--symbol", "USDC"]);
  config.contracts = { mockUsdc: usdc };
  console.log("  MockUsdc:", usdc);

  console.log(`Building guest tree (${GUESTS.length} guests)...`);
  const hasher = await buildHasher();
  const codes = GUESTS.map((_, i) => makeCode(i));
  const secrets = await Promise.all(codes.map((c) => secretFromCode(c)));
  const leaves = secrets.map((s) => leafFromSecret(hasher, s));
  const tree = buildMerkleTree(hasher, leaves);

  console.log("Deploying Pool A (live) + Pool B (settle-demo)...");
  const poolA = deployPool(usdc, deployer, tree.root, POOL_A_ID, LIVE_WINDOW);
  const poolB = deployPool(usdc, deployer, tree.root, POOL_B_ID, SETTLE_WINDOW);
  config.contracts.giftPool = poolA.id;
  config.contracts.settleDemoPool = poolB.id;
  console.log("  Pool A:", poolA.id);
  console.log("  Pool B:", poolB.id);

  // Pre-seed Pool B so a live settle has real principal + yield to release.
  console.log("Seeding Pool B with contributions...");
  try {
    for (let i = 0; i < SEED_AMOUNTS.length; i++) {
      await seedContribution(POOL_B_ID, poolB.id, secrets, tree, i, SEED_AMOUNTS[i]);
      console.log(`  seeded ${SEED_AMOUNTS[i]} USDC (guest #${i})`);
    }
    // mint reserve via CLI (admin = deployer identity)
    sh(["contract", "invoke", "--id", usdc, "--source", IDENTITY, "--network", NETWORK,
      "--", "mint", "--to", poolB.id, "--amount", String(RESERVE)]);
    console.log(`  minted ${RESERVE / 1e7} USDC yield reserve to Pool B`);
  } catch (e) {
    console.warn("  WARN: seeding Pool B failed (settle demo may be empty):", e.message);
  }

  // Per-guest data: index, name, Merkle path (safe public commitments). In
  // PRODUCTION the secret is derived from a guest's PRIVATE invite code, so no
  // secret/nullifier ships. For this hackathon DEMO we also publish each guest's
  // code as `demoCode` so judges can test without a private link (the frontend
  // lets them type a number 1..N). Remove `demoCode` for a real deployment.
  const invites = GUESTS.map((name, i) => {
    const { pathElements, pathIndices } = tree.proof(i);
    return {
      index: i, name,
      demoCode: codes[i], // DEMO ONLY — public so judges can try the flow
      pathElements: pathElements.map(String), pathIndices: pathIndices.map(String),
    };
  });

  // Private invite codes for the organizer to distribute (gitignored, NOT public).
  const inviteCodes = GUESTS.map((name, i) => ({ index: i, name, code: codes[i] }));
  writeFileSync(`${ROOT}/circuits/invite-codes.json`, JSON.stringify(inviteCodes, null, 2));

  const deployments = {
    ...config, deployer,
    contracts: config.contracts, passkey: PASSKEY, deployedAt: new Date().toISOString(),
    poolAEventDate: poolA.eventDate, poolBEventDate: poolB.eventDate,
  };
  writeFileSync(`${ROOT}/deployments.json`, JSON.stringify(deployments, null, 2));

  const appConfig = {
    network: NETWORK, rpcUrl: RPC_URL, networkPassphrase: NETWORK_PASSPHRASE,
    deployer, contracts: config.contracts,
    pool: {
      id: poolA.id, poolId: POOL_A_ID.toString(), guestRoot: tree.root.toString(),
      token: usdc, organizer: deployer, eventDate: poolA.eventDate,
      min: MIN, max: MAX, aprBps: APR_BPS, mode: "Wedding",
      title: "Julia & Pedro's Wedding",
    },
    settleDemo: { id: poolB.id, poolId: POOL_B_ID.toString(), eventDate: poolB.eventDate },
    passkey: PASSKEY,
    demo: true, // judges can enter a number 1..N instead of a private invite code
    invites,
  };
  mkdirSync(`${ROOT}/frontend/public`, { recursive: true });
  writeFileSync(`${ROOT}/frontend/public/config.json`, JSON.stringify(appConfig, null, 2));

  console.log("\nWrote deployments.json, frontend/public/config.json, and circuits/invite-codes.json");
  console.log(`Distribute invite links like:  #/invite?c=<code>   (codes in circuits/invite-codes.json)`);
  console.log("Pool A contribute open until:", new Date(poolA.eventDate * 1000).toISOString());
  console.log("Pool B settle-ready after:  ", new Date(poolB.eventDate * 1000).toISOString());
}

main().catch((e) => {
  console.error("DEPLOY FAILED:", e.message || e);
  if (e.stdout) console.error("stdout:", e.stdout.toString());
  process.exit(1);
});
