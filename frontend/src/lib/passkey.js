// Real Stellar passkey smart wallet for the guest's contribution.
//
// The guest authorizes the gift with a genuine WebAuthn passkey (Touch ID / a
// platform authenticator). On-chain, the gift is sent by an OpenZeppelin Smart
// Account (a contract), whose `__check_auth` verifies the passkey's secp256r1
// signature via a stateless OZ WebAuthn verifier (CAP-0051). This replaces the
// old cosmetic "Face ID" mock with the production UX a real guest would get.
//
// Division of labour (matches the funding-linkability boundary in the README):
//   - the passkey smart wallet only ever *authorizes* the contribution;
//   - the kit's friendbot-funded deployer account is the tx source that pays the
//     fee (no relayer / API key needed — Pedro's chosen model);
//   - the gift is anonymous either way: the ZK proof hides *which* guest gave.
//
// Contract addresses (accountWasmHash, webauthnVerifierAddress, nativeToken) come
// from config.passkey — see frontend/public/config.json / deployments.json.
import { SmartAccountKit, IndexedDBStorage } from "smart-account-kit";
import { fundWithFriendbot } from "./stellar.mjs";

let _kit = null;

/** Construct (once) the SmartAccountKit for this app + testnet config. */
export function getKit(config) {
  if (_kit) return _kit;
  const pk = config.passkey;
  if (!pk?.accountWasmHash || !pk?.webauthnVerifierAddress) {
    throw new Error("config.passkey is missing — re-run the deploy script");
  }
  _kit = new SmartAccountKit({
    rpcUrl: config.rpcUrl,
    networkPassphrase: config.networkPassphrase,
    accountWasmHash: pk.accountWasmHash,
    webauthnVerifierAddress: pk.webauthnVerifierAddress,
    storage: new IndexedDBStorage(),
    rpName: "Gift Pool ZK",
  });
  return _kit;
}

/**
 * Connect to this device's passkey wallet, or create one (prompts Touch ID the
 * first time). Returns { kit, address } where address is the wallet contract
 * (C…). Also friendbot-funds the kit's fee-paying deployer so submission works
 * even on a fresh page load — the wallet itself never needs XLM.
 *
 * WebAuthn requires a secure context (https or http://localhost) and a platform
 * authenticator; it cannot run in a headless environment.
 */
export async function ensureGuestWallet(config) {
  const kit = getKit(config);

  // Silent restore from a stored session first (no biometric prompt).
  await kit.connectWallet().catch(() => null);

  // First time on this device: create a passkey wallet (Touch ID enrollment).
  if (!kit.contractId) {
    await kit.createWallet("Gift Pool ZK", "Wedding guest", {
      autoSubmit: true,
      autoFund: true,
      nativeTokenContract: config.passkey.nativeToken,
    });
  }

  const address = kit.contractId;
  if (!address) {
    throw new Error(
      "Passkey wallet unavailable. WebAuthn needs a secure context (https/localhost) and a platform authenticator."
    );
  }

  // Make sure the fee-paying deployer is funded this session (idempotent).
  await fundWithFriendbot(kit.deployerPublicKey).catch(() => {});
  return { kit, address };
}

/**
 * Submit an AssembledTransaction whose `from` is the passkey wallet. The kit
 * re-signs the wallet's auth entry with the passkey (Touch ID assertion) and
 * submits with its funded deployer as the fee source. Returns { success, hash }.
 */
export async function submitWithPasskey(kit, assembledTx) {
  const res = await kit.signAndSubmit(assembledTx);
  if (!res?.success) {
    throw new Error(res?.error || "Passkey authorization/submission failed");
  }
  return res;
}
