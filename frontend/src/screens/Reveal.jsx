import { useState } from "react";
import { revealGift } from "../lib/giftpool.js";

function loadLast() {
  try {
    return JSON.parse(localStorage.getItem("giftpoolzk:lastGift") || "null");
  } catch {
    return null;
  }
}

export default function Reveal({ config }) {
  const last = loadLast();
  const [guestIndex, setGuestIndex] = useState(last?.guestIndex ?? 0);
  const [message, setMessage] = useState(last?.message ?? "");
  const [state, setState] = useState("idle"); // idle | revealing | done | error
  const [error, setError] = useState(null);

  const invite = config.invites[guestIndex];
  const busy = state === "revealing";

  async function reveal() {
    setState("revealing");
    setError(null);
    try {
      await revealGift({ config, secretDec: invite.secret, message });
      setState("done");
    } catch (e) {
      const msg = e?.message || String(e);
      setError(
        /RevealNotFound|#13/.test(msg)
          ? "No matching gift found. The name and note must exactly match what you committed when you contributed."
          : msg
      );
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <div className="center" style={{ maxWidth: 520, margin: "0 auto" }}>
        <div className="brand__seal" style={{ width: 56, height: 56, margin: "8px auto 20px", fontSize: 24 }} aria-hidden="true">♥</div>
        <h1 style={{ fontSize: 30 }}>Your gift is signed.</h1>
        <p className="lede" style={{ margin: "14px auto 0" }}>
          Your note is now on the couple's mural — your name, never your amount.
        </p>
        <a className="btn btn--primary" href="#/dashboard" style={{ marginTop: 24 }}>
          See it on the dashboard
        </a>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <div className="eyebrow">Selective disclosure</div>
      <h1 style={{ fontSize: "clamp(26px,4vw,34px)" }}>Sign your gift?</h1>
      <p className="lede" style={{ marginTop: 12 }}>
        Optional, and yours to decide. Attach your name and a note — never your
        amount. Only you hold the secret; no one can reveal it for you.
      </p>

      <div className="card" style={{ marginTop: 24 }}>
        <label className="field">
          <span className="field__label">Your invite</span>
          <select className="input" value={guestIndex} disabled={busy}
            onChange={(e) => setGuestIndex(Number(e.target.value))}>
            {config.invites.map((inv) => (
              <option key={inv.index} value={inv.index}>{inv.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Your note</span>
          <textarea className="textarea" value={message} disabled={busy} maxLength={280}
            onChange={(e) => setMessage(e.target.value)} placeholder="So happy for you both!" />
        </label>
        <button className="btn btn--primary btn--block btn--lg" disabled={busy} onClick={reveal}>
          {busy ? (<><span className="spinner" /> Signing…</>) : "Reveal my gift"}
        </button>
        {error && <div className="banner banner--err" style={{ marginTop: 14 }} role="alert">{error}</div>}
        {last && (
          <p className="muted center" style={{ fontSize: 12.5, marginTop: 14 }}>
            Prefilled from your last gift in this browser.
          </p>
        )}
      </div>
    </div>
  );
}
