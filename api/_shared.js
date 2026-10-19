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

module.exports = { METHODS, ID, COLUMNS, toCsv };
