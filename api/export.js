// Researcher-only. Needs ?key=<RESEARCHER_KEY>.
//   /api/export?key=K                      -> every row as one CSV
//   /api/export?key=K&delete=participant1  -> removes that participant's files
//                                             (handy for clearing your own test runs)
const crypto = require("crypto");
const { list, get, del } = require("@vercel/blob");
const { ID, toCsv } = require("./_shared");

const sameKey = (a, b) => {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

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
  const key = process.env.RESEARCHER_KEY;
  if (!key || !sameKey(req.query.key, key)) return res.status(401).send("Unauthorized");

  try {
    if (req.query.delete) {
      if (!ID.test(req.query.delete)) return res.status(400).json({ error: "bad participant id" });
      const hits = await allBlobs(`results/${req.query.delete}__`);
      if (hits.length) await del(hits.map((b) => b.pathname));
      return res.status(200).json({ deleted: hits.length });
    }

    const blobs = await allBlobs("results/");
    const rows = [];
    for (const b of blobs) {
      const got = await get(b.pathname, { access: "private", useCache: false });
      if (!got || got.statusCode !== 200) continue;
      const data = await new Response(got.stream).json();
      rows.push(...(data.rows || []));
    }
    rows.sort((p, q) => String(p.timestamp).localeCompare(String(q.timestamp)));

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition",
      `attachment; filename="asteroid-study-all-${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(toCsv(rows));
  } catch (e) {
    return res.status(500).send("export failed");
  }
};
