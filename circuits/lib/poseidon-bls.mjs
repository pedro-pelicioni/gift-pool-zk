// Poseidon hash over the BLS12-381 scalar field, matching circomlib's
// poseidon.circom when it is compiled with `circom -p bls12381`.
//
// circomlib's poseidon.circom implements the *optimized* Poseidon permutation
// (constants C, S, M, P from poseidon_constants_opt.js). This is a field-swap
// of circomlibjs `poseidon_opt.js`: identical optimized constants and algorithm,
// but arithmetic is performed in the BLS12-381 scalar field instead of BN254.
// Verified byte-for-byte against the compiled circuit in test/poseidon.test.mjs.
import { getCurveFromName } from "ffjavascript";

// circomlibjs blocks bare subpath specifiers via its `exports` map, so we import
// the constants data module by absolute file URL (exports only gates bare
// package specifiers, not file paths).
const poseidonConstants = (
  await import(
    new URL(
      "../node_modules/circomlibjs/src/poseidon_constants_opt.js",
      import.meta.url
    ).href
  )
).default;

function unstringifyConstants(Fr, o) {
  if (typeof o === "string" && /^[0-9]+$/.test(o)) return Fr.e(o);
  if (typeof o === "string" && /^0x[0-9a-fA-F]+$/.test(o)) return Fr.e(o);
  if (Array.isArray(o)) return o.map((x) => unstringifyConstants(Fr, x));
  if (typeof o === "object" && o !== null) {
    const res = {};
    for (const k of Object.keys(o)) res[k] = unstringifyConstants(Fr, o[k]);
    return res;
  }
  return o;
}

export async function buildPoseidonBls() {
  const bls = await getCurveFromName("bls12381", true);
  const F = bls.Fr;
  const opt = unstringifyConstants(F, poseidonConstants);

  const N_ROUNDS_F = 8;
  const N_ROUNDS_P = [56, 57, 56, 60, 60, 63, 64, 63, 60, 66, 60, 65, 70, 60, 64, 68];
  const pow5 = (a) => F.mul(a, F.square(F.square(a)));

  function poseidon(inputs) {
    if (inputs.length < 1 || inputs.length > N_ROUNDS_P.length) {
      throw new Error(`poseidon: unsupported input length ${inputs.length}`);
    }
    const t = inputs.length + 1;
    const nRoundsF = N_ROUNDS_F;
    const nRoundsP = N_ROUNDS_P[t - 2];
    const C = opt.C[t - 2];
    const S = opt.S[t - 2];
    const M = opt.M[t - 2];
    const P = opt.P[t - 2];

    let state = [F.zero, ...inputs.map((a) => F.e(a))];
    state = state.map((a, i) => F.add(a, C[i]));

    for (let r = 0; r < nRoundsF / 2 - 1; r++) {
      state = state.map((a) => pow5(a));
      state = state.map((a, i) => F.add(a, C[(r + 1) * t + i]));
      state = state.map((_, i) =>
        state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero)
      );
    }
    state = state.map((a) => pow5(a));
    state = state.map((a, i) => F.add(a, C[(nRoundsF / 2 - 1 + 1) * t + i]));
    state = state.map((_, i) =>
      state.reduce((acc, a, j) => F.add(acc, F.mul(P[j][i], a)), F.zero)
    );
    for (let r = 0; r < nRoundsP; r++) {
      state[0] = pow5(state[0]);
      state[0] = F.add(state[0], C[(nRoundsF / 2 + 1) * t + r]);
      const s0 = state.reduce(
        (acc, a, j) => F.add(acc, F.mul(S[(t * 2 - 1) * r + j], a)),
        F.zero
      );
      for (let k = 1; k < t; k++) {
        state[k] = F.add(state[k], F.mul(state[0], S[(t * 2 - 1) * r + t + k - 1]));
      }
      state[0] = s0;
    }
    for (let r = 0; r < nRoundsF / 2 - 1; r++) {
      state = state.map((a) => pow5(a));
      state = state.map((a, i) =>
        F.add(a, C[(nRoundsF / 2 + 1) * t + nRoundsP + r * t + i])
      );
      state = state.map((_, i) =>
        state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero)
      );
    }
    state = state.map((a) => pow5(a));
    state = state.map((_, i) =>
      state.reduce((acc, a, j) => F.add(acc, F.mul(M[j][i], a)), F.zero)
    );
    return state[0];
  }

  // Canonical (non-Montgomery) BigInt for a field element.
  poseidon.toBigInt = (x) => F.toObject(x);
  poseidon.F = F;
  return poseidon;
}
