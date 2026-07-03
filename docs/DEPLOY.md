# Deploying the Gift Pool ZK frontend

The app is a **static Vite/React site**. Everything it needs is in
`frontend/public/` (the circuit `wasm`/`zkey`, snarkjs, `config.json`, fonts,
logo). It talks to Stellar **testnet** directly from the browser, so there is **no
backend to run**. Two ways to ship it.

> **Before you deploy:** the live site uses the **committed** `frontend/public/config.json`
> (it points at the current testnet pool + holds the public demo codes). If you
> redeploy the contracts (`cd circuits && node scripts/deploy-testnet.mjs`), that
> file changes, so **commit `frontend/public/config.json` again** and push before
> deploying. `circuits/invite-codes.json` stays gitignored (not needed on the site;
> judges use the numbers 1..N via `config.demoCode`).

---

## Option A — Render Static Site (recommended, matches `gift-pool-zk-web`)

You already created the service `gift-pool-zk-web` → `https://gift-pool-zk-web.onrender.com`.
Point it at the frontend:

1. Render Dashboard → your **gift-pool-zk-web** service → **Settings**.
2. Set:
   - **Root Directory:** `frontend`
   - **Build Command:** `npm ci && npm run build`
   - **Publish Directory:** `dist`
   - **Environment variable:** `NODE_VERSION = 20`
3. **Redirects/Rewrites** → add one rule (for the SPA):
   - Source `/*` · Destination `/index.html` · Action **Rewrite**
4. **Save**, then **Manual Deploy → Deploy latest commit**.

Render gives automatic HTTPS on `*.onrender.com`, which the **passkey (WebAuthn)**
flow needs, so Touch ID works on the live site.

**Or use the blueprint:** commit `render.yaml` (repo root, already provided) and do
**New → Blueprint → pick this repo**. It configures the same thing.

> If a fresh service is easier than reconfiguring: **New → Static Site → connect the
> repo →** use the four settings above.

---

## Option B — Docker (any host, or a Render Web Service)

A `Dockerfile` (repo root) builds the site and serves it with nginx.

```bash
docker build -t gift-pool-zk .
docker run -p 8080:80 gift-pool-zk       # open http://localhost:8080
```

On Render: **New → Web Service → Docker**, root `.`, it uses the `Dockerfile`.
(Static Site is cheaper/simpler for this app; Docker is here for portability.)

---

## After it's live

- Open `https://gift-pool-zk-web.onrender.com`.
- **Contribute:** the code box is prefilled with `1`; judges can type any number
  **1–48** to play a guest (real private links `#/invite?c=<code>` also work). Touch
  ID → proof (~400 ms) → gift lands.
- **Couple dashboard:** total + live yield, and the **"See what the blockchain
  sees"** toggle.
- **Settlement demo:** its pool settles **once**; after that everyone sees
  "already released." Redeploy the contracts for a fresh one.
- The live pool's contribute window is **30 days** from the last contract deploy.

## Notes / gotchas

- **Assets are ~6 MB** (`membership.wasm` 2.3 MB, `membership_final.zkey` 3.3 MB) and
  are committed under `frontend/public/circuits/`. They must be in the repo for
  proving to work. No Git LFS needed.
- **Demo codes are public** in `config.json` (`invites[].demoCode`) on purpose, so
  judges can test. For a real product, drop `demoCode` and `demo:true` from the
  deploy script and hand each guest a private `#/invite?c=<code>` link.
- The browser calls `soroban-testnet.stellar.org` and `friendbot.stellar.org`
  (both allow CORS). Nothing server-side to configure.
