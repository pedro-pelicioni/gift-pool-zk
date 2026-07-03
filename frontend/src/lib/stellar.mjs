// Thin Stellar helpers shared by the e2e test and the React app. Uses ephemeral
// keypairs (the blueprint's declared fallback to passkeys) so no wallet is
// required for the demo. Works in Node and the browser via @stellar/stellar-sdk.
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";

export function makeServer(rpcUrl) {
  return new rpc.Server(rpcUrl, { allowHttp: rpcUrl.startsWith("http://") });
}

export function randomKeypair() {
  return Keypair.random();
}

/** Fund a fresh account with testnet XLM (for fees). Idempotent-ish: a 400
 *  ("account already funded") is treated as success. */
export async function fundWithFriendbot(publicKey) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`);
  if (res.ok) return true;
  const body = await res.text().catch(() => "");
  if (res.status === 400 && body.includes("already")) return true;
  throw new Error(`friendbot failed (${res.status}): ${body.slice(0, 200)}`);
}

/** { signTransaction, signAuthEntry } for an ephemeral keypair. */
export function signerFor(keypair, networkPassphrase) {
  return basicNodeSigner(keypair, networkPassphrase);
}

/** Common Client options for a given invoking keypair. */
export function clientOptions(contractId, config, keypair) {
  return {
    contractId,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    publicKey: keypair.publicKey(),
    ...signerFor(keypair, config.networkPassphrase),
  };
}
