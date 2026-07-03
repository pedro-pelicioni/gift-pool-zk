import { useEffect, useState } from "react";
import { loadConfig } from "./lib/giftpool.js";
import Invite from "./screens/Invite.jsx";
import Dashboard from "./screens/Dashboard.jsx";
import Reveal from "./screens/Reveal.jsx";
import Home from "./screens/Home.jsx";

const ROUTES = {
  "": { label: "Home", el: Home },
  "#/invite": { label: "Contribute", el: Invite },
  "#/dashboard": { label: "Couple dashboard", el: Dashboard },
  "#/reveal": { label: "Sign your gift", el: Reveal },
};

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash.split("?")[0]);
  useEffect(() => {
    const on = () => setHash(window.location.hash.split("?")[0]);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

export default function App() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(null);
  const hash = useHashRoute();

  useEffect(() => {
    loadConfig().then(setConfig).catch((e) => setError(e.message));
  }, []);

  const route = ROUTES[hash] || ROUTES[""];
  const Screen = route.el;

  return (
    <>
      <nav className="app-nav">
        <div className="app-nav__inner">
          <a className="brand" href="#/" aria-label="Gift Pool ZK home">
            <img className="brand__mark" src="/logo.svg" alt="" width="34" height="34" /> Gift Pool ZK
          </a>
          <div className="app-nav__links">
            {Object.entries(ROUTES).map(([h, r]) => (
              <a
                key={h}
                href={h || "#/"}
                className={`navlink ${hash === h ? "is-active" : ""}`}
              >
                {r.label}
              </a>
            ))}
          </div>
        </div>
      </nav>
      <main>
        <div className="wrap">
          {error && (
            <div className="banner banner--err" role="alert">
              Couldn't load pool config: {error}. Run the deploy script
              (`node circuits/scripts/deploy-testnet.mjs`).
            </div>
          )}
          {!config && !error && <p className="muted">Loading pool…</p>}
          {config && <Screen config={config} />}
        </div>
      </main>
    </>
  );
}
