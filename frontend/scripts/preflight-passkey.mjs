// Passkey preflight — what CAN be checked headlessly.
//
// The full passkey contribution (create/confirm a WebAuthn passkey, then send the
// gift from the smart-account wallet) is a REAL biometric flow: it needs a browser
// secure context + a platform authenticator (Touch ID). It cannot run in Node /
// headless, so it is a MANUAL browser test — see TESTING.md.
//
// What this script does verify, so the demo can't silently break: the on-chain
// passkey infrastructure this app depends on is still live on testnet, and
// config.passkey is wired. Run: npm run passkey:preflight   (from frontend/)
import { readFileSync } from "fs";
import * as StellarSdk from "@stellar/stellar-sdk";

const config = JSON.parse(readFileSync(new URL("../public/config.json", import.meta.url)));
const pk = config.passkey || {};
const rpc = new StellarSdk.rpc.Server(config.rpcUrl, { allowHttp: false });

function fail(msg) {
  console.error("PREFLIGHT FAILED:", msg);
  process.exit(1);
}

/** True if a contract instance exists on-chain at `cid`. */
async function contractLive(cid) {
  const key = StellarSdk.xdr.LedgerKey.contractData(
    new StellarSdk.xdr.LedgerKeyContractData({
      contract: new StellarSdk.Address(cid).toScAddress(),
      key: StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: StellarSdk.xdr.ContractDataDurability.persistent(),
    })
  );
  const res = await rpc.getLedgerEntries(key);
  return res.entries.length > 0;
}

/** True if the smart-account WASM (by hash) is installed on-chain. */
async function wasmInstalled(hashHex) {
  const key = StellarSdk.xdr.LedgerKey.contractCode(
    new StellarSdk.xdr.LedgerKeyContractCode({ hash: Buffer.from(hashHex, "hex") })
  );
  const res = await rpc.getLedgerEntries(key);
  return res.entries.length > 0;
}

async function main() {
  for (const f of ["accountWasmHash", "webauthnVerifierAddress", "ed25519VerifierAddress", "nativeToken"]) {
    if (!pk[f]) fail(`config.passkey.${f} is missing`);
  }

  const checks = [
    ["WebAuthn verifier", () => contractLive(pk.webauthnVerifierAddress), pk.webauthnVerifierAddress],
    ["Ed25519 verifier", () => contractLive(pk.ed25519VerifierAddress), pk.ed25519VerifierAddress],
    ["Native XLM token (SAC)", () => contractLive(pk.nativeToken), pk.nativeToken],
    ["Smart-account WASM", () => wasmInstalled(pk.accountWasmHash), pk.accountWasmHash],
  ];

  let ok = true;
  for (const [label, check, id] of checks) {
    let live = false;
    try {
      live = await check();
    } catch (e) {
      live = false;
    }
    console.log(`${live ? "OK  " : "MISS"}  ${label.padEnd(24)} ${id}`);
    ok = ok && live;
  }

  if (!ok) fail("one or more passkey dependencies are not live on testnet");

  console.log("\nPREFLIGHT PASSED: passkey infra is live and config is wired.");
  console.log(
    "NOTE: the full passkey contribution (Touch ID → smart-account gift) is a\n" +
      "manual browser test — no platform authenticator exists in Node. See TESTING.md."
  );
}

main().catch((e) => {
  console.error("PREFLIGHT ERROR:", e?.message || e);
  process.exit(1);
});
