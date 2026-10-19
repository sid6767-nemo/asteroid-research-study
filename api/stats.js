// Read-only summary for the "View database" page. Public on purpose, so it
// returns ONLY what that page shows: ID, group, method, progress and scores.
// It never returns vision/hearing answers, marks, positions or timestamps.
const { list, get } = require("@vercel/blob");
const { falseAlarms } = require("./_shared");

const SHOWN = ["blink", "sid", "conventional"];   // the three human methods
const N_TESTS = 8;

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

const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

module.exports = async (req, res) => {
  try {
    const people = new Map();
    for (const r of await allRows()) {
      if (!SHOWN.includes(r.method)) continue;
      const k = `${r.participant}|${r.method}`;
      if (!people.has(k)) people.set(k, { participant: r.participant, group: r.group || "", method: r.method, tests: new Map() });
      people.get(k).tests.set(Number(r.test), r);          // latest row per test wins
    }

    const peopleOut = [...people.values()].map((p) => {
      const rows = [...p.tests.values()];
      const times = rows.map((r) => Number(r.time_used_s)).filter((t) => r.time_used_s !== "" && Number.isFinite(t) && t > 0);
      return {
        participant: p.participant, group: p.group, method: p.method,
        tests_done: rows.length, complete: rows.length === N_TESTS,
        found: sum(rows, (r) => Number(r.found) || 0),
        present: sum(rows, (r) => Number(r.asteroids_present) || 0),
        false_alarms: sum(rows, falseAlarms),
        avg_time_s: times.length ? Math.round(sum(times, (t) => t) / times.length) : null,
      };
    }).sort((a, b) => a.method.localeCompare(b.method) || a.participant.localeCompare(b.participant, undefined, { numeric: true }));

    // The comparison uses only people who finished all eight tests of a method:
    // someone who stopped early skipped the hardest tests and would flatter it.
    const methods = SHOWN.map((m) => {
      const started = peopleOut.filter((p) => p.method === m);
      const done = started.filter((p) => p.complete);
      const found = sum(done, (p) => p.found), present = sum(done, (p) => p.present);
      const fa = sum(done, (p) => p.false_alarms);
      return {
        method: m, people_started: started.length, people_complete: done.length, found, present,
        detection_rate: present ? found / present : null,
        false_alarms_per_test: done.length ? fa / (done.length * N_TESTS) : null,
      };
    });
    const ranked = methods.filter((m) => m.people_complete > 0);
    const pick = (key, dir) => ranked.length < 2 ? null
      : ranked.reduce((best, m) => (dir * (m[key] - best[key]) > 0 ? m : best)).method;

    res.setHeader("Cache-Control", "public, s-maxage=20, stale-while-revalidate=60");
    return res.status(200).json({
      updated_at: new Date().toISOString(), people: peopleOut, methods,
      best: { highest_detection: pick("detection_rate", 1), fewest_false_alarms: pick("false_alarms_per_test", -1) },
    });
  } catch (e) {
    return res.status(500).json({ error: "could not read the database" });
  }
};
