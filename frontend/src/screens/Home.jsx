import { fmtUsdc, relativeTime } from "../lib/format.js";

export default function Home({ config }) {
  const p = config.pool;
  return (
    <div>
      <div className="eyebrow">Testnet demo</div>
      <h1 style={{ fontSize: "clamp(30px, 5vw, 46px)", maxWidth: "16ch" }}>
        Social money, without the awkward.
      </h1>
      <p className="lede" style={{ marginTop: 16 }}>
        A private group-gift pool for <strong>{p.title}</strong>. Guests give
        anonymously — a zero-knowledge proof shows they're on the guest list
        without revealing which guest. The pool earns yield until the big day.
      </p>

      <div className="grid grid-2" style={{ marginTop: 32 }}>
        <a className="card" href="#/invite" style={{ display: "block" }}>
          <div className="pill pill--plum">For guests</div>
          <h3 style={{ fontSize: 21, marginTop: 14 }}>Contribute privately →</h3>
          <p className="muted" style={{ marginTop: 8 }}>
            Choose an amount, pay with card, confirm. Your gift lands anonymously
            — the proof runs in your browser.
          </p>
        </a>
        <a className="card" href="#/dashboard" style={{ display: "block" }}>
          <div className="pill pill--gold">For the couple</div>
          <h3 style={{ fontSize: 21, marginTop: 14 }}>Open the dashboard →</h3>
          <p className="muted" style={{ marginTop: 8 }}>
            Watch the total and live yield grow. See who signed their gift — and
            what the blockchain sees.
          </p>
        </a>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div className="section-head" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: 17 }}>This pool</h3>
          <span className="pill pill--green">Live on Stellar testnet</span>
        </div>
        <div className="stat-row">
          <div className="stat">
            <div className="stat__label">Guest list</div>
            <div className="stat__value">{config.invites.length}</div>
            <div className="stat__sub">anonymity set</div>
          </div>
          <div className="stat">
            <div className="stat__label">Gift range</div>
            <div className="stat__value" style={{ fontSize: 22 }}>
              {fmtUsdc(p.min, { dp: 0 })}–{fmtUsdc(p.max, { dp: 0 })}
            </div>
          </div>
          <div className="stat">
            <div className="stat__label">Yield APR</div>
            <div className="stat__value stat__value--gold">{(p.aprBps / 100).toFixed(0)}%</div>
            <div className="stat__sub">until the event</div>
          </div>
          <div className="stat">
            <div className="stat__label">Unlocks</div>
            <div className="stat__value" style={{ fontSize: 22 }}>{relativeTime(p.eventDate)}</div>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
          Pool contract <span className="mono">{p.id}</span>
        </p>
      </div>
    </div>
  );
}
