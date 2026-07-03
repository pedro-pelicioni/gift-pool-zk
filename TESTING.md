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
| Mock USDC | `CB5Z5IUETW73VDXPJR22G6ENVVRS6RUYGN6RJEFM6ZUCM6H63NF6PUMO` |
| GiftPool (live) | `CDVEFD5ONFBEIRQ33R4GKC2XO52PNEATFQJKN3JVXP6FVWV23CDT5C7G` |
| GiftPool (settle demo) | `CD4EB2MDV5ZIK2DNCJOQ54ULU6EF3SCLM5YQM5CDBUHAIBE4OKGHUVES` |
| Organizer / deployer | `GB7LVLKZYCYPTWZSEBW7OVDC2K6RFRB6ZCHBUV5DTAMMUWNOSKSHJGUC` |
| Guests in the pool | **48** (demo codes = numbers **1–48**; real codes in `circuits/invite-codes.json`) |
| Live pool contribute window | open **~30 days** from the last deploy |

(Contract IDs change on every redeploy; the current values are always in
`deployments.json` / `frontend/public/config.json`.)

Guests join with a private **invite code** (`<index>.<hex>`). The secret is derived
from the code **in the browser**; the public `config.json` ships only Merkle
commitments, **never a secret or nullifier**. The 48 codes for this deploy live in
`circuits/invite-codes.json` (gitignored; the organizer distributes them). Example:
Aunt Rose = `0.f1bb3011c120084674416b72401ab5cd`. A guest opens their personal link
`#/invite?c=<code>`; each guest can give once (the contract rejects a reused code).

---

## Manual test script

### 1. Home
Open `http://localhost:5173`. You should see the Gift Pool ZK hero, two entry cards
(guests / couple), and "This pool" stats loaded from chain (48 guests, gift range,
8% APR, unlock time).

### 2. Contribute anonymously (the core flow)
Click **Contribute**. The code box is prefilled with **`1`** (demo mode), which
resolves to a guest ("Welcome, Aunt Rose. Your secret is derived here, in your
browser."). **Judges: type any number `1`–`48`** to play a different guest. (A real
guest instead opens their private link `#/invite?c=<code>` from
`circuits/invite-codes.json`.)
- Pick an amount (or type one in range $5–$5,000), optionally add a note, click
  **Pay with card & contribute**.
- **Expected:** **"Confirm your gift with your passkey…"** (Touch ID, see the note
  below) → **"Generating your zero-knowledge proof…"** with a **live millisecond
  timer** (~300–600 ms) → **"Preparing your gift…"** → **"Sending your gift to the
  pool…"** → a success screen: *"Your gift is in. Anonymously."*, the proof time,
  the amount, and your nullifier prefix.
- This is a real testnet transaction: the membership proof was generated in your
  browser and **verified on-chain** by the contract's **Groth16 / BLS12-381**
  pairing check (CAP-0059). The card charge is a labelled UI mock (the `mock-usdc`
  faucet credits your wallet in place of a card processor).

> **Passkey (Touch ID).** The gift is authorized by a real WebAuthn passkey smart
> wallet (OpenZeppelin Smart Account, secp256r1, verified on-chain via CAP-0051).
> First time on a device it creates the passkey (a create prompt, then a confirm);
> after that it silently reuses it and you just confirm. If **no platform
> authenticator** is present, or you cancel, it **falls back to a fresh ephemeral
> account** after a short wait, so the gift always lands, same ZK guarantee either
> way. The biometric ceremony only runs in a real browser, so it is your manual
> test on your Mac (localhost is a WebAuthn secure context).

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

# Frontend: invite-code derivation cross-check — resolveInvite (browser) reproduces
#           exactly what the deploy script built (secret < r, path reconstructs root).
npm run test:invite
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
