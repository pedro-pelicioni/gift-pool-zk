# Gift Pool ZK

**Social money, without the awkward.**

Private group-gift pools on Stellar. Guests contribute to a wedding fund (or a
Secret Santa) **anonymously** — a zero-knowledge proof shows a contributor is on
the guest list without revealing *which* guest. The pool **earns yield** until
the event, and each giver decides individually whether to ever **reveal** their
name and message.

> Every group gift exposes who gave what. The intern gave $20, the boss gave
> $500, and everyone saw. Gift Pool ZK breaks the link between a person and their
> amount — the part that actually causes the awkwardness.

Built for the **Stellar Hacks: Real-World ZK** hackathon.

---

## What works right now (live on testnet)

This is not a mockup. The full lifecycle runs on Stellar **testnet** with real
Groth16/BLS12-381 verification on-chain:

- **Contribute anonymously** — the membership proof is generated **in the
  browser** (~400 ms) and verified on-chain. The gift is submitted by a fresh
  ephemeral account; the proof only certifies "one of the real guests, counted
  once." (A real passkey smart wallet is wired but disabled, see below.)
- **Escrow + yield** — funds are held by the contract and accrue a mock
  deterministic yield until the event date.
- **Settle** — after the date, anyone can release **principal + yield**, and it
  can only ever go to the organizer.
- **Selective reveal** — a giver can later open a commitment to attach their
  name/message — **never their amount**. Only they hold the secret; no one can
  reveal it for them. The ledger shows amounts without names; the mural shows
  names without amounts; nothing links a person to a value.
- **"See what the blockchain sees"** — a one-click toggle contrasting the raw
  ledger (amounts visible, identities redacted) with the couple's dashboard.

Deployed contract IDs are in [`deployments.json`](deployments.json). A
click-by-click walkthrough (with expected results, including the failure cases)
is in [`TESTING.md`](TESTING.md).

---

## Positioning: the proof is the ticket, not the project

Merkle-membership-plus-nullifier is being commoditized inside the Stellar
ecosystem itself (Zarf Protocol; teams porting the same primitive). So we treat
**Circuit 1 (membership + nullifier) as table stakes** — every competent team
has one. The project is the four things no starter code gives you:

1. **Contributor-controlled selective disclosure.** The reveal key belongs to the
   *giver*, not the organizer or the protocol, and it discloses a name/message
   but **never an amount** — so signing a gift can't recreate the person↔value
   link the product exists to break. Absent from every "private claim" system,
   because there nobody wants to reveal.
2. **Yield escrow with share accounting** designed so that hiding amounts later
   (v2) doesn't leak them back through yield-by-difference.
3. **A blind derangement circuit** (Secret Santa) — a proof that a permutation is
   valid and fixed-point-free, hidden even from the organizer. No starter code in
   the ecosystem has this.
4. **Product execution** — the guest flow with zero crypto words, the mural, the
   blockchain-view toggle, the landing page.

---

## The critical technical decision: BLS12-381, not BN254

Circom defaults to BN254 and most tutorials assume it. **On Stellar today that
proof is unverifiable on-chain.** Stellar verifies **BLS12-381** pairings
natively ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md),
Protocol 22+). BN254 host functions (CAP-0074) and on-chain Poseidon (CAP-0075)
are still *proposals*. So:

- Circuits are compiled with **`circom -p bls12381`**.
- **Poseidon runs only *inside* the SNARK.** The contract never hashes Poseidon
  on-chain; it compares the Merkle **root** as a public input.
- The reveal commitment is `sha256(secret ‖ message)` — a real host function, so
  the contract recomputes it on-chain today, and it binds **no amount** (which
  would otherwise leak in the public reveal-tx args).

Getting this right required two non-obvious things, both pinned by executable
tests so they can't silently regress:

- The JS Poseidon must mirror circomlib's **optimized** permutation over the BLS
  field (not the reference one) to match the circuit byte-for-byte
  (`circuits/lib/poseidon-bls.mjs`, verified in `circuits/test/`).
- soroban-sdk expects G2 `Fp2` coefficients **c1-first**; the other order fails
  with "point not on curve" (pinned in `tools/snarkjs-to-soroban.mjs` + the
  contract's on-chain verification test).

---

## Architecture

The full picture — components, the membership proof, the lifecycle, and the
privacy model — is in [`docs/architecture.md`](docs/architecture.md). The core
anonymous-contribution flow:

```mermaid
sequenceDiagram
    autonumber
    participant G as Guest browser
    participant P as GiftPool (Soroban)
    participant H as Stellar host (BLS12-381)
    participant O as Julia & Pedro (organizer)

    Note over G: secret + Merkle path never leave the browser
    G->>G: snarkjs.fullProve (BLS12-381) ~400 ms
    G->>P: contribute(proof, [nullifier, root, poolId], amount, reveal_c)
    P->>P: bind root == guest_root, poolId == pool_id, nullifier unused
    P->>H: verify_groth16(proof, public signals)
    H-->>P: pairing check ok (CAP-0059)
    P->>P: transfer USDC → escrow · register reveal commitment
    O->>P: settle() after event_date
    P->>O: principal + yield (only ever the organizer)
    G->>P: reveal(secret, msg) — optional, giver-controlled
    P-->>G: sha256 recompute == commit → publish name/message, never amount
```

- **Membership circuit** (`circuits/membership.circom`): proves `leaf =
  Poseidon(secret)` is in the guest Merkle tree (depth 8, up to 256 guests) and
  derives `nullifier = Poseidon(secret, poolId, 1)`. ~5.2k constraints, sub-second
  proving.
- **GiftPool contract** (`contracts/gift-pool/`): embeds the verifying key,
  binds public inputs to *this* pool, enforces one-contribution-per-nullifier,
  the min/max range, the event-date window, escrow, mock yield, settlement, and
  reveal.
- **Derangement circuit** (`circuits/derangement.circom`): the Secret Santa
  differentiator (below).

---

## The derangement circuit (blind Secret Santa)

The organizer proves a secret assignment `sigma` over N participants is a valid
**derangement** — a bijection with **no fixed point** (`sigma[i] != i`) —
consistent with N public envelope commitments, **without revealing `sigma`**.

- **Permutation** without a random challenge: the inverse is supplied as a
  witness and the circuit checks `sigmaInv[sigma[i]] == i` for all `i`. With each
  `sigma[i]` range-checked into `[0,N)`, that single composition forces `sigma`
  to be injective, hence bijective.
- **No fixed point:** `(sigma[i] - i)` is constrained to be invertible.
- **Envelope binding:** `commit[i] = Poseidon(sigma[i], r[i])` are the public
  outputs; off-circuit, each participant's assignment is encrypted to their key
  and bound to its commitment.

Trust assumption (declared): the dealer knows `sigma` but proves it didn't cheat
the structure. A dealer-free MPC shuffle is roadmap. This circuit is verified
end-to-end (valid proof verifies; a fixed point and a non-permutation are both
rejected) via `circuits/scripts/prove-derangement.mjs`.

---

## Design decisions & trust boundaries (read before you ask)

We write the jury's hardest questions down here, on purpose.

- **"Isn't this a generic Merkle-claim with a wedding skin?"** The membership
  proof is *deliberately* commodity — it's the ticket. The original parts are
  contributor-controlled reveal, yield escrow with leak-resistant share
  accounting, and the derangement circuit (which no ecosystem starter code has).
- **"The depositing account can be traced to a person (funding-side
  linkability)."** Correct, and it's the same boundary every privacy pool has,
  Tornado included. The ZK proof carries "a real, authorized guest, counted
  once"; unlinkability of the *funding* account is a network/funding-layer
  concern (ephemeral accounts, fee sponsorship, later the confidential-token
  wrapper). Stated, not hidden.
- **"The organizer generates the secrets, so they can de-anonymize."** Guests now
  join with a private **invite code**, and the secret is derived from it **in the
  browser** (`sha256(code)` reduced into the BLS field, see
  `frontend/src/lib/invite-code.mjs`). The **public config ships no secret and no
  nullifier**, only Merkle commitments, so nothing is exposed to the world. The
  organizer who issued the codes can still correlate (the trust every invite
  system has); folding a guest-only passphrase into the derivation closes that and
  is roadmap. Up to 256 guests per pool (circuit depth 8).
- **"Amounts are visible on the ledger."** By design in v1 — the social harm is
  the person↔amount *link*, which the proof breaks. v2 composes with the SDF
  **Confidential Token** wrapper (developer preview) to hide amounts too.
- **"Small anonymity set."** It's the size of the guest list — exactly the
  socially relevant set. Nobody outside the wedding cares; inside it, 80 guests
  is an excellent set.
- **"Why blockchain for this?"** Escrow with no custodian (the organizer can't
  run off with the pot), yield with no intermediary, and public proof of the
  pot's honesty. No wedding-registry site offers all three.

---

## What's real vs. mocked

| Piece | Status |
|---|---|
| Membership circuit + Groth16/BLS12-381 verification on-chain | **Real**, verified in unit tests and live on testnet |
| Nullifier double-spend prevention, range, event-date, settle, reveal | **Real**, covered by tests + live |
| Derangement circuit | **Real** proof, verified off-chain + soundness tests (not yet wired into a contract) |
| In-browser proving | **Real** (snarkjs WASM, ~400 ms) |
| Yield strategy | **Mock** — deterministic APR paid from a pre-funded reserve. `Strategy` interface is defined; Blend/DeFindex adapter is roadmap. Declared per hackathon rules. |
| USDC | **Mock** testnet token (`mock-usdc`) with an open faucet, so the simulated card charge credits test balances. Real on/off-ramp (Pix via Etherfuse) is roadmap. |
| Wallet | **Real passkey smart wallet** — OpenZeppelin Smart Account (secp256r1) on testnet, release-matched to `smart-account-kit@0.2.10` (account WASM `a12e8fa9`). The guest authorizes with a WebAuthn passkey (Touch ID), verified on-chain ([CAP-0051](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0051.md)); the kit's friendbot-funded deployer pays fees. Falls back to a fresh ephemeral account if no platform authenticator is present, so the gift always lands. |
| Card charge | **UI mock**, clearly labeled — the `mock-usdc` faucet stands in for a card processor. The passkey and the on-chain gift above it are real. |

---

## Roadmap

- **Confidential amounts** via the SDF Confidential Token wrapper (hide amounts,
  not just identities) — the share accounting is already built for it.
- **Dealer-free Secret Santa** via an MPC shuffle (remove the dealer trust
  assumption).
- **OAuth/JWT-in-circuit** identity (Zarf/zkLogin style) to replace magic links.
- **Real yield** via Blend or DeFindex through the `Strategy` interface.
- **Passkey smart wallets** (re-enable once a matching OpenZeppelin Smart Account
  is deployed to testnet) plus **fee sponsorship** (OpenZeppelin Relayer) and a
  **fiat on/off-ramp** (Pix via Etherfuse), so a guest never sees a crypto word
  nor needs testnet XLM.

---

## Repo layout

```
circuits/        Circom circuits (BLS12-381), trusted setup, JS proving + tree helpers
  membership.circom      Circuit 1: guest membership + nullifier
  derangement.circom     Circuit 3: blind Secret Santa
  lib/poseidon-bls.mjs   Poseidon over BLS12-381 (matches the circuit, tested)
  build.sh               compile + Groth16 trusted setup (dev ceremony)
  scripts/               prove / deploy / prove-derangement
  test/                  circuit tests (poseidon match, membership soundness)
contracts/       Soroban contracts (Rust)
  gift-pool/             the GiftPool contract (+ embedded VK, verifier, tests)
  mock-usdc/             declared mock USDC for the testnet demo
tools/           snarkjs → soroban byte-layout converter
frontend/        React app (guest flow, dashboard, blockchain-view, reveal)
landing/         marketing landing page (self-contained)
```

## Build & run

Prereqs: Rust + `wasm32` target, Node 20+, the Stellar CLI, and `circom` +
`snarkjs`.

```bash
# 1. Circuits: compile + trusted setup + a real proof
cd circuits && npm install && ./build.sh membership && node scripts/prove.mjs

# 2. Contracts: full test suite (incl. real on-chain Groth16 verification)
cd ../contracts && cargo test

# 3. Regenerate the embedded VK + test fixtures from the circuit
node ../tools/snarkjs-to-soroban.mjs build/membership gift-pool/src   # (from circuits/)

# 4. Deploy to testnet + seed demo pools (writes deployments.json + config.json)
cd ../circuits && node scripts/deploy-testnet.mjs

# 5. Frontend
cd ../frontend && npm install && npm run dev        # http://localhost:5173
npm run e2e     # live testnet contribution end-to-end
```

The trusted setup is a single-contributor **dev ceremony** (fixed entropy for
reproducibility). Production needs a real multi-party ceremony.
