// Build a membership circuit input and produce a Groth16 proof with snarkjs.
// Environment-agnostic: the caller supplies the snarkjs instance and the wasm /
// zkey (path in Node, URL or fetched bytes in the browser).
import { proofToBuffers, publicSignalsToBigInts } from "./groth16.mjs";

/** Assemble the circuit input for one guest from their invite + pool params. */
export function buildInput(invite, root, poolId) {
  return {
    secret: String(invite.secret),
    pathElements: invite.pathElements.map(String),
    pathIndices: invite.pathIndices.map(String),
    root: String(root),
    poolId: String(poolId),
  };
}

export async function proveMembership({ snarkjs, wasm, zkey, invite, root, poolId }) {
  const input = buildInput(invite, root, poolId);
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  const t0 = now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
  const ms = Math.round(now() - t0);
  return {
    proofBuffers: proofToBuffers(proof), // { a, b, c } Uint8Arrays
    pubSignals: publicSignalsToBigInts(publicSignals), // [nullifier, root, poolId] bigints
    nullifier: publicSignals[0],
    ms,
    rawProof: proof,
    publicSignals,
  };
}
