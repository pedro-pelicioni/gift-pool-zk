import { useState } from "react";
import { revealGift } from "../lib/giftpool.js";
import { resolveInvite } from "../lib/invite.mjs";

function loadLast() {
  try {
    return JSON.parse(localStorage.getItem("giftpoolzk:lastGift") || "null");
  } catch {
    return null;
  }
}

function initialCode(last) {
  if (last?.code) return last.code;
  const q = new URLSearchParams(window.location.hash.split("?")[1] || "");
  return q.get("c") || "";
}

export default function Reveal({ config }) {
  const last = loadLast();
  const [code, setCode] = useState(() => initialCode(last));
  const [message, setMessage] = useState(last?.message ?? "");
  const [state, setState] = useState("idle"); // idle | revealing | done | error
  const [error, setError] = useState(null);

  const busy = state === "revealing";

  async function reveal() {
    setState("revealing");
    setError(null);
    try {
      const invite = await resolveInvite(config, code);
      await revealGift({ config, secretDec: invite.secret, message });
      setState("done");
    } catch (e) {
      const msg = e?.message || String(e);
      setError(
        /RevealNotFound|#13/.test(msg)
          ? "No matching gift found. The note must exactly match what you committed when you contributed, and the code must be the one you gave with."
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
          Your note is now on the couple's mural: your name, never your amount.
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
        Optional, and yours to decide. Attach your name and a note, never your
        amount. Only you hold the secret; no one can reveal it for you.
      </p>

      <div className="card" style={{ marginTop: 24 }}>
        <label className="field">
          <span className="field__label">Your invite code (the one you gave with)</span>
          <input className="input mono" value={code} disabled={busy}
            placeholder="e.g. 12.a1b2c3d4e5f6…"
            onChange={(e) => setCode(e.target.value)} aria-label="Invite code" />
        </label>
        <label className="field">
          <span className="field__label">Your note</span>
          <textarea className="textarea" value={message} disabled={busy} maxLength={280}
            onChange={(e) => setMessage(e.target.value)} placeholder="So happy for you both!" />
        </label>
        <button className="btn btn--primary btn--block btn--lg" disabled={busy || !code.trim()} onClick={reveal}>
          {busy ? (<><span className="spinner" /> Signing…</>) : "Reveal my gift"}
        </button>
        {error && <div className="banner banner--err" style={{ marginTop: 14 }} role="alert">{error}</div>}
        {last?.code && (
          <p className="muted center" style={{ fontSize: 12.5, marginTop: 14 }}>
            Prefilled from your last gift in this browser.
          </p>
        )}
      </div>
    </div>
  );
}
