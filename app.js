// Participant-facing names are deliberately neutral. A label like "experimental"
// or a name that flatters one method would nudge people towards it, so the
// slug (blink / sid / conventional / automatic) appears only in the saved data.
const METHODS = {
  blink: {
    number: "A",
    type: "Visual",
    title: "Method A",
    short: "Watch the frames flip and look for what moves.",
    description: "Watch the telescope frames blink in sequence and mark every object that appears to move.",
    accent: "blue",
    icon: "eye",
  },
  sid: {
    number: "B",
    type: "Listening",
    title: "Method B",
    short: "Move over the sky and listen.",
    description: "Move across the sky and listen. The sound responds to objects moving across all four frames. Mark what you hear; a kept mark is then confirmed frame by frame.",
    accent: "violet",
    icon: "signal",
  },
  conventional: {
    number: "C",
    type: "Listening",
    title: "Method C",
    short: "Move over each frame and listen.",
    description: "Move across a frame and listen: brighter sounds louder and higher. Step through the frames, listen again, and mark every moving object you find.",
    accent: "cyan",
    icon: "wave",
  },
  automatic: {
    number: "D",
    type: "Software",
    title: "Method D",
    short: "Search candidate trajectories automatically.",
    description: "The software searches the trajectory grid and returns candidate positions.",
    accent: "amber",
    icon: "chip",
  },
};

// "More info" guide for each method, written for a ten-year-old. Opening it
// pauses the clock, so reading never costs anyone test time.
const GUIDES = {
  blink: `
    <p><b>What you see.</b> Four photos of the same patch of night sky, taken a few minutes apart. Stars stay in the same place. An asteroid is a space rock that slowly moves, so it sits in a slightly different spot in each photo.</p>
    <ol>
      <li>Press <b>Play blink</b>. The photos flip one after another, like a flipbook.</li>
      <li>Watch for a dot that jumps a little with every flip. Stars stay still; the jumper is an asteroid.</li>
      <li>Click the jumping dot to put a blue circle on it. <b>Put a circle on it in every photo: press Pause blink, then go through photos 1–4 with keys 1–4 or the arrow keys.</b> Click a circle to remove it.</li>
      <li>The slider makes the flipping slower or faster.</li>
      <li>Some tests have no asteroids at all. That is on purpose! If nothing moves, press <b>Nothing found</b>.</li>
      <li>You have two minutes. Press <b>Finish test</b> when you are done.</li>
    </ol>
    <p><b>Tip.</b> A real asteroid is in every photo and moves in a straight line. A speck that flashes in just one photo is not one.</p>
    <p><b>Pausing.</b> While paused, the picture hides and clicks stop working, so nobody gets extra time to look.</p>`,
  sid: `
    <p><b>What you do.</b> You find asteroids with your ears. Headphones help.</p>
    <p><b>How the sound works.</b> The computer looks at all four photos at once. Where something moves like an asteroid, the sound gets higher and louder.</p>
    <ol>
      <li>Press <b>Start listening</b>.</li>
      <li>Move your mouse slowly over the sky and listen.</li>
      <li>When the sound jumps up, click (or press space). If it was too weak, the app says <b>refused</b> and saves nothing.</li>
    </ol>
    <p><b>Auto-tracking, photo by photo.</b> After your click, the app works out where the asteroid should be next. It jumps to photo 2 and puts a blue circle there: click to say "yes". Then photo 3, then photo 4. After photo 4 the asteroid is saved and you are back on photo 1. Esc cancels.</p>
    <p><b>Why can't I flip the photos?</b> Flipping is Method A, which uses your eyes. Here we test only your ears, so the app moves for you.</p>
    <p><b>Where did the other circles go?</b> On photo 1 you only see each asteroid's photo-1 circle. Its circles on photos 2–4 are still saved; you just can't open those photos.</p>
    <p>No asteroids? Press <b>Nothing found</b>. Pausing hides the picture and stops the sound, the score and clicking.</p>`,
  conventional: `
    <p><b>What you do.</b> You find asteroids with your ears. Headphones help.</p>
    <p><b>How the sound works.</b> The sound tells you how bright the sky is right under your mouse, in the photo you are on. Brighter means higher and louder. It does not know what is moving, so dust and speckles can sound loud too.</p>
    <ol>
      <li>Press <b>Start listening</b>.</li>
      <li>On photo 1, listen for a high, loud spot and click it (or press space).</li>
      <li>Photo 2 opens. The asteroid has moved a tiny bit. Find it by sound and click right on it. A miss does not count.</li>
      <li>Same on photos 3 and 4. Then the asteroid is saved and you are back on photo 1. Esc cancels.</li>
    </ol>
    <p><b>Why do photos open one at a time?</b> Flipping back and forth would let your eyes see things jump. That is Method A. Here we test your ears.</p>
    <p><b>Where did the other circles go?</b> On photo 1 you only see each asteroid's photo-1 circle. Its circles on photos 2–4 are still saved; those photos just lock again until you start the next asteroid.</p>
    <p>No asteroids? Press <b>Nothing found</b>. Pausing hides the picture and stops the sound, the score and clicking.</p>`,
};

// Tests are no longer drawn in the browser. They are pre-generated PNGs from
// tools/generate_fields.py, so every participant sees pixel-identical frames
// and the ground truth is a file rather than a redrawn canvas.
const N_TESTS = 8;
const N_FRAMES = 4;
const FIELD_PX = 512;            // generated frame size, for coordinate maths
const MATCH_RADIUS_PX = 18;      // how near a mark must be to count as a hit
const DEFAULT_SECONDS = 120;

// Asteroids planted at the edge of detectability are labelled in the results,
// so a miss on one is read as the method's limit rather than as an error.
const TIER_LABEL = { borderline: "borderline", below_noise: "below noise" };

// Results are kept in this browser's localStorage and also sent to the private
// database (see flushSync). Each person has an assigned ID; a name is required.
// localStorage can be wiped by clearing site data, so export the CSV often.
const STORE_KEY = "adl.results.v1";
const PID_KEY = "adl.participant";
// Who is taking the test: a group plus a number, giving IDs like "astronomer3".
// A name is required (first name only is fine) and never shown publicly. The group is a single choice; vision and hearing are
// separate ticks because someone can be an astronomer and also blind.
const GROUPS = [
  { slug: "participant", label: "Participant" },
  { slug: "amateur", label: "Amateur astronomer" },
  { slug: "student", label: "Student (astronomy or physics)" },
  { slug: "astronomer", label: "Astronomer / astrophysicist" },
];
function storageKey(k) {
  return IDENTITY_KEYS.includes(k) && isResearcher() ? "research." + k : k;
}
const lsGet = (k) => { try { return localStorage.getItem(storageKey(k)) || ""; } catch (e) { return ""; } };
const lsSet = (k, v) => { try { localStorage.setItem(storageKey(k), v); } catch (e) {} };
const getGroup = () => lsGet("adl.group");
const getFlag = (k) => (lsGet(k) === "1" ? "yes" : "no");
// The number is assigned by the server when the person saves their info
// (participant1, participant2...). Nobody types or even sees it, so two people
// cannot pick the same one by mistake.
// Existing participants finish the version they started. New runs use
// a local draft until the participant explicitly submits the final form.
const DRAFT_ID = "adl.guided.session";
const DRAFT_ROWS = "adl.guided.results";
const SUBMITTED = "adl.guided.done";
const guidedMode = () => !isResearcher() && (!lsGet("adl.pid") || lsGet("adl.pid") === lsGet(SUBMITTED));
const isDraft = () => guidedMode() && !lsGet("adl.pid");
const getParticipant = () => isDraft() ? lsGet(DRAFT_ID) : lsGet("adl.pid");
const groupLabelOf = (g) => (GROUPS.find((x) => x.slug === g) || {}).label || "";

// Hand the laptop to the next person: forget who this was, keep their results
// (and any results still waiting to be sent), and start a clean screen.
const IDENTITY_KEYS = ["adl.name", "adl.pid", "adl.group", "adl.pnum", "adl.vis", "adl.hear", "adl.audio"];
function nextPerson() {
  leavingOnPurpose = true;
  if (!isResearcher()) {
    [DRAFT_ID, DRAFT_ROWS, SUBMITTED, "adl.guided.pending", "adl.claim." + lsGet(DRAFT_ID),
     "adl.trained", "adl.trained.sid", "adl.trained.conventional"].forEach(k => localStorage.removeItem(k));
  }
  IDENTITY_KEYS.forEach((k) => { try { localStorage.removeItem(storageKey(k)); } catch (e) {} });
  location.hash = "#/";
  location.reload();
}
// A random code for this browser, so the same person doing the study again can
// be spotted. It is NOT cleared by "Next person". It says nothing about who you
// are, and private browsing or another device gets a new one.
function getBrowserId() {
  let id = lsGet("adl.browser");
  if (!id) {
    id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    lsSet("adl.browser", id);
  }
  return id;
}
const loadResults = (key = STORE_KEY) => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { return []; } };
function saveResult(row) {
  if (isDraft()) {
    const draft = loadResults(DRAFT_ROWS);
    draft.push(row);
    localStorage.setItem(DRAFT_ROWS, JSON.stringify(draft));
    return;
  }
  const all = loadResults();
  all.push({ ...row, name: lsGet("adl.name"), browser_id: getBrowserId() });
  try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch (e) {}
  // Researcher mode is for your own testing, so those runs are never sent.
  if (!isResearcher()) {
    const k = `${row.participant}|${row.method}`, d = getDirty();
    if (!d.includes(k)) { d.push(k); setDirty(d); }
    flushSync();
  }
}

// Results are stored locally first, then sent to the researcher's private
// database. Each send carries ALL of that participant's rows for the method and
// overwrites the same file, so retrying can never duplicate anything. A send that
// fails (offline, server down) stays queued and is retried on the next screen.
// A moving object marked once in each frame is ONE candidate. Counting every
// click scored a single wrong guess as four false alarms. Wrong marks that sit
// within FALSE_CLUSTER_PX of each other (single-link) are one false alarm.
const FALSE_CLUSTER_PX = 30;
function countCandidates(points) {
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

const getDirty = () => { try { return JSON.parse(localStorage.getItem("adl.dirty") || "[]"); } catch (e) { return []; } };
const setDirty = (a) => lsSet("adl.dirty", JSON.stringify(a));
let syncInProgress;
function flushSync() {
  // A second save while an upload is running must still send the latest rows.
  if (syncInProgress) return syncInProgress.then(flushSync);
  syncInProgress = sendQueued().finally(() => { syncInProgress = null; });
  return syncInProgress;
}
async function sendQueued() {
  const dirty = getDirty();
  if (!dirty.length) return true;
  const left = [];
  for (const key of dirty) {
    const [participant, method] = key.split("|");
    const rows = loadResults().filter((r) => r.participant === participant && r.method === method);
    try {
      const result = await postStudy("/api/submit", { participant, method, rows });
      if (!result.ok || result.rows !== rows.length) left.push(key);
    } catch (e) { left.push(key); }
  }
  setDirty([...new Set([...left, ...getDirty().filter(key => !dirty.includes(key))])]);
  return left.length === 0;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const isResearcher = () => { try { return localStorage.getItem("adl.researcher") === "1"; } catch (e) { return false; } };
const setResearcher = (on) => { try { localStorage.setItem("adl.researcher", on ? "1" : "0"); } catch (e) {} };
const getAudio = () => { return lsGet("adl.audio"); };
const setAudio = (v) => { lsSet("adl.audio", v); };

// The latest saved row per test for this participant and method.
function doneTests(slug) {
  const pid = getParticipant(), m = new Map();
  loadResults(isDraft() ? DRAFT_ROWS : STORE_KEY).forEach((r) => { if (r.method === slug && r.participant === pid) m.set(r.test, r); });
  return m;
}
function nextTestFor(slug) {
  const d = doneTests(slug);
  for (let t = 1; t <= N_TESTS; t += 1) if (!d.has(t)) return t;
  return null;
}

const CSV_COLUMNS = ["timestamp", "participant", "group", "vision_impaired", "hearing_difficulty", "method", "test", "asteroids_present",
  "found", "false_positives", "false_alarm_marks", "duplicate_marks", "marks_total", "refused_presses",
  "time_limit_s", "time_used_s", "ended_by", "per_asteroid", "audio_device", "marks_json"];
function buildCsv(rows) {
  const cell = (v) => {
    const t = v == null ? "" : String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((c) => cell(r[c])).join(","))].join("\n");
}

// Ground truth is fetched only when a participant asks for results, so it is
// not sitting in memory while they are still working. This is a deterrent,
// not security: anything the browser can fetch, a determined participant can
// fetch too. Run the study supervised.
let truthCache = null;
async function loadTruth() {
  if (!truthCache) {
    const res = await fetch("data/ground_truth.json", { cache: "no-store" });
    truthCache = await res.json();
  }
  return truthCache;
}

const state = { markers: [], locked: false, timer: null, remaining: 0,
                engine: null, audio: null, cursor: { x: 256, y: 256 },
                evalOut: { score: 0, conc: 0, speed: 0, angle: 0 }, raf: null };

// Which methods are listened to rather than looked at, and which scoring
// channel each one uses. "roam" is the interactive shift-and-stack score;
// "plain" is the conventional brightness-to-pitch baseline.
const AUDIO_METHODS = { sid: "roam", conventional: "plain" };

const ICONS = {
  wave: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 18v-4m5 9V9m5 17V6m5 15V11m5 8v-6m5 4v-2"/></svg>`,
  signal: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="2.6"/><path d="M9 16a7 7 0 0 1 7-7m0 14a7 7 0 0 0 7-7M5 16A11 11 0 0 1 16 5m0 22a11 11 0 0 0 11-11"/></svg>`,
  eye: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16Z"/><circle cx="16" cy="16" r="4"/></svg>`,
  chip: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 8h16v16H8zM3 12h5m-5 8h5m16-8h5m-5 8h5M12 3v5m8-5v5m-8 16v5m8-5v5"/><path d="m12 18 3-3 2 2 4-5"/></svg>`,
};

const app = document.querySelector("#app");

// Stop anything still running from the previous screen. Without this, leaving
// a listening test for the home page left the tone playing.
function teardown() {
  state.disposeHunt?.();
  state.disposeHunt = null;
  state.inputBlocked = state.soundUpdate = state.soundBlocked = state.practiceTarget = null;
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  if (state.raf) { cancelAnimationFrame(state.raf); state.raf = null; }
  if (state.audio) { state.audio.stop(); state.audio = null; }
  state.engine = null;
  state.onFrame = null;
  state.confirming = false;
  state.building = null;
  state.beginTimer = null;
  if (state.keyHandler) { document.removeEventListener("keydown", state.keyHandler); state.keyHandler = null; }
}

function methodCard(slug) {
  const method = METHODS[slug];
  return `
    <a class="method-card" data-accent="${method.accent}" href="#/method/${slug}/test/1">
      ${slug === "sid" ? '<em class="gild-tag gild-tag--card">Auto-tracking</em>' : ""}
      <span class="card-top">
        <span class="card-number">${method.number}</span>
        <span class="card-type">${method.type}</span>
      </span>
      <span class="card-icon">${ICONS[method.icon]}</span>
      <span class="card-copy">
        <h2>${method.title}</h2>
        <p>${method.short}</p>
      </span>
      <span class="card-action">Open method <b aria-hidden="true">↗</b></span>
    </a>`;
}

function renderHome(notice) {
  document.title = "Asteroid Detection Lab";
  const researcher = isResearcher();
  const pid = getParticipant();
  const done = pid ? HUMAN_METHODS.filter((sl) => doneTests(sl).size === N_TESTS) : [];
  const allDone = pid && pendingMethods().length === 0;

  const savedCard = `
      <div class="pid-box pid-box--saved">
        <div class="pid-row">
          <span class="pid-label">Taking part as</span>
          <b class="pid-group">${esc(groupLabelOf(getGroup()) || "—")}</b>
          ${researcher ? `<span class="results-meta">(${esc(pid)})</span>` : ""}
        </div>
        <div class="pid-row">
          <span class="pid-label">Methods done</span>
          <div class="detail-chips">${HUMAN_METHODS.map((sl) =>
            `<span class="chip ${done.includes(sl) ? "is-found" : "is-missed"}">${METHODS[sl].title} ${done.includes(sl) ? "✓" : "–"}</span>`).join("")}</div>
        </div>
        <div class="pid-row">
          ${allDone
            ? '<span class="results-meta">All done, thank you.</span><a class="primary-button" href="#/database">View the database</a>'
            : done.length
              ? `<span class="results-meta"><b>Not finished yet.</b> Your answers count once you do the rest.</span><a class="primary-button" href="${nextHref()}">Continue →</a>`
              : '<span class="results-meta">Choose a method below.</span>'}
          <button type="button" class="secondary-button next-person">Next person →</button>
          ${researcher ? '<a href="#/results">Saved results →</a>' : ""}
        </div>
      </div>`;

  const form = `
      <form class="pid-box" id="infoForm">
        <div class="pid-row">
          <span class="pid-label">I am a</span>
          <div class="seg" role="radiogroup" aria-label="Who is taking the test">
            ${GROUPS.map((g) => `<button type="button" role="radio" class="seg-btn${getGroup() === g.slug ? " is-on" : ""}" aria-checked="${getGroup() === g.slug}" data-group="${g.slug}">${g.label}</button>`).join("")}
          </div>
        </div>
        <div class="pid-row">
          <label class="pid-label" for="pname">Name</label>
          <input type="text" id="pname" maxlength="60" autocomplete="name" required value="${esc(lsGet("adl.name"))}">
          <span class="results-meta">Required. Only the researcher sees it. A first name is enough.</span>
        </div>
        <div class="pid-row">
          <label class="pid-label" for="audioDev">Listening with</label>
          <select id="audioDev">
            ${["", "Headphones", "Speakers", "Not sure"].map((o) => `<option value="${o}"${getAudio() === o ? " selected" : ""}>${o || "choose…"}</option>`).join("")}
          </select>
          <span class="chk-group">
            <label class="chk"><input type="checkbox" id="vis"${lsGet("adl.vis") === "1" ? " checked" : ""}>Blind or low vision</label>
            <label class="chk"><input type="checkbox" id="hear"${lsGet("adl.hear") === "1" ? " checked" : ""}>Hearing difficulty</label>
          </span>
        </div>
        <div class="pid-row">
          <button type="submit" class="audio-start pid-save" id="saveInfo">Save info</button>
          <span class="results-meta" id="saveMsg"></span>
          ${researcher ? '<a href="#/results">Saved results →</a>' : ""}
        </div>
      </form>`;

  app.innerHTML = `
    <section class="home-view">
      <div class="hero">
        <div>
          <p class="eyebrow">Research study</p>
          <h1>Finding <em>what barely exists.</em></h1>
        </div>
        <p class="hero-note">You will try a few ways of finding faint moving asteroids in telescope images. Each method has eight short tests of about two minutes. Your answers appear after you finish all eight.</p>
      </div>

      <p class="ask-line">Please try <b>all three methods</b> (A, B and C), in any order. The comparison is only accurate when the same people try each one. Your results only count if you finish all three (or all the ones you can use, if you ticked low vision or hearing difficulty).</p>

      ${researcher ? '<p class="researcher-badge">Researcher mode is on: answers show after every test and Method D is listed. Runs here are never sent. <a href="#/researcher-off">Turn off</a></p>' : ""}
      ${notice ? `<p class="notice-line">${esc(notice)}</p>` : ""}

      ${pid ? savedCard : form}

      <p class="section-label">Methods</p>
      <div class="method-grid">
        ${methodCard("blink")}
        ${methodCard("sid")}
        ${methodCard("conventional")}
      </div>

      ${researcher ? `<div class="benchmark-block">
        <p class="section-label">Software comparison</p>
        ${methodCard("automatic").replace('class="method-card"', 'class="method-card method-card--wide"')}
      </div>` : ""}

      <aside class="study-note">
        <span class="study-note-icon" aria-hidden="true">i</span>
        <span><strong>About this study.</strong> The pictures are synthetic, with hidden asteroids. There is no right way to search; work however feels natural. When you finish a test, your group and answers are sent to the researcher under an assigned number, with a random code for this browser so repeat tries can be spotted. Please enter a name (a first name is enough); only the researcher sees it. Scores are shown to everyone by that number only in the read-only results page below, and you can download your own copy at the end.</span>
      </aside>
      <p class="db-link"><a href="#/database">View database →</a></p>
    </section>`;

  flushSync();
  if (pid) return;

  document.querySelectorAll(".seg-btn").forEach((btn) => btn.addEventListener("click", () => {
    lsSet("adl.group", btn.dataset.group);
    document.querySelectorAll(".seg-btn").forEach((x) => {
      const on = x === btn;
      x.classList.toggle("is-on", on);
      x.setAttribute("aria-checked", on);
    });
    document.querySelector("#saveMsg").textContent = "";
  }));
  document.querySelector("#pname").addEventListener("input", (e) => lsSet("adl.name", e.target.value.trim()));
  document.querySelector("#audioDev").addEventListener("change", (e) => setAudio(e.target.value));
  document.querySelector("#vis").addEventListener("change", (e) => lsSet("adl.vis", e.target.checked ? "1" : "0"));
  document.querySelector("#hear").addEventListener("change", (e) => lsSet("adl.hear", e.target.checked ? "1" : "0"));

  // Save info: Enter or the button. Gets a reserved number from the server.
  document.querySelector("#infoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.querySelector("#saveMsg"), btn = document.querySelector("#saveInfo");
    const g = getGroup();
    if (!g) { msg.textContent = "Choose who you are first."; return; }
    const nameBox = document.querySelector("#pname");
    if (!isResearcher() && !nameBox.value.trim()) {
      msg.textContent = "Please enter your name (a first name is enough).";
      nameBox.focus();
      return;
    }
    lsSet("adl.name", nameBox.value.trim());
    btn.disabled = true;
    btn.textContent = "Saving…";
    msg.textContent = "";
    try {
      let id;
      if (isResearcher()) {
        id = `${g}0`;                  // researcher test runs: never sent, never use up a real number
      } else {
        const res = await fetch("/api/claim-id", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ group: g }),
        });
        if (!res.ok) throw new Error(String(res.status));
        id = (await res.json()).id;
      }
      lsSet("adl.pid", id);
      const target = state.afterId;
      state.afterId = null;
      if (target && target !== location.hash) location.hash = target; else route();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "Save info";
      msg.textContent = "Could not get a participant number. Check the internet connection and try again.";
    }
  });
}

function renderResults() {
  document.title = "Saved results · Asteroid Detection Lab";
  const rows = loadResults();
  const body = rows.map((r) => `
    <tr>
      <td>${esc(r.timestamp.slice(0, 19).replace("T", " "))}</td>
      <td>${esc(r.participant || "—")}</td>
      <td>${esc(METHODS[r.method] ? METHODS[r.method].title : r.method)} (${esc(r.method)})</td>
      <td>${esc(r.test)}</td>
      <td>${esc(r.found)} / ${esc(r.asteroids_present)}</td>
      <td>${esc(r.false_positives)}</td>
      <td>${esc(r.refused_presses)}</td>
      <td>${r.time_used_s === "" ? "—" : esc(r.time_used_s) + " s"}</td>
    </tr>`).join("");
  app.innerHTML = `
    <section class="workspace-view">
      <div class="workspace-head">
        <a class="back-link" href="#/" aria-label="Back to method selection">←</a>
        <div class="workspace-title">
          <span class="workspace-kicker">Stored on this device only</span>
          <h1>Saved results</h1>
        </div>
      </div>
      <div class="results-actions">
        <button class="primary-button" id="csvBtn" type="button" ${rows.length ? "" : "disabled"}>Download CSV</button>
        <button class="secondary-button" id="clearBtn" type="button" ${rows.length ? "" : "disabled"}>Clear all</button>
        <button class="secondary-button" id="dbBtn" type="button">Download everyone (database)</button>
        <span class="results-meta">${rows.length} test${rows.length === 1 ? "" : "s"} recorded. Clearing browser data erases these, so download often.</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>When</th><th>Participant</th><th>Method</th><th>Test</th><th>Found</th><th>False pos.</th><th>Refused</th><th>Time used</th></tr></thead>
          <tbody>${body || '<tr><td colspan="8">Nothing recorded yet.</td></tr>'}</tbody>
        </table>
      </div>
    </section>`;
  document.querySelector("#csvBtn").addEventListener("click", () => {
    const blob = new Blob([buildCsv(loadResults())], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `asteroid-study-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  document.querySelector("#dbBtn").addEventListener("click", () => {
    const key = prompt("Researcher key (from your .env.researcher file):");
    if (key) location.href = `/api/export?key=${encodeURIComponent(key.trim())}`;
  });
  document.querySelector("#clearBtn").addEventListener("click", () => {
    if (confirm("Delete every saved result from this device? Download the CSV first.")) {
      try { localStorage.removeItem(STORE_KEY); } catch (e) {}
      renderResults();
    }
  });
}

function renderWorkspace(slug, requestedTest = 1) {
  const method = METHODS[slug];
  if (!method) {
    location.hash = "#/";
    return;
  }
  const testIndex = Math.min(N_TESTS, Math.max(1, Number(requestedTest) || 1));
  const doneSet = doneTests(slug);
  // each test is taken once, or a participant could retake it after seeing how it went
  if (!isResearcher() && doneSet.has(testIndex)) { renderDone(slug, testIndex); return; }

  teardown();
  state.markers = [];
  state.locked = false;
  state.evalOut = { score: 0, conc: 0, speed: 0, angle: 0 };
  state.remaining = DEFAULT_SECONDS;
  state.limit = DEFAULT_SECONDS;
  state.refused = 0;
  state.timerStarted = false;
  state.confirming = false;
  state.building = null;
  state.paused = false;
  state.stopBlink = null;
  state.onPause = null;
  state.pauseClock = null;

  document.title = `${method.title} · Asteroid Detection Lab`;
  app.innerHTML = `
    <section class="workspace-view" data-accent="${method.accent}">
      <div class="workspace-head">
        <a class="back-link" href="#/" aria-label="Back to method selection">←</a>
        <div class="workspace-title">
          <span class="workspace-kicker">${method.type} method</span>
          <h1>${method.title}</h1>
        </div>
        <div class="timer-box" aria-label="Trial timer">
          <span>Time remaining</span>
          <strong id="timerDisplay">${formatTime(DEFAULT_SECONDS)}</strong>
          <div class="timer-controls">
            <label for="timerMinutes"${isResearcher() ? "" : " hidden"}>min</label>
            <input id="timerMinutes" type="number" min="1" max="30" step="1" value="2"${isResearcher() ? "" : " hidden"}>
            <button id="timerToggle" type="button">Start</button>
          </div>
        </div>
      </div>

      <div class="trial-strip">
        <span><b>Taking part as</b> ${esc(groupLabelOf(getGroup()) || "—")}${isResearcher() ? ` (${esc(getParticipant() || "no ID")})` : ""}</span>
        <span><b>Method</b> ${method.title}</span>
        <span><b>Test</b> ${String(testIndex).padStart(2, "0")} / ${String(N_TESTS).padStart(2, "0")}</span>
        <span class="trial-ready"><i aria-hidden="true"></i> <span id="markCount">0 marked</span></span>
      </div>

      <div class="workspace-grid">
        <nav class="test-rail" aria-label="Choose a study test">
          <span class="trial-label">Study tests</span>
          ${Array.from({ length: N_TESTS }, (_, index) => {
            const number = index + 1;
            const current = number === testIndex;
            const doneNow = doneSet.has(number);
            return `<a class="test-button${current ? " is-active" : ""}${doneNow ? " is-done" : ""}"
                       href="#/method/${slug}/test/${number}"
                       ${current ? 'aria-current="page"' : ""}>
                      <span>${String(number).padStart(2, "0")}</span>
                      <i aria-hidden="true"></i>
                    </a>`;
          }).join("")}
        </nav>

        <section class="sky-panel" aria-label="Telescope field, test ${testIndex}">
          <div class="sky-stage">
            <div class="field-frame" id="skyStage">
              ${Array.from({ length: N_FRAMES }, (_, i) => `
                <img class="field-img${i === 0 ? " is-visible" : ""}" data-frame="${i + 1}"
                     alt="${i === 0 ? `Telescope field, test ${testIndex}` : ""}"
                     ${i === 0 ? "" : 'aria-hidden="true"'}
                     src="data/fields/${slug}/test-${String(testIndex).padStart(2, "0")}/frame-${i + 1}.png">`).join("")}
              <div class="marker-layer" id="markerLayer"></div>
              <div class="pause-cover" id="pauseCover" hidden>
                <strong>Paused</strong>
                <p>${AUDIO_METHODS[slug]
                  ? "The clock, the sound, the score and marking are all stopped, and the picture is hidden while paused, so nobody gets extra time to search."
                  : "The clock, the blinking and marking are all stopped, and the picture is hidden while paused, so nobody gets extra time to look."}</p>
                <button type="button" class="audio-start" id="pauseResume">Resume</button>
              </div>
            </div>
          </div>
          <div class="field-topbar">
            <span class="field-chip">Test ${String(testIndex).padStart(2, "0")} · ${N_FRAMES} frames</span>
            <span class="field-chip field-chip--demo">Click the field to mark a candidate</span>
          </div>
          <div class="frame-controls" aria-label="Frame controls">
            <button id="previousFrame" type="button" aria-label="Previous frame">←</button>
            <span id="frameCounter">Frame 01 / 0${N_FRAMES}</span>
            <button id="nextFrame" type="button" aria-label="Next frame">→</button>
          </div>
          <div class="field-footer">
            <span>${FIELD_PX}×${FIELD_PX} px · registered frames</span>
            <span id="fieldHint">${slug === "sid" ? "The frame changes by itself while you confirm" : slug === "conventional" ? "Frames open one at a time as you mark" : "Change frame: keys 1–4, or , and ."}</span>
          </div>
        </section>

        <aside class="control-panel">
          ${GUIDES[slug] ? `<button type="button" class="info-button" id="infoOpen">More info for noobs</button>` : ""}
          <h2>Test instructions</h2>
          <p>${method.description}</p>
          <div class="control-divider"></div>
          <ol class="instruction-list">
            <li><b>1</b><span>The clock starts on your first action. You have about two minutes.</span></li>
            <li><b>2</b><span>${slug === "sid" ? "Move over the sky and listen. Click when you hear something real: the app follows it through the frames, and you click to confirm each one." : slug === "conventional" ? "Click what you hear on frame 1. That opens frame 2: mark it there too, and so on to frame 4. You can go back to fix an earlier frame." : "Switch frames with keys 1–4 (or , and .) and mark every moving object you find."}</span></li>
            <li><b>3</b><span>Click a mark, on its own frame, to remove it. Press Finish test when you are done.</span></li>
          </ol>
          <div class="control-divider"></div>
          <div id="blinkBox" class="audio-box" hidden>
            <button id="blinkToggle" type="button" class="audio-start">Play blink</button>
            <div class="audio-readout">
              <div><span>Frame</span><b id="blinkFrame">1 / 4</b></div>
              <div><span>Interval</span><b id="blinkRate">0.50 s</b></div>
            </div>
            <input id="blinkInterval" type="range" min="100" max="1500" step="50" value="500"
                   aria-label="Blink interval in milliseconds">
            <p class="audio-hint">Frames are aligned, so stars sit still and only a moving object jumps. Click the jumping point to mark it.</p>
          </div>
          <div id="audioBox" class="audio-box" hidden>
            <button id="audioStart" type="button" class="audio-start">Start listening</button>
            <div class="audio-readout">
              <div><span>Score</span><b id="audioScore">0.00</b></div>
              <div><span>Gate</span><b id="audioGate">—</b></div>
            </div>
            <p class="audio-hint" id="audioHint"></p>
          </div>
          <div id="resultsBox" class="results-box" hidden></div>
          <p class="prototype-note">Fields are synthetic, with injected sources of known brightness. Difficulty is set by matched-filter significance, the same quantity the detection pipeline thresholds at 5σ.</p>
        </aside>
      </div>

      ${GUIDES[slug] ? `
      <dialog class="info-dialog" id="infoDialog" aria-labelledby="infoTitle">
        <h2 id="infoTitle">${method.title}: how it works</h2>
        ${GUIDES[slug]}
        <p class="info-paused">The clock is paused while this is open.</p>
        <button type="button" class="primary-button" id="infoClose">Got it</button>
      </dialog>` : ""}

      <div class="workspace-actions">
        <button class="secondary-button" id="noneDetected" type="button">Nothing found</button>
        <button class="primary-button" id="viewResults" type="button">${isResearcher() ? "View results" : "Finish test"}</button>
      </div>
    </section>`;

  bindWorkspace(slug, testIndex);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function bindWorkspace(slug, testIndex) {
  const imgs = [...document.querySelectorAll(".field-img")];
  const stage = document.querySelector("#skyStage");
  const layer = document.querySelector("#markerLayer");
  const counter = document.querySelector("#frameCounter");
  const markCount = document.querySelector("#markCount");
  const timerDisplay = document.querySelector("#timerDisplay");
  const timerMinutes = document.querySelector("#timerMinutes");
  const timerToggle = document.querySelector("#timerToggle");
  const pad = (n) => String(n).padStart(2, "0");

  let frame = 1;
  let truthPaths = null;      // set once results are shown

  // All four frames are in the DOM at once and switched by visibility. A
  // decode flash from swapping src would read as part of the blink itself,
  // which is exactly the signal this method asks people to judge.
  const showFrame = () => {
    imgs.forEach((im, i) => im.classList.toggle("is-visible", i === frame - 1));
    counter.textContent = `Frame ${pad(frame)} / ${pad(N_FRAMES)}`;
    const bf = document.querySelector("#blinkFrame");
    if (bf) bf.textContent = `${frame} / ${N_FRAMES}`;
    // marks are per frame, so what is drawn changes with the frame; once
    // answers are revealed the rings follow the frame being viewed too
    redrawMarkers(truthPaths ? overlayForFrame() : undefined);
    // listening methods re-score for the new frame (conventional follows it)
    if (state.onFrame) state.onFrame();
  };
  const stepFrame = (n) => { frame = n; showFrame(); };

  // Method B is judged on sound alone, and it follows the object through the
  // frames itself, so people cannot switch frames while hunting. That also stops
  // a click on frame 3 being read as a frame-1 position. After the test ends it
  // unlocks in researcher mode so the answer rings can be followed.
  //
  // Method C unlocks frames one at a time. Free switching would let people
  // flick 1-2-1-2 and turn it into blinking, which is Method A. A mark on the
  // newest open frame opens the next one; earlier frames stay open so a mark
  // can be corrected; the fourth mark saves the object and locks back to frame 1.
  const frameBtns = [document.querySelector("#previousFrame"), document.querySelector("#nextFrame")];
  const openCount = () => {
    if (state.locked) return N_FRAMES;
    if (state.paused) return 1;
    if (slug === "sid") return 1;
    if (slug === "conventional") return state.building ? state.building.unlocked : 1;
    return N_FRAMES;
  };
  function refreshFrameButtons() {
    const one = openCount() <= 1;
    frameBtns.forEach((b) => {
      b.disabled = one;
      b.title = one ? (state.paused ? "Paused" : slug === "sid" ? "Method B moves through the frames for you" : "Mark an object to open the next frame") : "";
    });
  }
  state.refreshFrameButtons = refreshFrameButtons;
  refreshFrameButtons();

  document.querySelector("#previousFrame").addEventListener("click", () => {
    const k = openCount();
    if (state.confirming || k <= 1) return;      // the confirm step chooses the frame
    stepFrame(frame <= 1 ? k : Math.min(frame - 1, k));
  });
  document.querySelector("#nextFrame").addEventListener("click", () => {
    const k = openCount();
    if (state.confirming || k <= 1) return;
    stepFrame(frame >= k ? 1 : frame + 1);
  });

  // ---- marking -----------------------------------------------------------
  function redrawMarkers(truthOverlay) {
    // remove only the markers, so the listening cursor (same layer) survives
    layer.querySelectorAll(".marker").forEach((n) => n.remove());
    state.markers.forEach((mk, i) => {
      // A mark belongs to the frame it was made on. Showing it on the others
      // covered the asteroid's next position, so a click there deleted the old
      // mark instead of adding a new one. Once answers are revealed, all show.
      // A tracked candidate (Method B) is one object followed through all four
      // frames, so its circle follows it: on frame k it sits where the tracker
      // put it on frame k. Any other mark shows only on the frame it was made on.
      const at = mk.track && mk.track[frame - 1];
      if (!at && !state.locked && mk.frame !== frame) return;
      // while an object is being built, saved marks are not clickable, so a
      // click near one places the new mark instead of deleting the old one
      const passive = !!state.building;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "marker" + (mk.verdict ? ` marker--${mk.verdict}` : "");
      el.style.left = `${(at ? at[0] / FIELD_PX : mk.nx) * 100}%`;
      el.style.top = `${(at ? at[1] / FIELD_PX : mk.ny) * 100}%`;
      el.title = state.locked ? (mk.verdict || "") : "Click to remove";
      if (passive) el.style.pointerEvents = "none";
      if (!state.locked && !passive) {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          state.markers.splice(i, 1);
          redrawMarkers();
        });
      }
      layer.appendChild(el);
    });
    if (state.building && !state.locked) {
      const p = state.building.track[frame - 1];
      if (p) {
        const el = document.createElement("span");
        el.className = "marker marker--building";
        el.style.left = `${(p[0] / FIELD_PX) * 100}%`;
        el.style.top = `${(p[1] / FIELD_PX) * 100}%`;
        layer.appendChild(el);
      }
    }
    if (truthOverlay) {
      truthOverlay.forEach((pt) => {
        const el = document.createElement("span");
        el.className = "marker marker--truth" + (pt.found ? "" : " marker--missed");
        el.style.left = `${(pt.x / FIELD_PX) * 100}%`;
        el.style.top = `${(pt.y / FIELD_PX) * 100}%`;
        el.title = `Asteroid ${pt.id} — ${pt.found ? "found" : "missed"}`;
        layer.appendChild(el);
      });
    }
    markCount.textContent = `${state.markers.length} marked`;
  }

  // Measured against the square field box, which is exactly the image. Using
  // the surrounding panel would offset every mark by the letterbox gap and
  // quietly score the study wrong.
  stage.addEventListener("click", (e) => {
    if (state.locked || state.paused) return;
    // listening methods mark through their own gated path (see setupAudio);
    // letting a click through here would bypass the detection floor
    if (AUDIO_METHODS[slug]) return;
    const rect = stage.getBoundingClientRect();
    state.markers.push({
      nx: (e.clientX - rect.left) / rect.width,
      ny: (e.clientY - rect.top) / rect.height,
      frame,
    });
    redrawMarkers();
  });

  // ---- timer -------------------------------------------------------------
  const setDisplay = () => { timerDisplay.textContent = formatTime(state.remaining); };

  timerMinutes.addEventListener("change", () => {
    if (state.timer) return;                       // don't rescale a running clock
    const mins = Math.min(30, Math.max(1, Number(timerMinutes.value) || 2));
    timerMinutes.value = mins;
    state.remaining = mins * 60;
    state.limit = mins * 60;
    setDisplay();
  });

  function runClock() {
    setPaused(false);
    timerToggle.textContent = "Pause";
    state.timerStarted = true;
    state.timer = setInterval(() => {
      state.remaining -= 1;
      setDisplay();
      if (state.remaining <= 0) {
        clearInterval(state.timer);
        state.timer = null;
        timerToggle.textContent = "Time up";
        finish("timer");
      }
    }, 1000);
  }
  // The clock starts on the participant's first real action, so every test gets
  // the same time and nobody has to remember to press Start.
  function beginTimer() {
    if (state.locked || state.timer || state.timerStarted) return;
    runClock();
  }
  state.beginTimer = beginTimer;

  /* Pausing stops the clock, and with it everything that could still find an
   * asteroid: the blinking, the picture (Method A), the sound and the score
   * (B and C), frame changes and marking. Otherwise a pause is free search time. */
  const pauseCover = document.querySelector("#pauseCover");
  function setPaused(on) {
    state.paused = on;
    pauseCover.hidden = !on;
    stage.classList.toggle("is-paused", on);
    if (on && state.stopBlink) state.stopBlink();
    document.querySelectorAll("#blinkToggle, #blinkInterval, #audioStart")
      .forEach((el) => { if (el.id !== "audioStart" || !state.audio) el.disabled = on; });
    if (state.onPause) state.onPause(on);
    refreshFrameButtons();
  }
  function pauseClock() {
    if (!state.timer) return;
    clearInterval(state.timer);
    state.timer = null;
    timerToggle.textContent = "Resume";
    setPaused(true);
  }
  state.pauseClock = pauseClock;

  timerToggle.addEventListener("click", () => {
    if (state.locked) return;
    if (state.timer) { pauseClock(); return; }
    runClock();
  });
  document.querySelector("#pauseResume").addEventListener("click", (e) => {
    e.stopPropagation();          // the cover sits in the field: don't let this click mark it
    if (!state.locked && !state.timer) runClock();
  });

  // The guide pauses the clock while it is open and resumes it on close.
  const infoDialog = document.querySelector("#infoDialog");
  if (infoDialog) {
    let resumeAfter = false;
    document.querySelector("#infoOpen").addEventListener("click", () => {
      resumeAfter = !!state.timer;
      pauseClock();
      infoDialog.showModal();
    });
    // resume from the button directly as well as on "close" (Esc), since some
    // browsers deliver the close event late or not at all; the flag stops a double start
    const afterInfo = () => {
      if (resumeAfter && !state.locked && !state.timer) runClock();
      resumeAfter = false;
    };
    document.querySelector("#infoClose").addEventListener("click", () => { infoDialog.close(); afterInfo(); });
    infoDialog.addEventListener("close", afterInfo);
  }

  const grid = document.querySelector(".workspace-grid");
  ["pointerdown", "keydown"].forEach((type) => grid.addEventListener(type, (e) => {
    // the rail only navigates, and the audio engine's load time is not the participant's
    if (e.target.closest(".test-rail") || e.target.closest("#audioStart") || e.target.closest("#infoOpen")) return;
    beginTimer();
  }, true));

  // Keys for changing frame, because reaching for the buttons costs seconds.
  // Arrows already move the cursor in the listening methods, so those use 1-4
  // and , . instead; the visual method has no cursor, so arrows work there too.
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || state.confirming || openCount() <= 1) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = openCount();
    const prev = frame <= 1 ? k : Math.min(frame - 1, k);
    const next = frame >= k ? 1 : frame + 1;
    let to = null;
    if (e.key >= "1" && e.key <= String(k)) to = Number(e.key);
    else if (e.key === "," || e.key === "[") to = prev;
    else if (e.key === "." || e.key === "]") to = next;
    else if (!AUDIO_METHODS[slug] && e.key === "ArrowLeft") to = prev;
    else if (!AUDIO_METHODS[slug] && e.key === "ArrowRight") to = next;
    if (to === null) return;
    e.preventDefault();
    beginTimer();
    stepFrame(to);
  };
  document.addEventListener("keydown", onKey);
  state.keyHandler = onKey;

  // ---- scoring -----------------------------------------------------------
  async function finish(reason = "view_results") {
    if (state.locked) return;
    state.locked = true;
    state.building = null;
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    setPaused(false);
    timerToggle.disabled = true;
    timerMinutes.disabled = true;

    const truth = await loadTruth();
    const { rec, asteroids, present, found, falsePositives, duplicates } =
      scoreTrial(truth, slug, testIndex, reason);

    if (isResearcher()) {
      refreshFrameButtons();
      truthPaths = asteroids;
      redrawMarkers(overlayForFrame());
      showResults(rec, asteroids, present, found, falsePositives, duplicates);
    } else {
      // Participants see no per-test answers: not the verdict colours, not the
      // rings. They get everything together after the last test.
      state.markers.forEach((m) => { delete m.verdict; });
      redrawMarkers();
      showRecorded();
    }
  }

  function showRecorded() {
    const box = document.querySelector("#resultsBox");
    const next = nextTestFor(slug);
    box.hidden = false;
    box.innerHTML = `
      <h3>Test recorded</h3>
      <p class="results-meta">Your answers are shown after you finish all ${N_TESTS} tests. ${N_TESTS - doneTests(slug).size} to go.</p>
      <a class="primary-button results-next" href="${next ? `#/method/${slug}/test/${next}` : `#/summary/${slug}`}">${next ? "Next test →" : "See your results →"}</a>`;
    document.querySelector("#fieldHint").textContent = "Answer locked";
  }

  function overlayForFrame() {
    return truthPaths.map((a) => ({
      id: a.id, found: a.found,
      x: a.path[frame - 1][0], y: a.path[frame - 1][1],
    }));
  }

  function showResults(rec, asteroids, present, found, fp, duplicates) {
    const box = document.querySelector("#resultsBox");

    let verdictText, tone;
    if (!present) {
      verdictText = fp ? "False alarm" : "Correct rejection";
      tone = fp ? "bad" : "good";
    } else {
      verdictText = `Found ${found} of ${present}`;
      tone = found === present && !fp ? "good" : (found === 0 ? "bad" : "mid");
    }

    const level = present
      ? `${present} asteroids · mean ${rec.mean_snr_per_frame}σ per frame · ${(rec.mean_snr_per_frame * 2).toFixed(0)}σ stacked`
      : "control — no asteroid present";

    const rows = asteroids.map((a) => `
      <li class="${a.found ? "is-found" : "is-missed"}">
        <span>Asteroid ${a.id}${TIER_LABEL[a.tier] ? ` · ${TIER_LABEL[a.tier]}` : ""}</span>
        <span>${a.snr_per_frame}σ</span>
        <b>${a.found ? "found" : "missed"}</b>
      </li>`).join("");

    box.hidden = false;
    box.innerHTML = `
      <h3>Results</h3>
      <p class="results-verdict results-verdict--${tone}">${verdictText}</p>
      <div class="results-grid">
        <div><span>Actually present</span><b>${present}</b></div>
        <div><span>You detected</span><b>${found}</b></div>
        <div><span>False positives</span><b>${fp}</b></div>
        <div><span>Marks placed</span><b>${state.markers.length}</b></div>
      </div>
      ${present ? `<ul class="results-list" aria-label="Each asteroid in this field">${rows}</ul>` : ""}
      <p class="results-meta">${level}</p>
      <p class="results-meta">Artifacts in this field: ${rec.artifacts.join(", ") || "none"}</p>
      ${duplicates ? `<p class="results-meta">${duplicates} extra mark${duplicates > 1 ? "s" : ""} landed on an asteroid you had already found — not counted as false positives.</p>` : ""}
      <p class="results-meta">${getParticipant() ? `Saved under participant ${esc(getParticipant())}.` : "No participant ID set, so this was saved as unassigned. Set one on the home page."}</p>
      ${present ? '<p class="results-meta">Green rings are found, amber dashed rings are missed. Step through the frames to follow each one.</p>' : ""}`;
    document.querySelector("#fieldHint").textContent = "Answer locked";
  }

  document.querySelector("#viewResults").addEventListener("click", () => finish("view_results"));
  document.querySelector("#noneDetected").addEventListener("click", () => {
    state.markers = [];
    redrawMarkers();
    finish("none_detected");
  });

  showFrame();
  redrawMarkers();
  setDisplay();

  if (AUDIO_METHODS[slug]) setupAudio(slug, testIndex, stage, redrawMarkers, () => frame, stepFrame);
  if (slug === "blink") setupBlink(() => frame, stepFrame);
}

function scoreTrial(truth, slug, testIndex, reason) {
  const rec = truth.tests.find(
    (t) => t.method === slug && t.test === testIndex);

  // A mark counts if it lands near an asteroid in ANY frame: participants
  // may well mark the position they saw it in, not the one on screen now.
  // Each asteroid is credited once. A second mark on one already found is a
  // duplicate: not a false positive, and not an extra detection.
  const asteroids = rec.asteroids.map((a) => ({ ...a, found: false }));
  let duplicates = 0;

  state.markers.forEach((mk) => {
    const px = mk.nx * FIELD_PX;
    const py = mk.ny * FIELD_PX;
    let best = null, bestDist = Infinity;
    asteroids.forEach((a) => {
      const d = Math.min(...a.path.map(([x, y]) => Math.hypot(px - x, py - y)));
      if (d <= MATCH_RADIUS_PX && d < bestDist) { best = a; bestDist = d; }
    });
    if (!best) { mk.verdict = "fp"; return; }
    mk.verdict = "hit";
    if (best.found) duplicates += 1; else best.found = true;
  });

  const present = asteroids.length;
  const found = asteroids.filter((a) => a.found).length;
  const falseMarks = state.markers.filter((m) => m.verdict === "fp");
  const falsePositives = countCandidates(falseMarks.map((m) => [m.nx * FIELD_PX, m.ny * FIELD_PX]));

  saveResult({
    timestamp: new Date().toISOString(),
    participant: getParticipant(),
    group: getGroup(),
    vision_impaired: getFlag("adl.vis"),
    hearing_difficulty: getFlag("adl.hear"),
    method: slug,
    test: testIndex,
    asteroids_present: present,
    found,
    false_positives: falsePositives,
    false_alarm_marks: falseMarks.length,
    duplicate_marks: duplicates,
    marks_total: state.markers.length,
    refused_presses: state.refused || 0,
    time_limit_s: state.limit,
    time_used_s: state.timerStarted ? state.limit - state.remaining : "",
    ended_by: reason,
    per_asteroid: asteroids.map((a) => `${a.id}:${a.snr_per_frame}:${a.tier}:${a.found ? 1 : 0}`).join("|"),
    audio_device: getAudio(),
    marks_json: JSON.stringify(state.markers.map((m) => ({
      x: +(m.nx * FIELD_PX).toFixed(1), y: +(m.ny * FIELD_PX).toFixed(1), f: m.frame,
      s: m.score === undefined ? null : +m.score.toFixed(2), v: m.verdict,
      track: m.track ? m.track.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]) : undefined,
    }))),
  });

  return { rec, asteroids, present, found, falsePositives, duplicates };
}

/* ---------------------------------------------------------------- blink --
 * Visual blinking: cycle the aligned frames so a moving object jumps while
 * the stars stay put. Interval is adjustable because the rate that makes a
 * mover pop is personal, and a fixed rate would be testing the rate as much
 * as the method.
 */
function setupBlink(getFrame, stepFrame) {
  const box = document.querySelector("#blinkBox");
  const toggle = document.querySelector("#blinkToggle");
  const slider = document.querySelector("#blinkInterval");
  const rateEl = document.querySelector("#blinkRate");
  box.hidden = false;

  let timer = null;

  const showRate = () => {
    rateEl.textContent = `${(Number(slider.value) / 1000).toFixed(2)} s`;
  };

  const stop = () => {
    if (timer) { clearInterval(timer); timer = null; }
    toggle.textContent = "Play blink";
  };

  const start = () => {
    stop();
    timer = setInterval(() => {
      if (state.locked) { stop(); return; }
      stepFrame(getFrame() === N_FRAMES ? 1 : getFrame() + 1);
    }, Number(slider.value));
    toggle.textContent = "Pause blink";
  };

  state.stopBlink = stop;
  toggle.addEventListener("click", () => { if (!state.paused) (timer ? stop() : start()); });
  slider.addEventListener("input", () => {
    showRate();
    if (timer) start();            // restart so the new rate takes effect now
  });

  // stop the loop when leaving the test, or it keeps firing on the next one
  window.addEventListener("hashchange", stop, { once: true });
  showRate();
}

/* ---------------------------------------------------------------- audio --
 * Sonification methods. The engine, the audio mapping and the FLOOR_MIN gate
 * are ported from asteroid-hunter/web/static/hunt.js; see sonify.js.
 */
function setupAudio(slug, testIndex, stage, redrawMarkers, getFrame, stepFrame) {
  const channel = AUDIO_METHODS[slug];
  const confirms = channel === "roam";      // only shift-and-stack confirms
  const box = document.querySelector("#audioBox");
  const startBtn = document.querySelector("#audioStart");
  const scoreEl = document.querySelector("#audioScore");
  const gateEl = document.querySelector("#audioGate");
  const hintEl = document.querySelector("#audioHint");
  box.hidden = false;

  const HUNT_HINT = confirms
    ? `Move with the mouse or arrow keys and press space (or click) on something you hear. A press scoring below ${Sonify.FLOOR_MIN} is refused. A kept mark is then followed through the other frames for you: you just click to confirm each one.`
    : "Listen on frame 1 and click (or press space) on what you hear. That opens frame 2: find the same object there by ear and click right on it, then frame 3, then frame 4. A click that misses the object is not taken. Earlier frames stay open so you can fix a mark.";
  hintEl.textContent = HUNT_HINT;

  const pad = (n) => String(n).padStart(2, "0");
  const urls = Array.from({ length: N_FRAMES }, (_, i) =>
    `data/fields/${slug}/test-${pad(testIndex)}/frame-${i + 1}.png`);

  startBtn.addEventListener("click", async () => {
    if (state.audio) return;
    startBtn.disabled = true;
    startBtn.textContent = "Loading frames…";
    try {
      state.engine = await new Sonify.Engine().load(urls);
    } catch (err) {
      startBtn.textContent = "Failed to load";
      hintEl.textContent = String(err);
      return;
    }
    state.audio = new Sonify.Audio();
    state.audio.start();
    startBtn.textContent = "Listening";
    stage.focus();
    loop();
    if (state.beginTimer) state.beginTimer();
  });

  // throttle the heavy score the same way hunt.js does (90 ms)
  let needEval = true, lastEval = 0;
  state.onFrame = () => { needEval = true; if (state.building) buildHint(); };

  /* Confirming, as in Asteroid Hunter: after a kept mark the participant walks
   * the other frames. The cursor starts where the object should be if it moves
   * at the velocity the score found, and space confirms each frame. The sound
   * is that frame alone. The candidate only counts once every frame is done. */
  let pending = null, confirmFrame = 0;     // confirmFrame is 0-based
  const predicted = (k) => [pending.x + pending.vx * k, pending.y + pending.vy * k];

  // one place that decides what the participant hears at the cursor
  const scoreAt = (c) => {
    if (state.confirming) {
      return { score: state.engine.frameSignal(c.x, c.y, confirmFrame), conc: 0, speed: 0, angle: 0 };
    }
    return channel === "roam"
      ? state.engine.roam(c.x, c.y)
      : state.engine.plain(c.x, c.y, getFrame() - 1);
  };

  function loop() {
    state.raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (state.paused) {
      if (state.audio) state.audio.update(0, 0);
      return;
    }
    if (state.engine && needEval && now - lastEval > 90) {
      needEval = false; lastEval = now;
      const c = state.cursor;
      state.evalOut = scoreAt(c);
      scoreEl.textContent = state.evalOut.score.toFixed(2);
      if (state.confirming) {
        gateEl.textContent = `confirming ${confirmFrame + 1}/${N_FRAMES}`;
        gateEl.className = "";
      } else if (channel === "roam") {
        const ok = state.evalOut.score >= Sonify.FLOOR_MIN;
        gateEl.textContent = ok ? "open" : "below floor";
        gateEl.className = ok ? "gate-open" : "gate-shut";
      } else {
        gateEl.textContent = "none";
      }
    }
    if (state.audio) state.audio.update(state.evalOut.score, state.evalOut.conc);
  }

  function moveTo(fx, fy) {
    state.cursor.x = Math.max(0, Math.min(FIELD_PX - 1, fx));
    state.cursor.y = Math.max(0, Math.min(FIELD_PX - 1, fy));
    needEval = true;
    drawCursor();
  }

  function drawCursor() {
    let el = document.querySelector("#audioCursor");
    if (!el) {
      el = document.createElement("span");
      el.id = "audioCursor";
      el.className = "audio-cursor";
      document.querySelector("#markerLayer").appendChild(el);
    }
    el.style.left = `${(state.cursor.x / FIELD_PX) * 100}%`;
    el.style.top = `${(state.cursor.y / FIELD_PX) * 100}%`;
    // While a candidate is being followed, the ring IS that candidate's blue
    // circle on this frame, at the position the tracker found.
    el.classList.toggle("is-tracking", !!state.confirming);
  }

  state.onPause = (on) => {
    needEval = true;
    if (on) {
      scoreEl.textContent = "—";
      gateEl.textContent = "paused";
      gateEl.className = "";
    }
  };

  stage.addEventListener("mousemove", (e) => {
    if (state.locked || state.confirming || state.paused) return;   // the tracker owns the cursor while confirming
    const r = stage.getBoundingClientRect();
    moveTo((e.clientX - r.left) / r.width * FIELD_PX,
           (e.clientY - r.top) / r.height * FIELD_PX);
  });

  // A click does exactly what space would, scored at the pointer right now
  // (not the throttled value from up to 90 ms ago).
  stage.addEventListener("click", (e) => {
    if (state.locked || state.paused || !state.engine) return;
    if (state.confirming) { confirmHere(); return; }
    const r = stage.getBoundingClientRect();
    moveTo((e.clientX - r.left) / r.width * FIELD_PX,
           (e.clientY - r.top) / r.height * FIELD_PX);
    state.evalOut = scoreAt(state.cursor);
    scoreEl.textContent = state.evalOut.score.toFixed(2);
    act();
  });

  stage.tabIndex = 0;
  stage.addEventListener("keydown", (e) => {
    if (state.locked || state.paused) return;
    const step = e.shiftKey ? 8 : 2;
    const c = state.cursor;
    let handled = true;
    switch (e.key) {
      case "ArrowLeft":  moveTo(c.x - step, c.y); break;
      case "ArrowRight": moveTo(c.x + step, c.y); break;
      case "ArrowUp":    moveTo(c.x, c.y - step); break;
      case "ArrowDown":  moveTo(c.x, c.y + step); break;
      case " ": act(); break;
      case "Escape":
        if (state.confirming) cancelCandidate();
        else if (state.building) cancelBuild();
        else handled = false;
        break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  function act() {
    if (state.confirming) confirmHere();
    else tryMark();
  }

  /* The gate. In the interactive shift-and-stack method a press below
   * FLOOR_MIN is refused outright: the participant heard something, but the
   * pipeline does not record it. The conventional baseline has no such gate,
   * which is exactly the property under comparison. */
  function tryMark() {
    if (state.locked || state.paused || !state.engine) return;
    const sc = state.evalOut.score;
    if (channel === "roam" && sc < Sonify.FLOOR_MIN) {
      hintEl.textContent =
        `Refused — score ${sc.toFixed(2)} is below the ${Sonify.FLOOR_MIN} floor. Not recorded.`;
      hintEl.className = "audio-hint audio-hint--refused";
      state.refused = (state.refused || 0) + 1;
      return;
    }
    hintEl.className = "audio-hint";
    if (confirms) { startConfirm(); return; }
    if (channel === "plain") { placeBuildMark(sc); return; }
    hintEl.textContent = `Marked at score ${sc.toFixed(2)}.`;
    state.markers.push({
      nx: state.cursor.x / FIELD_PX, ny: state.cursor.y / FIELD_PX,
      frame: getFrame(), score: sc,
    });
    redrawMarkers();
  }

  /* Auto-tracking, as Asteroid Hunter does it. The participant says "that one"
   * once; the app then finds where the signal really is and follows it, so
   * confirming is just agreeing, frame after frame. */

  // the strongest stacked score within a few pixels of the click
  function refineStart(c) {
    let best = { score: state.evalOut.score, x: c.x, y: c.y, ev: state.evalOut };
    for (let dy = -4; dy <= 4; dy += 2) {
      for (let dx = -4; dx <= 4; dx += 2) {
        if (!dx && !dy) continue;
        const ev = state.engine.roam(c.x + dx, c.y + dy);
        if (ev.score > best.score) best = { score: ev.score, x: c.x + dx, y: c.y + dy, ev };
      }
    }
    return best;
  }

  // the strongest single-frame signal near where the object should be in frame k
  function trackedAt(k) {
    const [px, py] = predicted(k), R = 8;
    let best = { s: 0, x: px, y: py };
    for (let dy = -R; dy <= R; dy += 1) {
      for (let dx = -R; dx <= R; dx += 1) {
        if (dx * dx + dy * dy > R * R) continue;
        const s = state.engine.frameSignal(px + dx, py + dy, k);
        if (s > best.s) best = { s, x: px + dx, y: py + dy };
      }
    }
    return best.s > 0.15 ? [best.x, best.y] : [px, py];   // nothing stands out: trust the prediction
  }

  /* Method C: one object, marked by hand on each frame in turn. Frame 1 takes
   * any click: spotting is ungated, as in conventional sonification. From
   * frame 2 on, the click has to land on the object itself in that frame: a
   * real signal right under the pointer, a short hop from the previous frame's
   * mark. Otherwise nothing is placed and the frame stays where it is, so a
   * frame can't be passed by tapping anywhere. The mark snaps onto the signal.
   * Thresholds: the faintest planted asteroid (5 sigma) still reads >= 1.11
   * within 3 px in every frame; blank sky reads 0.5 typically, 1.33 at the 99th
   * percentile. Asteroids move 2.9-5.4 px per frame. */
  const ON_OBJECT = 1.0, SNAP_PX = 4, HOP_PX = 12;

  function onObject(c, k) {
    let best = { s: 0, x: c[0], y: c[1] };
    for (let dy = -SNAP_PX; dy <= SNAP_PX; dy++) {
      for (let dx = -SNAP_PX; dx <= SNAP_PX; dx++) {
        if (dx * dx + dy * dy > SNAP_PX * SNAP_PX) continue;
        const s = state.engine.frameSignal(c[0] + dx, c[1] + dy, k);
        if (s > best.s) best = { s, x: c[0] + dx, y: c[1] + dy };
      }
    }
    return best;
  }

  function refuseBuild(msg) {
    hintEl.textContent = msg;
    hintEl.className = "audio-hint audio-hint--refused";
    state.refused = (state.refused || 0) + 1;
  }

  function placeBuildMark(sc) {
    const f = getFrame();
    let c = [state.cursor.x, state.cursor.y];
    if (state.building && f > 1) {
      const prev = state.building.track[f - 2];
      const hit = onObject(c, f - 1);
      if (hit.s < ON_OBJECT) {
        refuseBuild(`Not taken: nothing sounds there in frame ${f}. Listen near your frame ${f - 1} mark and click right on the object.`);
        return;
      }
      if (Math.hypot(hit.x - prev[0], hit.y - prev[1]) > HOP_PX) {
        refuseBuild(`Not taken: that is too far from your frame ${f - 1} mark. An asteroid only moves a few pixels between frames.`);
        return;
      }
      c = [hit.x, hit.y];
    }
    if (!state.building) {
      state.building = { track: [c], unlocked: 2, score: sc };
      stepFrame(2);
    } else {
      const b = state.building;
      b.track[f - 1] = c;                                  // place, or move an earlier one
      if (f === b.unlocked) {
        if (b.unlocked === N_FRAMES) { saveBuild(); return; }
        b.unlocked += 1;
        stepFrame(b.unlocked);
      }
    }
    buildHint();
    redrawMarkers();
    state.refreshFrameButtons();
  }

  function buildHint() {
    const b = state.building, f = getFrame();
    hintEl.className = "audio-hint";
    hintEl.textContent = f < b.unlocked
      ? `Frame ${f}: click to move this frame's mark. Frames 1-${b.unlocked} are open (keys 1-${b.unlocked}).`
      : `Frame ${f} is now open. Find the same object here by ear and click right on it; it has moved a little from your frame ${f - 1} mark. You can go back to fix earlier frames; Esc cancels.`;
  }

  function saveBuild() {
    const t = state.building.track;
    state.markers.push({ nx: t[0][0] / FIELD_PX, ny: t[0][1] / FIELD_PX, frame: 1,
                         score: state.building.score, track: t.slice() });
    state.building = null;
    stepFrame(1);
    state.refreshFrameButtons();
    hintEl.className = "audio-hint";
    hintEl.textContent = `Object saved (${state.markers.length} so far). Back on frame 1: look for the next one.`;
  }

  function cancelBuild() {
    state.building = null;
    stepFrame(1);
    state.refreshFrameButtons();
    hintEl.textContent = "Cancelled. Nothing was recorded for that object.";
  }

  function startConfirm() {
    const b = refineStart(state.cursor), ang = b.ev.angle * Math.PI / 180;
    pending = { x: b.x, y: b.y, vx: b.ev.speed * Math.cos(ang), vy: b.ev.speed * Math.sin(ang),
                score: b.score, track: [[b.x, b.y]] };
    state.confirming = true;
    confirmFrame = 1;
    stepFrame(2);
    moveTo(...trackedAt(1));
    drawCursor();
    confirmHint();
  }

  function confirmHint() {
    hintEl.textContent =
      `Frame ${confirmFrame + 1} of ${N_FRAMES}: the ring has followed it. Click (or press space) to confirm. Arrow keys nudge it if it looks off; Esc cancels.`;
  }

  function confirmHere() {
    pending.track.push([state.cursor.x, state.cursor.y]);
    confirmFrame += 1;
    if (confirmFrame >= N_FRAMES) { saveCandidate(); return; }
    stepFrame(confirmFrame + 1);
    moveTo(...trackedAt(confirmFrame));
    confirmHint();
  }

  function saveCandidate() {
    const t = pending.track;
    state.markers.push({
      nx: t[0][0] / FIELD_PX, ny: t[0][1] / FIELD_PX,
      frame: 1, score: pending.score, track: t,
    });
    pending = null;
    state.confirming = false;
    stepFrame(1);
    moveTo(t[0][0], t[0][1]);
    hintEl.textContent = `Candidate confirmed and saved (${state.markers.length} so far). Keep hunting, or view results.`;
  }

  function cancelCandidate() {
    const start = pending.track[0];
    pending = null;
    state.confirming = false;
    stepFrame(1);
    moveTo(start[0], start[1]);
    hintEl.textContent = "Cancelled. Nothing was recorded for that candidate.";
  }

  drawCursor();
}

function renderDone(slug, testIndex) {
  const method = METHODS[slug], next = nextTestFor(slug);
  document.title = `${method.title} · Asteroid Detection Lab`;
  app.innerHTML = `
    <section class="workspace-view">
      <div class="workspace-head">
        <a class="back-link" href="#/" aria-label="Back to methods">←</a>
        <div class="workspace-title"><span class="workspace-kicker">${method.type} method</span><h1>${method.title}</h1></div>
      </div>
      <div class="notice-card">
        <h2>Test ${testIndex} is already done</h2>
        <p>Each test is taken once. ${next ? "Carry on with the next one." : `You have finished all ${N_TESTS}.`}</p>
        <a class="primary-button" href="${next ? `#/method/${slug}/test/${next}` : `#/summary/${slug}`}">${next ? "Go to the next test →" : "See your results →"}</a>
      </div>
    </section>`;
}

function animateCount(el, target, ms = 1400) {
  if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = target; return; }
  const t0 = performance.now();
  const id = setInterval(() => {
    const t = Math.min(1, (performance.now() - t0) / ms);
    el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
    if (t >= 1) clearInterval(id);
  }, 30);
}

const HUMAN_METHODS = ["blink", "sid", "conventional"];

// The methods this person is asked to do. Nobody is asked for one they can't use:
// low vision skips the visual one, hearing difficulty skips the two sound ones.
function requiredMethods() {
  const vis = lsGet("adl.vis") === "1", hear = lsGet("adl.hear") === "1";
  const need = HUMAN_METHODS.filter((sl) => (sl === "blink" ? !vis : !hear));
  return need.length ? need : HUMAN_METHODS;
}
const pendingMethods = () => requiredMethods().filter((sl) => doneTests(sl).size < N_TESTS);
// Started, but not finished everything.
const partway = () => !isResearcher() && !!getParticipant() && (isDraft() || pendingMethods().length > 0)
  && HUMAN_METHODS.some((sl) => doneTests(sl).size > 0);
const nextHref = () => { const sl = pendingMethods()[0]; return `#/method/${sl}/test/${nextTestFor(sl) || 1}`; };

// The browser asks "leave this page?" if someone tries to close it partway.
let leavingOnPurpose = false;
window.addEventListener("beforeunload", (e) => {
  if (!leavingOnPurpose && partway()) { e.preventDefault(); e.returnValue = ""; }
});

// Which methods this participant has finished, and what to do next.
function methodsNudge() {
  const finished = HUMAN_METHODS.filter((sl) => doneTests(sl).size === N_TESTS);
  const todo = pendingMethods();
  const chips = requiredMethods().map((sl) =>
    `<span class="chip ${finished.includes(sl) ? "is-found" : "is-missed"}">${METHODS[sl].title} ${finished.includes(sl) ? "✓" : "–"}</span>`).join("");
  return `<div class="notice-card notice-card--wide">
    <h2>${todo.length ? "You're not done yet" : "All done"}</h2>
    <div class="detail-chips" style="justify-content:center;margin-bottom:12px">${chips}</div>
    ${todo.length
      ? `<p><b>Now do ${METHODS[todo[0]].title}. Your answers only count in the study once you finish ${todo.length === 1 ? "this last one" : "these too"}.</b><br>It's for a good cause. Your scores appear at the end.</p>
         <a class="primary-button" href="${nextHref()}">Do ${METHODS[todo[0]].title} now →</a>`
      : `<p>Thank you. You have done every method we asked for.</p>
         <a class="primary-button" href="#/database">View the database</a>
         <button type="button" class="secondary-button next-person">Next person →</button>`}
  </div>`;
}

// The read-only results page. Locked until the participant has finished all three
// methods, so seeing "best method so far" cannot influence their own answers.
function unlockedDatabase() {
  return isResearcher() || (!isDraft() && pendingMethods().length === 0);
}

async function renderDatabase() {
  document.title = "Study results · Asteroid Detection Lab";
  const head = `
    <div class="workspace-head">
      <a class="back-link" href="#/" aria-label="Back to methods">←</a>
      <div class="workspace-title"><span class="workspace-kicker">Read-only</span><h1>Study results so far</h1></div>
    </div>`;
  if (!unlockedDatabase()) {
    app.innerHTML = `<section class="workspace-view">${head}
      <div class="notice-card"><h2>Available when you finish</h2>
        <p>Finish all your methods and this page opens. It stays closed until then so seeing other people's scores cannot change how you search.</p>
        <a class="primary-button" href="#/">Back to the methods</a></div></section>`;
    return;
  }
  app.innerHTML = `<section class="workspace-view">${head}<p class="results-meta">Loading…</p></section>`;

  let data;
  try {
    const res = await fetch("/api/stats");
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch (e) {
    app.innerHTML = `<section class="workspace-view">${head}
      <div class="notice-card"><h2>Could not load the results</h2><p>Please try again in a moment.</p>
      <a class="primary-button" href="#/database">Retry</a></div></section>`;
    return;
  }

  const pct = (x) => (x == null ? "—" : `${(x * 100).toFixed(0)}%`);
  const label = (m) => METHODS[m] ? METHODS[m].title : m;
  // one method or a tie: ["blink","sid"] -> "Method A / B"
  const labelAll = (v) => {
    const list = v == null ? [] : (Array.isArray(v) ? v : [v]);
    return list.length > 1 ? `Method ${list.map((m) => (METHODS[m] ? METHODS[m].number : m)).join(" / ")}` : label(list[0]);
  };
  // What genuinely sets a method apart, shown as a small tag on its card. Only
  // Method B has one: it follows the object through the frames by itself.
  const TAGS = { sid: "Auto-tracking" };
  const groupLabel = (g) => (GROUPS.find((x) => x.slug === g) || { label: g || "—" }).label;
  const withData = data.methods.filter((m) => m.people_complete > 0);
  const thin = withData.length < HUMAN_METHODS.length || withData.some((m) => m.people_complete < 5);

  const cards = data.methods.map((m) => `
    <div class="tally-tile">
      ${TAGS[m.method] ? `<em class="gild-tag">${TAGS[m.method]}</em>` : ""}
      <span>${label(m.method)}</span>
      <b>${pct(m.detection_rate)}</b>
      <small>asteroids found</small>
      <small>${m.false_alarms_per_test == null ? "—" : m.false_alarms_per_test.toFixed(2)} false alarms per test</small>
      <small>${m.people_complete} counted · ${m.people_started} started</small>
    </div>`).join("");

  const bestLine = data.best.highest_detection
    ? `<p><b>Highest detection so far:</b> ${labelAll(data.best.highest_detection)}<br>
       <b>Fewest false alarms so far:</b> ${labelAll(data.best.fewest_false_alarms)}</p>`
    : "<p>Not enough finished runs yet to compare the methods.</p>";

  const rows = data.people.map((p) => `
    <tr>
      <td>${esc(p.participant)}${p.counted ? "" : p.repeat ? " (repeat, not counted)" : " (not finished, not counted)"}</td>
      <td>${esc(groupLabel(p.group))}</td>
      <td>${esc(label(p.method))}</td>
      <td>${p.tests_done} / ${N_TESTS}</td>
      <td>${p.found} / ${p.present}</td>
      <td>${p.present ? pct(p.found / p.present) : "—"}</td>
      <td>${p.false_alarms}</td>
      <td>${p.avg_time_s == null ? "—" : p.avg_time_s + " s"}</td>
    </tr>`).join("");

  app.innerHTML = `<section class="workspace-view">${head}
    <p class="results-meta">Updates as people finish. Shown by ID only, no names, and nobody can change it from here. The comparison counts only people who finished every method they can use, and only their first try.</p>
    <div class="tally">${cards}</div>
    <div class="notice-card notice-card--wide">
      <h2>Best method so far</h2>
      ${bestLine}
      ${thin ? '<p class="results-meta">Treat this as a hint, not a result: some methods have fewer than 5 people who finished, or none yet.</p>' : ""}
    </div>
    <h2 class="db-heading">Everyone</h2>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>ID</th><th>Group</th><th>Method</th><th>Tests</th><th>Found</th><th>Rate</th><th>False alarms</th><th>Avg time / test</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="8">Nothing here yet.</td></tr>'}</tbody>
      </table>
    </div>
    ${getParticipant() ? '<p class="next-row"><button type="button" class="secondary-button next-person">Next person →</button></p>' : ""}
  </section>`;
}

function renderSummary(slug) {
  const method = METHODS[slug];
  if (!method) { location.hash = "#/"; return; }
  const done = doneTests(slug);
  const rows = [...done.values()].sort((a, b) => a.test - b.test);
  const missing = Array.from({ length: N_TESTS }, (_, i) => i + 1).filter((t) => !done.has(t));
  document.title = `${method.title} results · Asteroid Detection Lab`;

  const head = `
    <div class="workspace-head">
      <a class="back-link" href="#/" aria-label="Back to methods">←</a>
      <div class="workspace-title"><span class="workspace-kicker">Your results</span><h1>${method.title}</h1></div>
    </div>`;

  if (missing.length) {
    app.innerHTML = `<section class="workspace-view">${head}
      <div class="notice-card">
        <h2>${rows.length} of ${N_TESTS} tests done</h2>
        <p>Your results appear after all ${N_TESTS}. Still to do: ${missing.join(", ")}.</p>
        <a class="primary-button" href="#/method/${slug}/test/${missing[0]}">Continue →</a>
      </div></section>`;
    return;
  }

  // Scores would help with the next method (same pictures), so they wait.
  if (!isResearcher() && pendingMethods().length) {
    app.innerHTML = `<section class="workspace-view">${head}
      ${methodsNudge()}
      <p class="results-meta" id="syncStatus">Saving your answers…</p>
      <button class="secondary-button" id="dlBtn" type="button" hidden>Download my results</button>
    </section>`;
    const st = document.querySelector("#syncStatus"), dl = document.querySelector("#dlBtn");
    dl.addEventListener("click", downloadMine);
    flushSync().then((ok) => {
      st.textContent = ok ? "Your answers so far are saved." : "Your answers could not be sent yet. Please download them and send the file to the person who gave you this link.";
      dl.hidden = ok;
    });
    return;
  }

  const sum = (k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
  const found = sum("found"), present = sum("asteroids_present"), fp = sum("false_positives");
  const detail = rows.map((r) => {
    const chips = (r.per_asteroid || "").split("|").filter(Boolean).map((p) => {
      const [, snr, tier, f] = p.split(":");
      return `<span class="chip ${f === "1" ? "is-found" : "is-missed"}">${esc(snr)}σ${TIER_LABEL[tier] ? ` · ${TIER_LABEL[tier]}` : ""} · ${f === "1" ? "found" : "missed"}</span>`;
    }).join("");
    return `<article class="detail-card">
      <header><b>Test ${r.test}</b><span>found ${r.found} of ${r.asteroids_present}${Number(r.false_positives) ? ` · ${r.false_positives} false alarm${Number(r.false_positives) > 1 ? "s" : ""}` : ""}</span></header>
      <div class="detail-chips">${chips || '<span class="results-meta">No asteroids in this field.</span>'}</div>
    </article>`;
  }).join("");

  app.innerHTML = `<section class="workspace-view">${head}
    <div class="tally">
      <div class="tally-tile"><span>Asteroids discovered</span><b id="cntFound">0</b></div>
      <div class="tally-tile"><span>Asteroids there</span><b id="cntPresent">0</b></div>
      <div class="tally-tile"><span>False alarms</span><b id="cntFp">0</b></div>
    </div>
    ${methodsNudge()}
    <div class="results-actions">
      <button class="primary-button" id="detailBtn" type="button">Detailed review</button>
      <button class="secondary-button" id="dlBtn" type="button">Download my results</button>
      <a class="secondary-button" href="#/">Back to methods</a>
    </div>
    <p class="results-meta" id="syncStatus">Sending your results to the researcher…</p>
    <div id="detail" class="detail-grid" hidden>${detail}</div>
  </section>`;

  const status = document.querySelector("#syncStatus");
  flushSync().then((ok) => {
    status.textContent = ok
      ? "Your results have been sent to the researcher. You can also keep your own copy with the download button."
      : "Your results could not be sent yet. Please use Download my results and send the file to the person who gave you this link.";
  });
  animateCount(document.querySelector("#cntFound"), found);
  animateCount(document.querySelector("#cntPresent"), present);
  animateCount(document.querySelector("#cntFp"), fp);
  document.querySelector("#detailBtn").addEventListener("click", () => {
    const d = document.querySelector("#detail");
    d.hidden = !d.hidden;
  });
  document.querySelector("#dlBtn").addEventListener("click", downloadMine);
}

function downloadMine(backup) {
  const mine = Array.isArray(backup) ? backup : loadResults().filter((r) => r.participant === getParticipant());
  const blob = new Blob([buildCsv(mine)], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `asteroid-study-${getParticipant()}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function route() {
  if (sending) return;
  const hash = location.hash;
  if (hash === "#/researcher" || hash === "#/researcher-off") {
    setResearcher(hash === "#/researcher");
    location.hash = "#/";
    return;
  }
  const match = hash.match(/^#\/method\/([a-z-]+)(?:\/test\/([1-8]))?$/);
  const sum = hash.match(/^#\/summary\/([a-z-]+)$/);
  teardown();
  const guided = guidedMode();
  const report = hash === "#/database" || (sum && !isDraft());
  document.querySelector("#guided-css").disabled = !guided || !!report;
  document.querySelector(".header-meta").hidden = guided;
  document.querySelector(".site-footer").hidden = guided;
  if (guided && !report) {
    routeGuided(hash);
    return;
  }
  if ((match || sum) && !getParticipant() && !isResearcher()) {
    // every saved row needs an owner, so no ID means no tests
    state.afterId = hash;
    renderHome("Please save your info first, then choose a method.");
  } else if (hash === "#/database") renderDatabase();
  else if (hash === "#/results" && isResearcher()) renderResults();
  else if (sum) renderSummary(sum[1]);
  else if (match) renderWorkspace(match[1], match[2] || 1);
  else renderHome();
  app.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "instant" });
}

// One-time move from the old typed IDs (group + a number the person chose) to
// assigned ones. Without it, anyone who took part before the change was treated
// as a stranger on their own device: the form came back and their results page
// stayed locked. Only migrates an old ID that actually has results here.
(function migrateLegacyId() {
  // Earlier researcher runs used a reserved group-zero ID on this device.
  let priorId;
  try { priorId = localStorage.getItem("adl.pid"); } catch { return; }
  if (/^(participant|amateur|student|astronomer)0$/.test(priorId)) {
    for (const key of IDENTITY_KEYS) {
      const old = localStorage.getItem(key);
      if (old !== null) localStorage.setItem("research." + key, old);
      localStorage.removeItem(key);
    }
  }
  if (lsGet(DRAFT_ID)) return;
  const g = lsGet("adl.group"), n = lsGet("adl.pnum");
  if (lsGet("adl.pid") || !g || !/^[0-9]{1,3}$/.test(n)) return;
  const old = `${g}${n}`;
  if (loadResults().some((r) => r.participant === old)) lsSet("adl.pid", old);
})();

window.addEventListener("hashchange", route);
document.addEventListener("click", (e) => {
  if (!e.target.closest(".next-person")) return;
  const message = isDraft()
    ? "Start a new participant? This will discard unfinished tests that have not been submitted."
    : "Finish for this person? Their results are already saved. The next person starts fresh.";
  if (confirm(message)) nextPerson();
});
window.addEventListener("resize", () => {
  const canvas = document.querySelector("#starField");
  if (canvas) drawStarField(canvas.dataset.method, Number(canvas.dataset.test), Number(canvas.dataset.frame));
});
route();
