// Shared by the two functions. The underscore keeps this file from becoming a route.

const METHODS = new Set(["blink", "sid", "conventional", "automatic"]);
// group + number, e.g. astronomer3.
const ID = /^(participant|amateur|student|astronomer)[0-9]{1,3}$/;

// The only fields a row may carry. Anything else is dropped, so a stray or
// hostile client cannot store arbitrary data in the study's database.
const COLUMNS = ["timestamp", "participant", "group", "vision_impaired", "hearing_difficulty",
  "method", "test", "asteroids_present", "found", "false_positives", "false_alarm_marks", "duplicate_marks",
  "marks_total", "refused_presses", "time_limit_s", "time_used_s", "ended_by",
  "per_asteroid", "audio_device", "marks_json", "name", "browser_id"];

const cell = (v) => {
  let t = v == null ? "" : String(v);
  // typed text such as a name must not run as a formula in a spreadsheet
  if (/^[=+@\t\r]/.test(t) || /^-(?![\d.])/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const toCsv = (rows) => {
  const repeats = repeatRuns(rows);
  const cols = [...COLUMNS, "repeat"];
  return [cols.join(","), ...rows.map((r) => cols.map((c) =>
    cell(c === "repeat" ? (repeats.has(runKey(r)) ? "yes" : "no") : r[c])).join(","))].join("\n");
};

// One "run" is one participant ID doing one method.
const runKey = (r) => `${r.participant}|${r.method}`;

// A run is a repeat (kept, but left out of the comparison) when the same browser
// already did that method and this run has no name, or a name used before there.
// A different name counts, so people can take turns on one laptop. Rows saved
// before browser IDs existed can't be checked and are counted.
function repeatRuns(rows) {
  const runs = new Map();
  for (const r of rows) {
    const k = runKey(r), t = String(r.timestamp || "");
    if (!runs.has(k)) runs.set(k, { k, method: r.method, browser: r.browser_id, name: String(r.name || "").trim().toLowerCase(), start: t });
    else if (t < runs.get(k).start) runs.get(k).start = t;
  }
  const seen = new Map(), repeats = new Set();
  for (const run of [...runs.values()].sort((a, b) => a.start.localeCompare(b.start))) {
    if (!run.browser) continue;
    const where = `${run.browser}|${run.method}`;
    const names = seen.get(where);
    if (!names) { seen.set(where, new Set([run.name])); continue; }
    if (!run.name || names.has(run.name)) repeats.add(run.k);
    names.add(run.name);
  }
  return repeats;
}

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
  const repeats = repeatRuns(allRows);
  const people = new Map();
  for (const r of allRows) {
    if (!SHOWN.includes(r.method)) continue;
    const k = `${r.participant}|${r.method}`;
    if (!people.has(k)) people.set(k, { participant: r.participant, group: r.group || "", method: r.method, tests: new Map(), vis: r.vision_impaired === "yes", hear: r.hearing_difficulty === "yes" });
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
      need: SHOWN.filter((m) => (m === "blink" ? !p.vis : !p.hear)),   // removed before sending
      tests_done: rows.length, complete: rows.length === N_TESTS,
      found: sum(rows, (r) => Number(r.found) || 0),
      present: sum(rows, (r) => Number(r.asteroids_present) || 0),
      false_alarms: sum(rows, falseAlarms),
      repeat: repeats.has(`${p.participant}|${p.method}`),   // never send name or browser_id here
      avg_time_s: times.length ? Math.round(sum(times, (t) => t) / times.length) : null,
    };
  }).sort((a, b) => a.method.localeCompare(b.method) || a.participant.localeCompare(b.participant, undefined, { numeric: true }));

  // The comparison uses only people who finished all eight tests of EVERY
  // method they can use (first tries). See requiredMethods() in app.js.
  const finished = new Set(peopleOut.filter((p) => p.complete && !p.repeat).map((p) => `${p.participant}|${p.method}`));
  for (const p of peopleOut) {
    const need = p.need.length ? p.need : SHOWN;
    p.counted = !p.repeat && need.every((m) => finished.has(`${p.participant}|${m}`));
  }
  for (const p of peopleOut) delete p.need;          // it would reveal the vision/hearing answers
  const methods = SHOWN.map((m) => {
    const started = peopleOut.filter((p) => p.method === m && !p.repeat);
    const done = started.filter((p) => p.counted);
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

module.exports = { METHODS, ID, COLUMNS, toCsv, repeatRuns, falseAlarms, buildStats };
