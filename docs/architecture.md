# Architecture — Gift Pool ZK

How a private group-gift pool works end to end: the components, the anonymous
contribution flow, the zero-knowledge membership proof, the pool lifecycle, and
the privacy model. Every diagram here matches the shipped code — the contract in
[`contracts/gift-pool/`](../contracts/gift-pool/), the circuit in
[`circuits/membership.circom`](../circuits/membership.circom), and the browser
data layer in [`frontend/src/lib/giftpool.js`](../frontend/src/lib/giftpool.js).

> **Curve note (non-negotiable):** everything is **BLS12-381**, not BN254.
> Stellar verifies BLS12-381 pairings natively today ([CAP-0059](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0059.md)).
> Poseidon runs **only inside** the SNARK; the contract never hashes Poseidon
> on-chain — it compares the Merkle **root** as a public input.

---

## 1. System overview

```mermaid
flowchart LR
    subgraph Browser["Guest browser (nothing trusted server-side)"]
        SEC["secret + Merkle path<br/>(only this browser knows)"]
        SNARK["snarkjs · Groth16<br/>BLS12-381 · ~400 ms"]
        WALLET["passkey smart wallet<br/>(OZ Smart Account · secp256r1)"]
    end

    subgraph Chain["Stellar testnet"]
        POOL["GiftPool contract<br/>embedded verifying key"]
        HOST["Stellar host fn<br/>verify_groth16 · BLS12-381"]
        USDC["Mock USDC (SEP-41)"]
    end

    COUPLE["Julia & Pedro<br/>(organizer)"]

    SEC --> SNARK
    SNARK -->|"proof + [nullifier, root, poolId]"| POOL
    WALLET -->|"submits tx"| POOL
    POOL -->|"pairing check"| HOST
    POOL <-->|"escrow transfer"| USDC
    POOL -->|"settle: principal + yield"| COUPLE
```

The guest's identity never leaves the browser. What reaches the chain is a proof
that says *"one of the real guests, counted once"* — not **which** guest.

---

## 2. The anonymous contribution flow

This is the core interaction. Stages map 1:1 to the UI states in
[`Invite.jsx`](../frontend/src/screens/Invite.jsx) and the calls in
[`giftpool.js`](../frontend/src/lib/giftpool.js).

```mermaid
sequenceDiagram
    autonumber
    participant G as Guest browser
    participant K as Passkey wallet<br/>(OZ Smart Account)
    participant P as GiftPool (Soroban)
    participant V as OZ WebAuthn verifier
    participant H as Stellar host
    participant U as Mock USDC

    Note over G: The card charge is a UI mock; the passkey + gift are real.
    G->>K: create / connect passkey (Touch ID)
    G->>G: proveMembership() — snarkjs.fullProve, ~400 ms
    Note over G: outputs proof + public signals [nullifier, root, poolId]
    G->>U: faucet test USDC → the wallet address
    G->>P: contribute(from = wallet, proof, pub_signals, amount, reveal_c)
    P->>K: from.require_auth() — the wallet must authorize
    K->>V: verify secp256r1 passkey signature (CAP-0051)
    V-->>K: ok
    P->>P: root == guest_root ? nullifier unused ? amount in range ? before event_date ?
    P->>H: verify_groth16(vk, proof, public signals)
    H-->>P: pairing check ok (CAP-0059)
    P->>U: transfer amount (wallet → escrow)
    P->>P: mark nullifier used · store reveal commitment
    P-->>G: contribution #n accepted
    Note over G,U: fee paid by a friendbot-funded submitter — the wallet only authorizes
```

**The passkey wallet vs. anonymity.** The gift is sent by the guest's OpenZeppelin
Smart Account, authorized by a WebAuthn passkey (Touch ID) — no seed phrase, no
keypair to manage. Funding-side linkability is the same boundary every privacy
pool has (Tornado included): the ZK proof carries "a real, authorized guest,
counted once," while the wallet address is a funding-layer concern. Each guest
gives once (the nullifier enforces it), so a per-guest wallet stays within that
declared boundary. Fees are paid by a friendbot-funded submitter today;
OpenZeppelin Relayer fee sponsorship (so the guest needs no XLM) is roadmap.

---

## 3. The membership proof (Circuit 1)

`membership.circom` proves two things about a secret the guest holds, and outputs
exactly three public signals — no identity among them.

```mermaid
flowchart TD
    SECRET["guest secret"]
    SECRET --> LEAF["leaf = Poseidon(secret)"]
    LEAF --> TREE{"leaf ∈ Merkle tree?<br/>depth 8 · up to 256 guests"}
    PATH["Merkle path<br/>(private witness)"] --> TREE
    TREE -->|proven in-circuit| ROOT["root"]
    SECRET --> NULL["nullifier =<br/>Poseidon(secret, poolId, 1)"]
    POOLID["poolId"] --> NULL

    ROOT --> PUB["Public signals<br/>[nullifier, root, poolId]"]
    NULL --> PUB
    POOLID --> PUB

    PUB --> CHECK["Contract binds:<br/>root == guest_root<br/>poolId == pool_id<br/>nullifier not seen before"]
```

- **Membership** without revealing which leaf: the circuit recomputes the root
  from `leaf` + the private path and exposes only the `root`.
- **Counted once**: the `nullifier` is a deterministic function of the secret and
  the pool. Same guest + same pool ⇒ same nullifier ⇒ the contract's second
  contribution is rejected. The nullifier changes **iff the secret changes** (a
  pinned circuit test).
- ~5.2k constraints, sub-second proving in the browser.

Public-signal order is `[nullifier, root, pool_id]` — snarkjs emits circuit
**outputs** first, then public **inputs**. The contract reads them in exactly
that order.

---

## 4. Pool lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open: init(config, embedded VK)
    Open --> Open: contribute() · one per nullifier,<br/>amount in range, before event_date
    Open --> Matured: block time ≥ event_date
    Matured --> Settled: settle() · permissionless trigger,<br/>pays principal + yield → organizer only
    Settled --> [*]

    Open --> Open: reveal(secret, message) · giver-controlled
    Matured --> Matured: reveal(secret, message) · still allowed
    note right of Settled
        Funds can ONLY ever go to the couple.
        No custodian, no early exit.
    end note
```

Two independent axes:

- **Money axis:** `contribute` (before the date) → escrow accrues mock yield →
  `settle` (on/after the date) releases principal + yield **to the organizer, and
  only the organizer**. `settle` is permissionless to *trigger* so the pot can't
  get stuck if the couple forgets — but the destination is fixed to the couple.
- **Disclosure axis:** `reveal` is entirely the **giver's** choice, any time. It
  discloses a name/message and **never an amount**.

---

## 5. Privacy model — what the blockchain sees

The product's whole point is breaking the **person ↔ amount** link. It does this
by keeping names and amounts on two separate surfaces that never join.

```mermaid
flowchart TB
    subgraph Ledger["Raw ledger (public)"]
        L1["contribution #1 — $250"]
        L2["contribution #2 — $50"]
        L3["contribution #3 — $500"]
        LN["…amounts visible, NO names"]
    end

    subgraph Mural["The mural (opt-in reveals)"]
        M1["Aunt Rose: 'So happy for you both!'"]
        M2["Marcus: 'Best man, best day.'"]
        MN["…names + messages, NO amounts"]
    end

    PERSON["A specific person"]
    PERSON -.->|"link is BROKEN<br/>by the ZK proof"| L2
    PERSON --> M1

    Ledger -->|"the toggle contrasts the two"| DASH["Couple dashboard"]
    Mural --> DASH
```

- The **ledger** shows amounts with identities redacted (the depositor is an
  ephemeral account).
- The **mural** shows names/messages that givers chose to reveal — but the reveal
  commitment is `sha256(secret ‖ message)`, binding **no amount**, so signing a
  gift can never recreate the link the product exists to break.
- The **"See what the blockchain sees"** toggle in the dashboard puts these
  side by side — that contrast *is* the demo.

---

## 6. Trust boundaries (declared, not hidden)

```mermaid
flowchart LR
    subgraph Enforced["Enforced by the protocol"]
        E1["Only real guests can contribute<br/>(Merkle membership)"]
        E2["Each guest counts once<br/>(nullifier)"]
        E3["Funds only ever reach the couple<br/>(settle destination fixed)"]
        E4["Amount hidden from name<br/>(reveal binds no amount)"]
    end

    subgraph Declared["Declared v1 assumptions (roadmap)"]
        D1["Organizer generates secrets<br/>→ guest-derived secret (prod)"]
        D2["Funding account is linkable<br/>→ passkey wallet + fee sponsor"]
        D3["Amounts visible on ledger<br/>→ Confidential Token wrapper"]
        D4["Yield is mock APR<br/>→ Blend / DeFindex via Strategy"]
    end
```

The left column is cryptographically enforced today and covered by tests + live
on testnet. The right column is honest v1 simplification with a named production
path — see the "What's real vs. mocked" table in the [README](../README.md).
