#!/usr/bin/env bash
# Compile a circuit for BLS12-381 and run a Groth16 trusted setup.
#
# DEV CEREMONY ONLY: this uses single-contributor, fixed-entropy setup so the
# build is reproducible for the hackathon. A production deployment must run a
# real multi-party Powers-of-Tau + phase-2 ceremony (see README trust
# assumptions).
#
# Usage: ./build.sh [circuit_name]   (default: membership)
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.cargo/bin:$PATH"

CIRCUIT="${1:-membership}"
PTAU_POWER=14                         # 2^14 = 16384 constraints headroom
BUILD="build/${CIRCUIT}"
PTAU="build/pot${PTAU_POWER}_final.ptau"

echo "==> Compiling ${CIRCUIT}.circom for BLS12-381"
mkdir -p "${BUILD}"
circom "${CIRCUIT}.circom" --r1cs --wasm --sym -p bls12381 -o "${BUILD}"

# Shared Powers of Tau (BLS12-381), reused across circuits.
if [ ! -f "${PTAU}" ]; then
  echo "==> Powers of Tau (power ${PTAU_POWER}, bls12-381) — one-time, cached"
  snarkjs powersoftau new bls12-381 "${PTAU_POWER}" build/pot_0000.ptau -v
  snarkjs powersoftau contribute build/pot_0000.ptau build/pot_0001.ptau \
    --name="hushfund-dev-ptau" -e="hushfund phase1 dev entropy do not use in prod"
  snarkjs powersoftau prepare phase2 build/pot_0001.ptau "${PTAU}" -v
  rm -f build/pot_0000.ptau build/pot_0001.ptau
else
  echo "==> Reusing cached ${PTAU}"
fi

echo "==> Groth16 phase-2 setup for ${CIRCUIT}"
snarkjs groth16 setup "${BUILD}/${CIRCUIT}.r1cs" "${PTAU}" "${BUILD}/${CIRCUIT}_0000.zkey"
snarkjs zkey contribute "${BUILD}/${CIRCUIT}_0000.zkey" "${BUILD}/${CIRCUIT}_final.zkey" \
  --name="hushfund-dev-phase2" -e="hushfund phase2 dev entropy do not use in prod"
snarkjs zkey export verificationkey "${BUILD}/${CIRCUIT}_final.zkey" "${BUILD}/verification_key.json"
rm -f "${BUILD}/${CIRCUIT}_0000.zkey"

echo "==> Done. Artifacts in ${BUILD}/"
ls -1 "${BUILD}"
