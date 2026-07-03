//! Groth16 verifier over BLS12-381, using Stellar's native pairing host
//! functions (CAP-0059, available on Protocol 22+). Adapted from the official
//! `soroban-examples/groth16_verifier`.
//!
//! This is the only curve/proof-system that verifies natively on Stellar today.
//! BN254 (CAP-0074) and on-chain Poseidon (CAP-0075) are still proposals, which
//! is why the guest circuit is compiled with `circom -p bls12381` and Poseidon
//! runs *inside* the SNARK only.
use soroban_sdk::{
    contracttype,
    crypto::bls12_381::{Fr, G1Affine, G2Affine},
    vec, Env, Vec,
};

#[derive(Clone)]
#[contracttype]
pub struct VerificationKey {
    pub alpha: G1Affine,
    pub beta: G2Affine,
    pub gamma: G2Affine,
    pub delta: G2Affine,
    pub ic: Vec<G1Affine>,
}

#[derive(Clone)]
#[contracttype]
pub struct Proof {
    pub a: G1Affine,
    pub b: G2Affine,
    pub c: G1Affine,
}

/// Verify a Groth16 proof for the given public signals.
///
/// Returns `false` on a malformed verifying key (wrong IC length) rather than
/// panicking, so the caller can map it to a domain error.
pub fn verify_groth16(env: &Env, vk: &VerificationKey, proof: &Proof, pub_signals: &Vec<Fr>) -> bool {
    let bls = env.crypto().bls12_381();

    // vk_x = ic[0] + sum(pub_signals[i] * ic[i+1])
    if pub_signals.len() + 1 != vk.ic.len() {
        return false;
    }
    let mut vk_x = vk.ic.get(0).unwrap();
    for (s, v) in pub_signals.iter().zip(vk.ic.iter().skip(1)) {
        let prod = bls.g1_mul(&v, &s);
        vk_x = bls.g1_add(&vk_x, &prod);
    }

    // e(-A, B) * e(alpha, beta) * e(vk_x, gamma) * e(C, delta) == 1
    let neg_a = -proof.a.clone();
    let vp1 = vec![env, neg_a, vk.alpha.clone(), vk_x, proof.c.clone()];
    let vp2 = vec![env, proof.b.clone(), vk.beta.clone(), vk.gamma.clone(), vk.delta.clone()];

    bls.pairing_check(vp1, vp2)
}
