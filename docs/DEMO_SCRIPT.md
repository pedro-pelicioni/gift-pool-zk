# Gift Pool ZK — 3-minute demo video script

**Framing:** the wedding gift pool is a *skin*. The real project is a **privacy
primitive**: prove you belong to a private group and act, exactly once, unlinkably,
with optional later disclosure. The wedding is the simplest way to *show* it.

Total ≈ 3:00. Voiceover ≈ 420 words. Cut the roadmap first if you run long.

---

### 0:00 – 0:22 · The problem (universal)

> **On screen:** the landing hero, then a quick collage: a wedding registry, a
> workplace, a donation page.

**VO:** "Every time money moves in a group, who gave what becomes visible. The
intern gave twenty dollars, the boss gave five hundred, and everyone saw. That
comparison, the link between a person and an amount, is what creates the
awkwardness, the pressure, the judgment. And on a blockchain, it's worse: every
payment is public, forever."

### 0:22 – 0:48 · What we built today

> **On screen:** open the app. `Contribute` screen.

**VO:** "So we built Gift Pool ZK. A shared gift pool where guests give
**anonymously**. You open your invite, choose an amount, and confirm. A
zero-knowledge proof shows you're a real, invited guest, counted once, without
revealing *which* guest. The money pools together and earns yield until the big
day."

### 0:48 – 1:30 · Show it live (real, on Stellar)

> **On screen:** type a code, "Welcome, Aunt Rose." Click **Pay with card &
> contribute**. Touch ID prompt. The **live proof timer** (~400 ms). Success
> screen.

**VO:** "This is live on Stellar testnet, with real proofs. Watch: the guest
confirms with a **passkey**, Touch ID, no seed phrase, no wallet to install. The
zero-knowledge proof is generated **in the browser** in about four hundred
milliseconds, and verified **on-chain** by a BLS12-381 pairing check. The gift
lands, anonymously."

> **On screen:** Couple dashboard. Toggle **"See what the blockchain sees."**

**VO:** "The couple sees the total and the yield ticking up, but never who gave
what. And here's the whole idea in one click: the raw ledger shows the amounts,
but every depositor is redacted. The mural shows names and notes that givers chose
to reveal, but never an amount. Amounts are public; the person-to-amount link is
gone."

### 1:30 – 2:05 · The primitive (this is the real project)

> **On screen:** a simple diagram: PRIVATE SET → prove membership → act once →
> optional reveal. Then the "wedding" skin sliding off to reveal the primitive.

**VO:** "But the wedding is just a skin. Underneath is a primitive you can point
at almost anything: **prove you belong to a private group, act exactly once,
stay unlinkable, and disclose later only if you choose.** The membership proof is
the ticket. The real value is contributor-controlled disclosure that never leaks
an amount, yield escrow built so hiding amounts later won't leak them back, and a
blind Secret-Santa circuit that proves a fair draw without anyone, even the
organizer, seeing it."

### 2:05 – 2:40 · Roadmap: where it goes

> **On screen:** swap the "wedding" skin for: PAYROLL, DONATIONS, AIRDROPS,
> VOTING, CAP TABLES.

**VO:** "Keep the primitive, change the skin. Private **payroll** and grants,
recipients claim to fresh wallets with no on-chain identity. Anonymous
**donations** and community dues, so no one is ranked by what they can afford.
Stealth **airdrops**, private **cap tables**, unlinkable **voting**. Same core
every time. Next on our roadmap: hiding the amounts too with confidential tokens, a
dealer-free Secret Santa over MPC, email-based identity proven in-circuit, and a
fiat on-ramp so a user never sees a crypto word."

### 2:40 – 3:00 · Close (who it affects)

> **On screen:** back to the clean hero, logo, "Built on Stellar."

**VO:** "Anywhere money moves in a group, weddings, workplaces, charities, DAOs,
someone is exposed. That's billions of people and nearly every organization. Gift
Pool ZK is the friendly face. The privacy primitive underneath is the point.
Built on Stellar. Thanks for watching."

---

## Shot list (for capture)

1. Landing hero (clean, white).
2. `#/invite?c=1` → "Welcome, Aunt Rose" → amount → contribute → passkey → **proof
   timer** → success. (This is the money shot; make the timer visible.)
3. Dashboard: total + live yield, then the **"See what the blockchain sees"**
   toggle (ledger redacted vs mural names). This is the thesis in one gesture.
4. Optional: the Settlement demo paying **principal + yield** to the couple.
5. Primitive diagram + roadmap skins (slides, not the app).

**Tips:** record the proof timer at real speed (the ~400 ms is the wow). Keep the
passkey prompt in frame. Don't read contract addresses on camera.
