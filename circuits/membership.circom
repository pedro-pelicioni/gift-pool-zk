pragma circom 2.1.6;

include "node_modules/circomlib/circuits/poseidon.circom";

// -----------------------------------------------------------------------------
// Gift Pool ZK - Circuit 1: Guest membership + nullifier
//
// A guest proves "I am one of the leaves of the guest Merkle tree" without
// revealing which leaf, and derives a deterministic nullifier so the contract
// can count each guest at most once.
//
// Compile for BLS12-381 (the curve Stellar verifies natively today via
// CAP-0059): `circom membership.circom --r1cs --wasm -p bls12381`.
//
// Public signals (snarkjs order = outputs, then public inputs):
//   [0] nullifier   (output)
//   [1] root        (public input) -> contract binds to the pool's guest_root
//   [2] poolId      (public input) -> contract binds to this pool's id
// -----------------------------------------------------------------------------

// If s == 0: out = [in0, in1]  (current node is the left child)
// If s == 1: out = [in1, in0]  (current node is the right child)
template DualMux() {
    signal input in[2];
    signal input s;
    signal output out[2];

    s * (1 - s) === 0;            // s is boolean
    out[0] <== (in[1] - in[0]) * s + in[0];
    out[1] <== (in[0] - in[1]) * s + in[1];
}

// Recompute the Merkle root from a leaf and its authentication path.
template MerkleProof(depth) {
    signal input leaf;
    signal input pathElements[depth];
    signal input pathIndices[depth];   // bit i: 0 = leaf on left, 1 = leaf on right
    signal output root;

    component hashers[depth];
    component muxes[depth];
    signal levelHash[depth + 1];
    levelHash[0] <== leaf;

    for (var i = 0; i < depth; i++) {
        muxes[i] = DualMux();
        muxes[i].in[0] <== levelHash[i];
        muxes[i].in[1] <== pathElements[i];
        muxes[i].s <== pathIndices[i];

        hashers[i] = Poseidon(2);
        hashers[i].inputs[0] <== muxes[i].out[0];
        hashers[i].inputs[1] <== muxes[i].out[1];
        levelHash[i + 1] <== hashers[i].out;
    }
    root <== levelHash[depth];
}

template Membership(depth) {
    // Private witness
    signal input secret;
    signal input pathElements[depth];
    signal input pathIndices[depth];
    // Public inputs
    signal input root;
    signal input poolId;
    // Public output
    signal output nullifier;

    // leaf = Poseidon(secret)
    component leafH = Poseidon(1);
    leafH.inputs[0] <== secret;

    // Prove membership: recomputed root must equal the public root.
    component mp = MerkleProof(depth);
    mp.leaf <== leafH.out;
    for (var i = 0; i < depth; i++) {
        mp.pathElements[i] <== pathElements[i];
        mp.pathIndices[i] <== pathIndices[i];
    }
    root === mp.root;

    // nullifier = Poseidon(secret, poolId, DOMAIN_CONTRIB)
    // Domain tag 1 separates contribution nullifiers from any future use.
    component nH = Poseidon(3);
    nH.inputs[0] <== secret;
    nH.inputs[1] <== poolId;
    nH.inputs[2] <== 1;
    nullifier <== nH.out;
}

// depth 8 -> up to 256 guests per pool
component main {public [root, poolId]} = Membership(8);
