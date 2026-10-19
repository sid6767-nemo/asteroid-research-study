// Shared by the two functions. The underscore keeps this file from becoming a route.

const METHODS = new Set(["blink", "sid", "conventional", "automatic"]);
// group + number, e.g. astronomer3. No names are ever accepted.
const ID = /^(participant|amateur|student|astronomer)[0-9]{1,3}$/;

// The only fields a row may carry. Anything else is dropped, so a stray or
// hostile client cannot store arbitrary data in the study's database.
const COLUMNS = ["timestamp", "participant", "group", "vision_impaired", "hearing_difficulty",
  "method", "test", "asteroids_present", "found", "false_positives", "false_alarm_marks", "duplicate_marks",
  "marks_total", "refused_presses", "time_limit_s", "time_used_s", "ended_by",
  "per_asteroid", "audio_device", "marks_json"];

const cell = (v) => {
  const t = v == null ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const toCsv = (rows) =>
  [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(","))].join("\n");

// A wrong object marked in several frames is ONE false alarm (see app.js).
const FALSE_CLUSTER_PX = 30;
function clusterCount(points) {
  const parent = points.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) <= FALSE_CLUSTER_PX) {
        parent[find(i)] = find(j);
      }
    }
  }
  return new Set(points.map((_, i) => find(i))).size;
}
// Recomputed from the stored marks, so rows saved under the old counting rule
// are shown correctly without touching the stored data.
function falseAlarms(row) {
  try {
    const marks = JSON.parse(row.marks_json || "null");
    if (Array.isArray(marks)) {
      return clusterCount(marks.filter((m) => m && m.v === "fp").map((m) => [m.x, m.y]));
    }
  } catch (e) { /* fall through to the stored figure */ }
  return Number(row.false_positives) || 0;
}

const SHOWN = ["blink", "sid", "conventional"];   // the three human methods
const N_TESTS = 8;
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

// rows -> the exact object the results page shows. Pure, so it can be tested
// without a database.
function buildStats(allRows) {
  const people = new Map();
  for (const r of allRows) {
    if (!SHOWN.includes(r.method)) continue;
    const k = `${r.participant}|${r.method}`;
    if (!people.has(k)) people.set(k, { participant: r.participant, group: r.group || "", method: r.method, tests: new Map() });
    people.get(k).tests.set(Number(r.test), r);           // latest row per test wins
  }

  const peopleOut = [...people.values()].map((p) => {
    const rows = [...p.tests.values()];
    const times = rows
      .filter((r) => r.time_used_s !== "" && r.time_used_s != null)
      .map((r) => Number(r.time_used_s))
      .filter((t) => Number.isFinite(t) && t > 0);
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
  // Every method sharing the best value, so an exact tie shows as "Method A / B"
  // instead of quietly crowning whichever happened to be listed first.
  const pick = (key, dir) => {
    if (ranked.length < 2) return null;
    const top = ranked.reduce((b, m) => (dir * (m[key] - b) > 0 ? m[key] : b), ranked[0][key]);
    return ranked.filter((m) => Math.abs(m[key] - top) < 1e-9).map((m) => m.method);
  };

  return {
    people: peopleOut, methods,
    best: { highest_detection: pick("detection_rate", 1), fewest_false_alarms: pick("false_alarms_per_test", -1) },
  };
}

module.exports = { METHODS, ID, COLUMNS, toCsv, falseAlarms, buildStats };
