export function fmtUsdc(stroops, { sign = true, dp = 2 } = {}) {
  const n = Number(BigInt(stroops)) / 1e7;
  const s = n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return (sign ? "$" : "") + s;
}

export function usdcToStroops(usdc) {
  return BigInt(Math.round(Number(usdc) * 1e7));
}

export function shortAddr(a) {
  return a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "";
}

export function shortHex(dec, chars = 10) {
  try {
    const h = BigInt(dec).toString(16);
    return `${h.slice(0, chars)}…`;
  } catch {
    return String(dec).slice(0, chars) + "…";
  }
}

/** Human "in 2 days" / "ready now" from a unix-seconds target. */
export function relativeTime(unixSecs) {
  const diff = unixSecs * 1000 - Date.now();
  if (diff <= 0) return "now";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `in ${hrs} h`;
  return `in ${Math.round(hrs / 24)} days`;
}
