import { useEffect, useRef, useState } from "react";
import { contributeAnonymously, getUsedInvites } from "../lib/giftpool.js";
import { fmtUsdc, usdcToStroops, shortHex } from "../lib/format.js";

const PRESETS = [50, 100, 250, 500];

const STAGE_COPY = {
  passkey: "Confirm your gift with your passkey…",
  proving: "Generating your zero-knowledge proof…",
  funding: "Preparing your gift…",
  submitting: "Sending your gift to the pool…",
};

function initialGuest(config) {
  const q = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const g = Number(q.get("g"));
  return Number.isInteger(g) && g >= 0 && g < config.invites.length ? g : 0;
}

export default function Invite({ config }) {
  const p = config.pool;
  const [guestIndex, setGuestIndex] = useState(() => initialGuest(config));
  const [amount, setAmount] = useState(100);
  const [message, setMessage] = useState("");
  const [stage, setStage] = useState("idle"); // idle | passkey | proving | funding | submitting | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [used, setUsed] = useState(null); // bool[] by invite index, or null while loading
  const timerRef = useRef(null);

  // Detect which invites are already used and land on a fresh one.
  useEffect(() => {
    getUsedInvites(config)
      .then((u) => {
        setUsed(u);
        const firstFree = u.findIndex((x) => !x);
        if (firstFree >= 0) setGuestIndex(firstFree);
      })
      .catch(() => {});
  }, []);

  const minUsdc = Number(p.min) / 1e7;
  const maxUsdc = Number(p.max) / 1e7;
  const amountValid = amount >= minUsdc && amount <= maxUsdc;
  const busy = !["idle", "done", "error"].includes(stage);

  // Live proving timer.
  useEffect(() => {
    if (stage === "proving") {
      const t0 = performance.now();
      timerRef.current = setInterval(() => setElapsed(Math.round(performance.now() - t0)), 30);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => timerRef.current && clearInterval(timerRef.current);
  }, [stage]);

  async function contribute() {
    setError(null);
    setResult(null);
    try {
      const res = await contributeAnonymously({
        config,
        inviteIndex: guestIndex,
        amountStroops: usdcToStroops(amount),
        message,
        onStage: setStage,
      });
      setResult(res);
      if (message.trim()) {
        localStorage.setItem(
          "giftpoolzk:lastGift",
          JSON.stringify({ guestIndex, message })
        );
      }
      setStage("done");
    } catch (e) {
      setError(e?.message || String(e));
      setStage("error");
    }
  }

  if (stage === "done" && result) {
    return (
      <div className="center" style={{ maxWidth: 540, margin: "0 auto" }}>
        <div className="brand__seal" style={{ width: 56, height: 56, margin: "8px auto 20px", fontSize: 26 }} aria-hidden="true">✓</div>
        <h1 style={{ fontSize: 30 }}>Your gift is in. Anonymously.</h1>
        <p className="lede" style={{ margin: "14px auto 0" }}>
          You're contribution <strong>#{result.count}</strong> to {p.title}. The
          pool knows a real guest gave — not which one.
        </p>
        <div className="card" style={{ marginTop: 26, textAlign: "left" }}>
          <div className="stat-row">
            <div className="stat">
              <div className="stat__label">Proof generated in</div>
              <div className="stat__value stat__value--gold">{result.provingMs} ms</div>
              <div className="stat__sub">in your browser</div>
            </div>
            <div className="stat">
              <div className="stat__label">You gave</div>
              <div className="stat__value">{fmtUsdc(usdcToStroops(amount))}</div>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
            Nullifier <span className="mono">{shortHex(result.nullifier, 20)}</span> — this
            marks you as counted once. Reuse the same invite and the contract rejects it.
          </p>
        </div>
        <div className="row" style={{ justifyContent: "center", marginTop: 22 }}>
          {message && (
            <a className="btn btn--ghost" href="#/reveal">Sign your gift later →</a>
          )}
          <a className="btn btn--primary" href="#/dashboard">See the couple's dashboard</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 620, margin: "0 auto" }}>
      <div className="eyebrow">You're invited</div>
      <h1 style={{ fontSize: "clamp(26px,4vw,36px)" }}>{p.title}</h1>
      <p className="lede" style={{ marginTop: 12 }}>
        Give together, privately. No one sees who gave what.
      </p>

      <div className="card" style={{ marginTop: 26 }}>
        <label className="field">
          <span className="field__label">Open your invite (only your browser knows this)</span>
          <select
            className="input"
            value={guestIndex}
            disabled={busy}
            onChange={(e) => setGuestIndex(Number(e.target.value))}
          >
            {config.invites.map((inv) => (
              <option key={inv.index} value={inv.index} disabled={used?.[inv.index]}>
                {inv.name}{used?.[inv.index] ? " — already gave" : ""}
              </option>
            ))}
          </select>
        </label>

        <div className="field__label">Choose your gift</div>
        <div className="chips" style={{ marginBottom: 12 }}>
          {PRESETS.map((v) => (
            <button
              key={v}
              className={`chip ${amount === v ? "is-active" : ""}`}
              disabled={busy}
              onClick={() => setAmount(v)}
            >
              ${v}
            </button>
          ))}
          <input
            className="input"
            style={{ width: 120 }}
            type="number"
            min={minUsdc}
            max={maxUsdc}
            value={amount}
            disabled={busy}
            onChange={(e) => setAmount(Number(e.target.value))}
            aria-label="Custom amount in USDC"
          />
        </div>
        {!amountValid && (
          <p className="muted" style={{ fontSize: 13, color: "var(--red)" }}>
            Gifts are {fmtUsdc(p.min, { dp: 0 })}–{fmtUsdc(p.max, { dp: 0 })}.
          </p>
        )}

        <label className="field" style={{ marginTop: 16 }}>
          <span className="field__label">Add a note (optional — you can reveal it later)</span>
          <textarea
            className="textarea"
            placeholder="So happy for you both!"
            value={message}
            disabled={busy}
            maxLength={280}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>

        {stage === "idle" || stage === "error" ? (
          <button
            className="btn btn--primary btn--block btn--lg"
            disabled={!amountValid || used?.[guestIndex]}
            onClick={contribute}
          >
            {used?.[guestIndex] ? "This invite already gave" : "Pay with card & contribute"}
          </button>
        ) : (
          <div className="banner banner--info" style={{ alignItems: "center" }}>
            <span className="spinner" style={{ borderTopColor: "var(--plum)" }} />
            <span>
              {STAGE_COPY[stage]}
              {stage === "proving" && (
                <strong className="mono" style={{ marginLeft: 8 }}>{elapsed} ms</strong>
              )}
            </span>
          </div>
        )}

        {stage === "proving" && (
          <div className="progress">
            <div className="progress__track">
              <div className="progress__fill" style={{ width: `${Math.min(95, elapsed / 6)}%` }} />
            </div>
          </div>
        )}

        {error && (
          <div className="banner banner--err" style={{ marginTop: 14 }} role="alert">
            {error}
          </div>
        )}

        <p className="muted center" style={{ fontSize: 12.5, marginTop: 16 }}>
          🔒 Test USDC on Stellar testnet · the card charge is simulated; your
          passkey &amp; the on-chain gift are real
        </p>
      </div>
    </div>
  );
}
