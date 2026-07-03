// Convert a snarkjs BLS12-381 Groth16 proof into the exact byte layout the
// GiftPool contract expects (matches tools/snarkjs-to-soroban.mjs):
//   G1Affine  = 96 bytes  = X(48) || Y(48)
//   G2Affine  = 192 bytes = X.c1(48) || X.c0(48) || Y.c1(48) || Y.c0(48)   (c1 first)
// Public signals are passed to the contract as u256 bigints, not bytes.
import { beBytes, concatBytes } from "./bytes.mjs";

function g1(p) {
  if (p[2] !== "1") throw new Error(`G1 not affine (z=${p[2]})`);
  return concatBytes([beBytes(p[0], 48), beBytes(p[1], 48)]);
}

// G2 with the imaginary Fp2 coefficient (c1) first — the order soroban expects.
function g2(p) {
  if (p[2][0] !== "1" || p[2][1] !== "0") throw new Error(`G2 not affine`);
  return concatBytes([
    beBytes(p[0][1], 48), beBytes(p[0][0], 48),
    beBytes(p[1][1], 48), beBytes(p[1][0], 48),
  ]);
}

/** snarkjs proof.json -> { a, b, c } Uint8Arrays (96/192/96). */
export function proofToBuffers(proof) {
  return { a: g1(proof.pi_a), b: g2(proof.pi_b), c: g1(proof.pi_c) };
}

/** snarkjs publicSignals (decimal strings, [nullifier, root, poolId]) -> bigints. */
export function publicSignalsToBigInts(publicSignals) {
  return publicSignals.map((s) => BigInt(s));
}
