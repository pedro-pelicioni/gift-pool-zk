pragma circom 2.1.6;

include "node_modules/circomlib/circuits/poseidon.circom";
include "node_modules/circomlib/circuits/comparators.circom";

// -----------------------------------------------------------------------------
// Gift Pool ZK - Circuit 3: Blind Secret Santa (derangement)
//
// The organizer (dealer) proves that a secret assignment sigma is a valid
// derangement of N participants -- a bijection with no fixed point
// (sigma[i] != i) -- and that it is consistent with N public envelope
// commitments, WITHOUT revealing sigma. Nobody, not even the organizer in the
// published artifact, learns who drew whom from the proof.
//
// Soundness of "sigma is a permutation" comes from supplying its inverse as a
// witness and checking sigmaInv[sigma[i]] == i for all i: with each sigma[i]
// range-checked into [0, N), that single composition forces sigma to be
// injective, hence bijective on a finite set. No random challenge / Fiat-Shamir
// needed.
//
// Compile for BLS12-381: `circom derangement.circom --r1cs --wasm -p bls12381`.
// Public signals: the N envelope commitments (outputs).
// -----------------------------------------------------------------------------

// Return a[idx] for idx guaranteed in [0, N) (dynamic array read via one-hot).
template Selector(N) {
    signal input a[N];
    signal input idx;
    signal output out;

    component eq[N];
    signal terms[N];
    signal acc[N + 1];
    acc[0] <== 0;
    for (var j = 0; j < N; j++) {
        eq[j] = IsEqual();
        eq[j].in[0] <== idx;
        eq[j].in[1] <== j;
        terms[j] <== eq[j].out * a[j];
        acc[j + 1] <== acc[j] + terms[j];
    }
    out <== acc[N];
}

template Derangement(N) {
    // Private witness
    signal input sigma[N];     // sigma[i] = the person i must give to
    signal input sigmaInv[N];  // inverse permutation (witness)
    signal input r[N];         // per-envelope blinding factors
    // Public outputs: the envelope commitments
    signal output commit[N];

    // 1. Range: sigma[i], sigmaInv[i] in [0, N).
    component ltS[N];
    component ltI[N];
    for (var i = 0; i < N; i++) {
        ltS[i] = LessThan(8);
        ltS[i].in[0] <== sigma[i];
        ltS[i].in[1] <== N;
        ltS[i].out === 1;

        ltI[i] = LessThan(8);
        ltI[i].in[0] <== sigmaInv[i];
        ltI[i].in[1] <== N;
        ltI[i].out === 1;
    }

    // 2. Permutation: sigmaInv[sigma[i]] == i (forces sigma to be a bijection).
    component sel[N];
    for (var i = 0; i < N; i++) {
        sel[i] = Selector(N);
        for (var j = 0; j < N; j++) sel[i].a[j] <== sigmaInv[j];
        sel[i].idx <== sigma[i];
        sel[i].out === i;
    }

    // 3. Derangement: sigma[i] != i, i.e. (sigma[i] - i) is invertible.
    signal diff[N];
    signal diffInv[N];
    for (var i = 0; i < N; i++) {
        diff[i] <== sigma[i] - i;
        diffInv[i] <-- 1 / diff[i];
        diff[i] * diffInv[i] === 1;
    }

    // 4. Envelope commitments: commit[i] = Poseidon(sigma[i], r[i]).
    component p[N];
    for (var i = 0; i < N; i++) {
        p[i] = Poseidon(2);
        p[i].inputs[0] <== sigma[i];
        p[i].inputs[1] <== r[i];
        commit[i] <== p[i].out;
    }
}

// N = 8 participants (blueprint targets N <= 16).
component main = Derangement(8);
