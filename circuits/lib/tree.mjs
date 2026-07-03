// Merkle-tree + guest-secret helpers over the BLS12-381 scalar field.
// Shared by the circuit input generator, the contract fixture generator, and
// (via re-export) the frontend. All field elements are canonical BigInts.
import { randomBytes } from "crypto";
import { buildPoseidonBls } from "./poseidon-bls.mjs";

export const TREE_DEPTH = 8; // up to 2^8 = 256 guests per pool
export const EMPTY_LEAF = 0n; // value stored in unused leaf slots

// Wrap the BLS Poseidon into fixed-arity helpers returning canonical BigInts.
export async function buildHasher() {
  const p = await buildPoseidonBls();
  return {
    hash1: (a) => p.toBigInt(p([a])),
    hash2: (a, b) => p.toBigInt(p([a, b])),
    hash3: (a, b, c) => p.toBigInt(p([a, b, c])),
    F: p.F,
  };
}

export function leafFromSecret(hasher, secret) {
  return hasher.hash1(BigInt(secret));
}

// nullifier = Poseidon(secret, poolId, DOMAIN_CONTRIB=1) — must match membership.circom
export function nullifierFromSecret(hasher, secret, poolId) {
  return hasher.hash3(BigInt(secret), BigInt(poolId), 1n);
}

// A uniformly random secret reduced into the scalar field.
export function randomSecret(hasher) {
  const x = BigInt("0x" + randomBytes(32).toString("hex"));
  return hasher.F.toObject(hasher.F.e(x));
}

// Build a full binary Merkle tree (Poseidon-2) from leaf field elements.
export function buildMerkleTree(hasher, leaves, depth = TREE_DEPTH) {
  const size = 1 << depth;
  if (leaves.length > size) throw new Error(`too many leaves: ${leaves.length} > ${size}`);
  const layer0 = new Array(size).fill(EMPTY_LEAF);
  for (let i = 0; i < leaves.length; i++) layer0[i] = leaves[i];

  const layers = [layer0];
  for (let d = 0; d < depth; d++) {
    const prev = layers[d];
    const next = [];
    for (let i = 0; i < prev.length; i += 2) next.push(hasher.hash2(prev[i], prev[i + 1]));
    layers.push(next);
  }

  const root = layers[depth][0];
  function proof(index) {
    const pathElements = [];
    const pathIndices = [];
    let idx = index;
    for (let d = 0; d < depth; d++) {
      pathElements.push(layers[d][idx ^ 1]);
      pathIndices.push(idx & 1);
      idx >>= 1;
    }
    return { pathElements, pathIndices };
  }
  return { root, layers, proof, depth };
}

// Produce a ready-to-prove circuit input for one guest, plus derived values.
export async function makeMembershipInput({ secrets, guestIndex, poolId }) {
  const hasher = await buildHasher();
  const leaves = secrets.map((s) => leafFromSecret(hasher, s));
  const tree = buildMerkleTree(hasher, leaves);
  const { pathElements, pathIndices } = tree.proof(guestIndex);
  const secret = BigInt(secrets[guestIndex]);
  const nullifier = nullifierFromSecret(hasher, secret, poolId);

  const input = {
    secret: secret.toString(),
    pathElements: pathElements.map(String),
    pathIndices: pathIndices.map(String),
    root: tree.root.toString(),
    poolId: BigInt(poolId).toString(),
  };
  return { input, root: tree.root, nullifier, leaves, tree };
}
