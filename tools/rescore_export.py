"""
Recompute false alarms in an exported CSV under the current rule.

Rows saved before the fix counted every wrong click as a false alarm, so one
wrong object marked in each of the four frames scored as four. marks_json holds
every mark with its position and verdict, so the correct figure can be rebuilt.

    python3 tools/rescore_export.py export.csv > export_rescored.csv
"""
import csv, json, math, sys

R = 30.0   # must match FALSE_CLUSTER_PX in app.js


def candidates(points):
    parent = list(range(len(points)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for i in range(len(points)):
        for j in range(i + 1, len(points)):
            if math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) <= R:
                parent[find(i)] = find(j)
    return len({find(i) for i in range(len(points))})


rows = list(csv.DictReader(open(sys.argv[1])))
cols = list(rows[0].keys())
if "false_alarm_marks" not in cols:
    cols.insert(cols.index("false_positives") + 1, "false_alarm_marks")
for r in rows:
    fp = [(m["x"], m["y"]) for m in json.loads(r.get("marks_json") or "[]") if m.get("v") == "fp"]
    r["false_alarm_marks"] = len(fp)
    r["false_positives"] = candidates(fp)
w = csv.DictWriter(sys.stdout, fieldnames=cols)
w.writeheader()
w.writerows(rows)
