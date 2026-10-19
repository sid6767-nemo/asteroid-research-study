// Read-only summary for the "View database" page. Public on purpose, so it
// returns ONLY what that page shows: ID, group, method, progress and scores.
// It never returns vision/hearing answers, marks, positions or timestamps.
const { list, get } = require("@vercel/blob");
const { buildStats } = require("./_shared");

async function allRows() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: "results/", cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const rows = [];
  for (let i = 0; i < blobs.length; i += 8) {            // eight at a time
    const got = await Promise.all(blobs.slice(i, i + 8).map(async (b) => {
      const r = await get(b.pathname, { access: "private", useCache: false });
      return r && r.statusCode === 200 ? new Response(r.stream).json() : null;
    }));
    got.forEach((d) => { if (d && Array.isArray(d.rows)) rows.push(...d.rows); });
  }
  return rows;
}

module.exports = async (req, res) => {
  try {
    const out = buildStats(await allRows());
    res.setHeader("Cache-Control", "public, s-maxage=20, stale-while-revalidate=60");
    return res.status(200).json({ updated_at: new Date().toISOString(), ...out });
  } catch (e) {
    return res.status(500).json({ error: "could not read the database" });
  }
};
