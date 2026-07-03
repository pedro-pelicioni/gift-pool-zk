pragma circom 2.1.6;

include "node_modules/circomlib/circuits/poseidon.circom";

// Sanity circuit used only to confirm the JS Poseidon (BLS12-381) matches the
// in-circuit Poseidon when compiled with `-p bls12381`.
template PoseidonTest() {
    signal input a;
    signal input b;
    signal output h1;   // Poseidon(1)([a])
    signal output h2;   // Poseidon(2)([a, b])

    component p1 = Poseidon(1);
    p1.inputs[0] <== a;
    h1 <== p1.out;

    component p2 = Poseidon(2);
    p2.inputs[0] <== a;
    p2.inputs[1] <== b;
    h2 <== p2.out;
}

component main = PoseidonTest();
