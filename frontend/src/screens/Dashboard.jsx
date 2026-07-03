import { useEffect, useRef, useState } from "react";
import { getStats, getPoolActivity, settlePool } from "../lib/giftpool.js";
import { fmtUsdc, relativeTime } from "../lib/format.js";

const SECONDS_PER_YEAR = 31_536_000;

export default function Dashboard({ config }) {
  const p = config.pool;
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState({ contributions: [], reveals: [] });
  const [view, setView] = useState("couple");
  const [liveYield, setLiveYield] = useState(0n);
  const polled = useRef({ yield: 0n, principal: 0n, at: 0 });

  async function refresh() {
    const s = await getStats(config, p.id);
    setStats(s);
    polled.current = { yield: s.yieldNow, principal: s.principal, at: Date.now() };
    getPoolActivity(config, p.id).then(setActivity);
  }

  useEffect(() => {
    refresh().catch((e) => console.warn(e));
    const id = setInterval(() => refresh().catch(() => {}), 8000);
    return () => clearInterval(id);
  }, []);

  // Interpolate yield between polls so it visibly ticks up.
  useEffect(() => {
    const id = setInterval(() => {
      const { yield: y0, principal, at } = polled.current;
      if (!at) return;
      const secs = (Date.now() - at) / 1000;
      const perSec = (Number(principal) * (p.aprBps / 10000)) / SECONDS_PER_YEAR;
      setLiveYield(y0 + BigInt(Math.floor(perSec * secs)));
    }, 250);
    return () => clearInterval(id);
  }, [p.aprBps]);

  const count = stats?.count ?? 0;
  const total = stats ? stats.principal + liveYield : 0n;

  return (
    <div>
      <div className="section-head">
        <div>
          <div className="eyebrow">Couple dashboard</div>
          <h1 style={{ fontSize: "clamp(26px,4vw,36px)" }}>{p.title}</h1>
        </div>
        <span className="pill pill--green">● Live on Stellar testnet</span>
      </div>

      <div className="stat-row">
        <div className="stat">
          <div className="stat__label">In the pool</div>
          <div className="stat__value">{fmtUsdc(total)}</div>
          <div className="stat__sub">principal + yield</div>
        </div>
        <div className="stat">
          <div className="stat__label">Yield earned</div>
          <div className="stat__value stat__value--gold mono">
            {fmtUsdc(stats ? liveYield : 0n, { dp: 6 })}
          </div>
          <div className="stat__sub">growing at {(p.aprBps / 100).toFixed(0)}% APR</div>
        </div>
        <div className="stat">
          <div className="stat__label">Guests contributed</div>
          <div className="stat__value">
            {count} <span className="muted" style={{ fontSize: 18 }}>of {config.invites.length}</span>
          </div>
          <div className="stat__sub">identities hidden</div>
        </div>
        <div className="stat">
          <div className="stat__label">Unlocks</div>
          <div className="stat__value" style={{ fontSize: 22 }}>{relativeTime(p.eventDate)}</div>
        </div>
      </div>

      <div className="section-head" style={{ marginTop: 34 }}>
        <h2 style={{ fontSize: 20 }}>
          {view === "couple" ? "Signed gifts" : "What the blockchain sees"}
        </h2>
        <div className="toggle" role="tablist">
          <button className={view === "couple" ? "is-active" : ""} onClick={() => setView("couple")}>
            Couple's view
          </button>
          <button className={view === "chain" ? "is-active" : ""} onClick={() => setView("chain")}>
            See what the blockchain sees
          </button>
        </div>
      </div>

      {view === "couple" ? (
        <CoupleView activity={activity} count={count} />
      ) : (
        <ChainView activity={activity} count={count} poolId={p.id} />
      )}

      <SettleDemo config={config} />
    </div>
  );
}

function CoupleView({ activity, count }) {
  if (!activity.reveals.length) {
    return (
      <div className="card center" style={{ padding: 40 }}>
        <p className="muted">
          {count > 0
            ? `${count} gift${count > 1 ? "s" : ""} received. No one has signed theirs yet.`
            : "No gifts yet."}{" "}
          Givers can attach their name and a note whenever they like.
        </p>
      </div>
    );
  }
  return (
    <div className="mural">
      {activity.reveals.map((r, i) => (
        <div className="note" key={i}>
          <div className="note__msg">“{r.message}”</div>
          <div className="note__meta">
            <span>A guest signed their gift</span>
            <span className="muted">amount stays private</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function ChainView({ activity, count, poolId }) {
  const rows = activity.contributions.length
    ? activity.contributions
    : Array.from({ length: count }, (_, i) => ({ count: i + 1, amount: null }));
  return (
    <div>
      <div className="chainview">
        <div style={{ color: "var(--chain-mute)", marginBottom: 4 }}>
          contract {poolId.slice(0, 8)}… · deposits
        </div>
        {rows.length === 0 && <div style={{ color: "var(--chain-mute)" }}>no deposits yet</div>}
        {rows.map((c, i) => (
          <div className="chainview__row" key={i}>
            <span style={{ color: "var(--chain-mute)" }}>#{c.count}</span>
            <span>from</span>
            <span className="chainview__redact">guest-redacted</span>
            <span className="chainview__amt">
              {c.amount != null ? fmtUsdc(c.amount) : "•••"}
            </span>
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 14, marginTop: 14 }}>
        The ledger shows the amounts, but the depositor is only a wallet address,
        never a name. The zero-knowledge proof certifies “one of the {" "}
        real guests, counted once.” No row links to a person.
      </p>
    </div>
  );
}

function SettleDemo({ config }) {
  const demo = config.settleDemo;
  const [ready, setReady] = useState(demo.eventDate * 1000 <= Date.now());
  const [state, setState] = useState("checking"); // checking | idle | settling | done | already | error
  const [payout, setPayout] = useState(null);
  const [error, setError] = useState(null);

  // This pool settles exactly once. Check up front so a second visitor sees a
  // friendly "already released" instead of an error.
  useEffect(() => {
    getStats(config, demo.id)
      .then((s) => setState(s.settled ? "already" : "idle"))
      .catch(() => setState("idle"));
  }, []);

  useEffect(() => {
    if (ready) return;
    const id = setInterval(() => setReady(demo.eventDate * 1000 <= Date.now()), 1000);
    return () => clearInterval(id);
  }, [ready]);

  async function settle() {
    setState("settling");
    setError(null);
    try {
      const { payout } = await settlePool({ config, poolId: demo.id });
      setPayout(payout);
      setState("done");
    } catch (e) {
      const msg = e?.message || String(e);
      if (/AlreadySettled|already settled/i.test(msg)) { setState("already"); return; }
      setError(msg);
      setState("error");
    }
  }

  const settled = state === "done" || state === "already";
  return (
    <div className="card" style={{ marginTop: 34, borderColor: "var(--gold-line, var(--hairline))" }}>
      <div className="section-head" style={{ marginBottom: 8 }}>
        <h3 style={{ fontSize: 17 }}>Settlement demo</h3>
        <span className="pill pill--gold">separate pre-funded pool</span>
      </div>
      <p className="muted" style={{ fontSize: 14 }}>
        The <strong>main</strong> pool unlocks on the wedding date. This is a
        <strong> separate</strong> pool with a short window so you can watch a real
        settlement now: anyone can release the escrow, and it can only ever pay{" "}
        <strong>principal + yield</strong> to the couple. It settles once.
      </p>
      {settled ? (
        <div className="banner banner--info" style={{ marginTop: 14 }}>
          {state === "done" ? (
            <>✓ Released <strong className="mono">&nbsp;{fmtUsdc(payout)}</strong>&nbsp; to the couple.</>
          ) : (
            "✓ Already released to the couple. This demo pool settles once; redeploy for a fresh one."
          )}
        </div>
      ) : (
        <button
          className="btn btn--gold btn--lg"
          style={{ marginTop: 14 }}
          disabled={!ready || state === "settling" || state === "checking"}
          onClick={settle}
        >
          {state === "settling" ? (
            <><span className="spinner" /> Releasing…</>
          ) : state === "checking" ? (
            "Checking…"
          ) : ready ? (
            "Release to the couple"
          ) : (
            `Unlocks ${relativeTime(demo.eventDate)}`
          )}
        </button>
      )}
      {error && (
        <div className="banner banner--err" style={{ marginTop: 12 }}>{error}</div>
      )}
    </div>
  );
}
