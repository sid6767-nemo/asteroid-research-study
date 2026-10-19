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

module.exports = { METHODS, ID, COLUMNS, toCsv, falseAlarms };
