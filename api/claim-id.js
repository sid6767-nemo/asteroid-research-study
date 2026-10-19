// Hands out the next participant number for a group: participant1, participant2...
//
// Numbers are RESERVED, not just counted. Each one is claimed by creating
// ids/<group><n>.json with overwriting forbidden, which succeeds for exactly one
// caller. Two people saving at the same moment therefore get different numbers;
// a shared number would make their results overwrite each other.
const { list, put } = require("@vercel/blob");

const GROUPS = ["participant", "amateur", "student", "astronomer"];

async function allBlobs(prefix) {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "POST only" });
  }
  const g = req.body && req.body.group;
  if (!GROUPS.includes(g)) return res.status(400).json({ error: "bad group" });

  try {
    // highest number already in use, from the reservations and from any results
    // saved before reservations existed
    const used = [];
    const re = new RegExp(`^(?:ids|results)/${g}(\\d{1,3})(?:__|\\.json)`);
    for (const prefix of [`ids/${g}`, `results/${g}`]) {
      for (const b of await allBlobs(prefix)) {
        const m = b.pathname.match(re);
        if (m) used.push(Number(m[1]));
      }
    }
    let n = used.length ? Math.max(...used) + 1 : 1;

    for (let tries = 0; tries < 25 && n <= 999; tries += 1, n += 1) {
      try {
        await put(`ids/${g}${n}.json`,
          JSON.stringify({ id: `${g}${n}`, claimed_at: new Date().toISOString() }),
          { access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/json" });
        return res.status(200).json({ id: `${g}${n}` });
      } catch (e) {
        // somebody claimed this number a moment ago; take the next one
      }
    }
    return res.status(503).json({ error: "could not assign a number" });
  } catch (e) {
    return res.status(500).json({ error: "could not reach the database" });
  }
};
