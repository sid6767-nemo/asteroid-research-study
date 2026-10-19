// Receives one participant's rows for one method and stores them privately.
//
// The client always sends ALL of that participant's rows for the method, and
// the file is overwritten, so the call is idempotent: a retry after a dropped
// connection cannot duplicate anything, and the server never reads before it
// writes.
const { put } = require("@vercel/blob");
const { METHODS, ID, COLUMNS } = require("./_shared");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "POST only" });
  }
  const b = req.body;
  const bad = (why) => res.status(400).json({ error: why });

  if (!b || typeof b !== "object") return bad("no body");
  if (!ID.test(b.participant || "")) return bad("bad participant id");
  if (!METHODS.has(b.method)) return bad("bad method");
  if (!Array.isArray(b.rows) || b.rows.length === 0 || b.rows.length > 24) return bad("bad rows");

  const rows = [];
  for (const r of b.rows) {
    if (!r || r.participant !== b.participant || r.method !== b.method) return bad("row mismatch");
    const t = Number(r.test);
    if (!Number.isInteger(t) || t < 1 || t > 8) return bad("bad test number");
    const clean = {};
    for (const c of COLUMNS) {
      const v = r[c];
      if (v === undefined || v === null) continue;
      if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return bad("bad value");
      const s = String(v);
      if (s.length > 8000) return bad("value too long");
      clean[c] = v;
    }
    rows.push(clean);
  }

  try {
    await put(`results/${b.participant}__${b.method}.json`,
      JSON.stringify({ participant: b.participant, method: b.method, saved_at: new Date().toISOString(), rows }),
      { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });
    return res.status(200).json({ ok: true, rows: rows.length });
  } catch (e) {
    return res.status(500).json({ error: "storage failed" });
  }
};
