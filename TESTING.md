# TESTING.md — morning walkthrough

Everything below is **live on Stellar testnet**. It was verified the night it was
built — with **one honest exception: the passkey / Touch ID step (§2) cannot run
headlessly**, so it is build-verified + infra-preflighted here and needs your
manual confirmation in a real browser. Contract IDs are in
[`deployments.json`](deployments.json).

## Start the app

```bash
cd frontend && npm run dev        # http://localhost:5173
```

If the pool config ever looks stale, redeploy fresh pools:

```bash
cd contracts && stellar contract build
cd ../circuits && node scripts/deploy-testnet.mjs   # rewrites deployments.json + config.json
```

## What's deployed (this build)

| Thing | Value |
|---|---|
| Mock USDC | `CCHTVHHFNT2L4F45RANHM7QAO3HU4C24H3VMEHCF5SXQN5RTO5DZHW4R` |
| GiftPool (live) | `CCRV7PO2MVZPMRHXBXVPCWZO436MU5D666FBJF5Y6OKHJZIVQDNYYS72` |
| GiftPool (settle demo) | `CAOIKIJ26WBDUIUQOV5XQYL22C65I25CFAORO4IFFUTLFU6EKOIU64GC` |
| Organizer / deployer | `GB7LVLKZYCYPTWZSEBW7OVDC2K6RFRB6ZCHBUV5DTAMMUWNOSKSHJGUC` |
| Live pool contribute window | open until **2026-07-05 ~14:20 UTC** (2-day window) |

(Contract IDs change on every redeploy; the current values are always in
`deployments.json` / `frontend/public/config.json`.)

The 8 demo invites are: Aunt Rose, Marcus (best man), Priya & Sam, Grandpa Lee,
The Okonkwos, Dana from work, Cousin Théo, Yuki. Their secrets live in
`frontend/public/config.json` (a declared demo simplification — see README trust
assumptions). The Contribute screen checks the chain and **auto-skips any guest
who already gave** (marked "— already gave"), so you'll always land on a fresh one.

---

## Manual test script

### 1. Home
Open `http://localhost:5173`. You should see the Gift Pool ZK hero, two entry cards
(guests / couple), and "This pool" stats loaded from chain (8 guests, gift range,
8% APR, unlock time).

### 2. Contribute anonymously (the core flow) — real passkey
Click **Contribute** → the invite screen.
- The "Open your invite" dropdown auto-selects an **unused** guest; used ones are
  marked "— already gave" and disabled.
- Pick an amount (or type one in range $5–$5,000), optionally add a note, click
  **Pay with card & contribute**.
- **Expected:**
  1. **"Confirm your gift with your passkey…"** — the browser prompts for a
     **passkey (Touch ID)**. The first time on this device it *creates* a passkey
     smart wallet (you may see a create prompt, then a confirm); after that it
     silently reuses that wallet and you just confirm.
  2. **"Generating your zero-knowledge proof…"** with a **live millisecond
     timer** (~300–600 ms).
  3. **"Preparing your gift…"** → **"Sending your gift to the pool…"**.
  4. A success screen: *"Your gift is in. Anonymously."*, the proof time, the
     amount, and your nullifier prefix.
- This is a real testnet transaction. The gift is sent by your **OpenZeppelin
  passkey smart wallet**; the contract checks your **secp256r1 passkey signature
  on-chain** (via the OZ WebAuthn verifier, CAP-0051) *and* the **Groth16 /
  BLS12-381** membership proof (CAP-0059). The card charge is a labelled UI mock —
  the `mock-usdc` faucet credits your wallet in place of a card processor.

> **⚠ Passkey caveat — verify this step first.** The passkey / Touch ID flow only
> runs in a real browser with a platform authenticator, so it could **not** be
> tested headlessly by the build agent — it is verified here, by you, on your Mac
> (localhost is a WebAuthn secure context). Everything *around* it is automated
> (build passes, infra preflight, proving, contract suite). If the **confirm**
> prompt at "Sending your gift…" ever errors with a WebAuthn "not allowed" /
> activation message (the assertion fires a few seconds after the button tap),
> that's a user-activation timing quirk — just click **Pay with card & contribute**
> again; the wallet already exists, so it goes straight to a single confirm.

### 3. Couple dashboard
Click **See the couple's dashboard** (or the nav link).
- **Expected:** "In the pool" total, **"Yield earned" ticking up live** (mono,
  gold), "Guests contributed: N of 8 — identities hidden", and an unlock time.
- Toggle **"See what the blockchain sees"**: a dark ledger panel showing each
  deposit with the amount visible but **the depositor redacted**. This is the
  whole privacy thesis in one click — the amounts are public, the person↔amount
  link is not.

### 4. Sign your gift (selective reveal)
If you added a note in step 2, click **Sign your gift** (it prefills the note
from your last gift in this browser). There is **no amount field** — you sign
with your name/note only. Click **Reveal my gift**.
- **Expected:** *"Your gift is signed."* Go back to the dashboard → your note now
  appears on the **mural** with your name and *"amount stays private"*. The
  ledger shows amounts without names; the mural shows names without amounts —
  nothing links a person to a value.

### 5. Settlement demo (principal + yield → couple)
On the dashboard, scroll to **Settlement demo** (a separate pre-seeded pool).
- If its 10-minute window has lapsed (it has, by morning), the button reads
  **Release to the couple**. Click it.
- **Expected:** *"✓ Released $370.00 to the couple."* — principal plus the tiny
  accrued yield, paid out on-chain. It can only ever go to the organizer.

---

## Expected FAILURES (these should NOT succeed)

These prove the ZK and the guards are load-bearing:

1. **Reuse an invite.** In the Contribute dropdown, an already-used guest is
   disabled ("— already gave"). If you force a repeat (e.g. re-run the same
   invite via the CLI), the contract rejects it with **`NullifierAlreadyUsed`**.
   The nullifier stops double-counting.
2. **Reveal with the wrong details.** On the Reveal screen, change the note to
   something you didn't commit and submit. **Expected:** *"No matching gift
   found…"* (`RevealNotFound`). Only the exact committed `(secret, message)`
   opens.
3. **Settle the live pool early.** The live pool doesn't unlock for 2 days; its
   settle path returns **`TooEarlyToSettle`** until then. (The settle-demo pool is
   the one you settle in step 5.)
4. **Invalid proof.** Covered by the contract test suite: a proof whose public
   signals don't match is rejected with **`InvalidProof`**; a wrong Merkle root
   with **`RootMismatch`**.

---

## Automated tests

```bash
# Contract: 14 tests incl. REAL on-chain Groth16/BLS12-381 verification
cd contracts && cargo test

# Circuits: valid proof verifies; leaf-outside-tree fails; nullifier binding;
#           derangement valid + soundness (fixed point / non-permutation rejected)
cd ../circuits && npm test

# Frontend: headless proving smoke (proof verifies, byte layouts correct)
cd ../frontend && npm run smoke

# Frontend: full LIVE testnet contribution end-to-end (prove → fund → contribute
#           → reveal → replay-rejected). Exercises the contract + proof + client
#           bindings with a plain keypair as `from`.
npm run e2e

# Frontend: passkey infra preflight — OZ WebAuthn/Ed25519 verifiers + smart-account
#           WASM live on testnet + config wired.
npm run passkey:preflight
```

All green as of this build. The **passkey contribution itself (§2) is the one
manual step** — a platform authenticator (Touch ID) can't run in Node, so it is
verified in-browser, not by an automated test. The `npm run e2e` above proves the
same contract/proof path end-to-end using a plain keypair signer.

---

## If something looks broken

- **Config won't load / stale pool:** redeploy (see top). `config.json` is
  regenerated with fresh contract IDs and invites.
- **`friendbot` rate-limited:** the e2e/contribute funds a throwaway account via
  friendbot; if it 429s, wait a minute and retry.
- **Events (mural / blockchain view) empty:** testnet prunes events after ~24h.
  Reveals/contributions from a fresh session always show; older ones may age out.
- **Nothing degrades the design silently** — if a step can't run, it says so on
  screen rather than pretending.
