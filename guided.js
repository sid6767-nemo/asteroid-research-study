// Participant-only screens. Shared study and reporting logic lives in app.js.
const GUIDED_GROUPS = [
  { slug: "participant", label: "No formal background in astronomy" },
  { slug: "amateur", label: "Astronomy enthusiast / amateur astronomer" },
  { slug: "student", label: "Astronomy or physics student" },
  { slug: "astronomer", label: "Professional astronomer / astrophysicist" },
];
const stepNames = ["Watch for movement", "Listen across images", "Listen to one image at a time"];
function renderGuidedHome() {
  document.title = "Find the asteroids · Asteroid Detection Lab";
  const pending = pendingMethods();
  const current = HUMAN_METHODS.indexOf(pending[0]);
  const finished = !pending.length;
  const sl=pending[0], num=nextTestFor(sl);
  const href=finished?(isDraft()?"#/finish":"#/complete"):guidedNextHref();
  const practiceFirst=href.startsWith("#/practice");
  const action=finished?(isDraft()?"Finish study":"View confirmation"):practiceFirst?"Start practice":
    (doneTests(sl).size?"Resume":"Start")+" real test "+num+" of "+N_TESTS;
  const stars = Array.from({length:155}, (_,i) =>
    `<circle cx="${(i*311.7)%1120}" cy="${(i*i*23.51)%370}" r="${i%11 ? .8 : 1.7}" fill="#b4d9ff" opacity="${.16+(i%6)*.09}"/>`).join("");
  app.innerHTML = `
    <section class="welcome">
      <svg class="sky" viewBox="0 0 1120 370" aria-hidden="true">
        ${stars}
        <g fill="none" stroke="#85aee9" stroke-opacity=".22">
          <ellipse cx="560" cy="211" rx="544" ry="145" transform="rotate(-9 560 211)"/>
          <ellipse cx="560" cy="211" rx="503" ry="127" transform="rotate(-9 560 211)" stroke-dasharray="3 8"/>
        </g>
        <g transform="translate(954 46)"><circle r="18" fill="#63e6df" opacity=".08"/><circle r="10" stroke="#63e6df" fill="none" opacity=".5"/><circle r="4" fill="#96fff5"/></g>
      </svg>
      <div class="intro">
        <h1>Can you spot <span>the asteroids?</span></h1>
        <p>Help us test three ways to find moving asteroids in telescope images.<br>
        <strong>${requiredMethods().length === 3 ? "Complete all three steps to finish the study." : "Complete the steps available to you."}</strong></p>
      </div>
      <ol class="journey">${HUMAN_METHODS.map((sl,i)=>{
        const done = doneTests(sl).size===N_TESTS;
        return `<li ${i===current?'aria-current="step"':""}>
          <div class="glyph">${ICONS[METHODS[sl].icon]}</div>
          <b>Step ${i+1}${done?" · Done":requiredMethods().includes(sl)?"":" · Skipped"}</b><span>${stepNames[i]}</span></li>`;
      }).join("")}</ol>
      <a class="launch" href="${href}">${action} <span aria-hidden="true">→</span></a>
      ${!finished?`<div class="mode-choice">
        ${practiceFirst?`<span>Step ${current+1} · Untimed practice</span><a href="#/method/${sl}/test/${num}">Skip practice and start real test ${num} →</a>`:
        `<a href="${practiceLink(sl)}">Try untimed practice instead</a>`}
        <details class="choose"><summary>Try another method</summary>
        ${HUMAN_METHODS.map((m,i)=>`<a href="${practiceLink(m)}">${i+1}. ${stepNames[i]} · Practice</a>`).join("")}</details>
      </div>`:""}
      <a class="sub" href="#/access">Need to skip a method for accessibility?</a>
      <details class="about"><summary>About this study</summary>
        <p>We’re comparing how people find asteroids using sight and sound. The images simulate a telescope’s view of the sky. Some contain no asteroids.</p>
        <p>Each method has eight tests of up to two minutes each. Practice is optional. Use a desktop browser and headphones or speakers.</p>
        <p>Progress stays in this browser until you submit. At the end, submit your first name, astronomy background and test results to the researcher. A random browser code helps identify repeat attempts. Public scores use an assigned ID.</p>
      </details>
      ${partway() ? '<button type="button" class="sub next-person">Start a new participant</button>' : ""}
    </section>`;
}

function renderGuidedWorkspace(slug, requestedTest = 1) {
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
  if(slug!=="blink")return renderListening(slug,testIndex);
  const field=`<div class="field-frame" id="skyStage">
    ${photoUrls(slug,testIndex).map((url,i)=>`<img class="field-img" data-frame="${i+1}" alt="" src="${url}">`).join("")}
    <div class="marker-layer" id="markerLayer"></div>
    <div class="pause-cover" id="pauseCover" hidden><strong>Paused</strong><button id="pauseResume">Resume</button></div></div>`;
  renderHunt(field,testIndex);
}
function photoUrls(slug,test){
  return [1,2,3,4].map(f=>{
    const path=`data/fields/${slug}/test-${String(test).padStart(2,"0")}/frame-${f}.png`;
    return window.pilotPhotos?.[path] || path;
  });
}

function setupGuidedAudio(slug, testIndex, stage, redrawMarkers, getFrame, stepFrame, urls) {
  const channel = AUDIO_METHODS[slug];
  const confirms = channel === "roam";      // only shift-and-stack confirms
  const box = document.querySelector("#audioBox");
  const startBtn = document.querySelector("#audioStart");
  const scoreEl = document.querySelector("#audioScore");
  const gateEl = document.querySelector("#audioGate");
  const hintEl = document.querySelector("#audioHint");
  box.hidden = false;

  const HUNT_HINT = confirms
    ? "Move slowly over the sky. Click when you hear a clear tone. Then check the ring in each photo."
    : "Move slowly over a dot. A brighter dot makes a higher, louder tone. Click to follow it into the next photo.";
  hintEl.textContent=HUNT_HINT;
  const blocked=()=>state.paused||state.locked||state.soundBlocked?.()||!stage.isConnected;
  const inputBlocked=()=>blocked()||state.inputBlocked?.();
  startBtn.addEventListener("click", async () => {
    if (state.audio) return;
    startBtn.disabled = true;
    startBtn.textContent = "Loading frames…";
    try {
      const sound=new Sonify.Audio();
      sound.start();
      state.audio=sound;
      if(confirms){
        // A separate output envelope leaves the sonification and scoring intact.
        sound.output=sound.ac.createGain();
        sound.gain.disconnect();
        sound.gain.connect(sound.output);
        sound.output.connect(sound.ac.destination);
      }
      await sound.ac.resume();
      const engine=await new Sonify.Engine().load(urls);
      if(!stage.isConnected){sound.stop();return}
      state.engine=engine;
    } catch(err){
      if(!stage.isConnected)return;
      state.audio?.stop();state.audio=null;
      startBtn.disabled=false;startBtn.textContent="Retry sound";
      hintEl.textContent="Check that your browser allows sound and try again.";
      return;
    }
    stage.focus({preventScroll:true});
    loop();
    if (state.beginTimer) state.beginTimer();
  });

  // throttle the heavy score the same way hunt.js does (90 ms)
  let needEval = true, lastEval = 0, offSky=false;
  stage.addEventListener("pointerleave",e=>{
    if(e.pointerType==="mouse"&&!state.inputBlocked?.())offSky=true;
  });
  state.onFrame = () => { needEval = true; if (state.building) buildHint(); };

  /* Confirming, as in Asteroid Hunter: after a kept mark the participant walks
   * the other frames. The cursor starts where the object should be if it moves
   * at the velocity the score found, and space confirms each frame. The sound
   * is that frame alone. The candidate only counts once every frame is done. */
  // Schedule on the audio clock so the tone ends even in a background tab.
  let limited=false, clipEnds=0;
  function volume(level,clip=false){
    const audio=state.audio;
    if(!audio?.output||!audio.ac)return;
    const now=audio.ac.currentTime, gain=audio.output.gain;
    const current=gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current,now);
    gain.linearRampToValueAtTime(level,now+0.025);
    if(clip){
      gain.setValueAtTime(1,now+1);
      gain.linearRampToValueAtTime(0,now+1.12);
    }
    clipEnds=clip?performance.now()+1120:0;
    limited=clip||level===0;
  }
  function replaySound(){
    if(!state.confirming||inputBlocked())return;
    volume(1,true);
  }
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
    // Also stop feeding the tone after the fade, including after a suspended tab resumes.
    if(state.confirming && now>=clipEnds){
      if(clipEnds)volume(0);
      state.audio?.update(0,0);
      return;
    }
    if (blocked() || (offSky && !state.confirming)) {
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
    if (state.audio) state.audio.update(state.evalOut.score, state.evalOut.conc, confirms && !state.confirming);
  }

  function moveTo(fx, fy) {
    offSky=false;
    if(confirms && limited && !state.confirming)volume(1);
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
    if(on && state.confirming)volume(0);
    needEval = true;
    if (on) {
      scoreEl.textContent = "—";
      gateEl.textContent = "paused";
      gateEl.className = "";
    }
  };

  let dragStart, dragged=false;
  stage.addEventListener("pointerdown",e=>{
    dragged=false;
    dragStart=[e.clientX,e.clientY];
  });
  stage.addEventListener("pointermove", (e) => {
    if(e.pointerType==="touch" && dragStart && Math.hypot(e.clientX-dragStart[0],e.clientY-dragStart[1])>5)dragged=true;
    if(inputBlocked())return;
    if (state.locked || state.confirming || state.paused) return;   // the tracker owns the cursor while confirming
    const r = stage.getBoundingClientRect();
    moveTo((e.clientX - r.left) / r.width * FIELD_PX,
           (e.clientY - r.top) / r.height * FIELD_PX);
  });

  // A click does exactly what space would, scored at the pointer right now
  // (not the throttled value from up to 90 ms ago).
  stage.addEventListener("click", (e) => {
    if(dragged)return;
    if (inputBlocked() || !state.engine) return;
    if (state.confirming) {
      const ring=stage.querySelector("#audioCursor").getBoundingClientRect();
      if(Math.hypot(e.clientX-ring.left-ring.width/2,e.clientY-ring.top-ring.height/2)<=22)act();
      else hintEl.textContent="Use Confirm or tap the gold ring to accept this position.";
      return;
    }
    const r = stage.getBoundingClientRect();
    moveTo((e.clientX - r.left) / r.width * FIELD_PX,
           (e.clientY - r.top) / r.height * FIELD_PX);
    state.evalOut = scoreAt(state.cursor);
    scoreEl.textContent = state.evalOut.score.toFixed(2);
    act();
  });

  stage.tabIndex = 0;
  stage.addEventListener("keydown", (e) => {
    if (inputBlocked()) return;
    const step = e.shiftKey ? 8 : 2;
    const c = state.cursor;
    let handled = true;
    switch (e.key) {
      case "ArrowLeft":  moveTo(c.x - step, c.y); break;
      case "ArrowRight": moveTo(c.x + step, c.y); break;
      case "ArrowUp":    moveTo(c.x, c.y - step); break;
      case "ArrowDown":  moveTo(c.x, c.y + step); break;
      case " ": if(!e.repeat) act(); break;
      case "Escape":
        if (state.confirming) cancelCandidate();
        else if (state.building) cancelBuild();
        else handled = false;
        break;
      default: handled = false;
    }
    if(handled && state.confirming && e.key.startsWith("Arrow"))replaySound();
    if (handled) {e.preventDefault();state.soundUpdate?.()}
  });

  function act(){
    if(inputBlocked()||!state.engine)return;
    if(state.confirming)confirmHere();
    else {
      if(state.practiceTarget){
        const [x,y]=state.practiceTarget(getFrame());
        if(Math.hypot(state.cursor.x-x,state.cursor.y-y)>10){
          hintEl.textContent=confirms?"Try closer to the dot. Sweep slowly until the tone rises.":"Try closer to the moving dot. Use Show hint if you need help.";
          return;
        }
      }
      state.evalOut=scoreAt(state.cursor);
      tryMark();
    }
    state.soundUpdate?.();
  }
  /* The gate. In the interactive shift-and-stack method a press below
   * FLOOR_MIN is refused outright: the participant heard something, but the
   * pipeline does not record it. The conventional baseline has no such gate,
   * which is exactly the property under comparison. */
  function tryMark() {
    if (blocked() || !state.engine) return;
    const sc = state.evalOut.score;
    if (channel === "roam" && sc < Sonify.FLOOR_MIN) {
      hintEl.textContent =
        "That sound was too faint. Move slowly and try a stronger tone.";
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
        refuseBuild(`No clear tone there. Listen near the position you circled in photo ${f - 1}.`);
        return;
      }
      if (Math.hypot(hit.x - prev[0], hit.y - prev[1]) > HOP_PX) {
        refuseBuild(`Try closer to your circle in photo ${f - 1}. The dot only moves a little.`);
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
    hintEl.textContent=f<b.unlocked?"Correct the position here, then choose Continue below the image.":
      "Listen near the last position. Circle the same dot again to continue.";
  }

  function saveBuild() {
    const t = state.building.track;
    state.markers.push({ nx: t[0][0] / FIELD_PX, ny: t[0][1] / FIELD_PX, frame: 1,
                         score: state.building.score, track: t.slice() });
    state.building = null;
    stepFrame(1);
    state.refreshFrameButtons();
    hintEl.className = "audio-hint";
    offSky=true;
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
    lastEval=-Infinity;
    replaySound();
    hintEl.textContent="Listen for one second. Confirm if the gold ring follows the dot, or replay the sound to check again.";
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
    volume(0);
    offSky=true;
    hintEl.textContent="Dot saved.";
  }

  function cancelCandidate() {
    const start = pending.track[0];
    pending = null;
    state.confirming = false;
    stepFrame(1);
    moveTo(start[0], start[1]);
    volume(0);
    offSky=true;
    hintEl.textContent = "Dot cancelled. Move slowly across the sky to try again.";
  }

  drawCursor();
  return {act,moveTo,replaySound,instructions:HUNT_HINT,cancel(){
    if(state.confirming)cancelCandidate();
    else if(state.building)cancelBuild();
    state.soundUpdate?.();
  }};
}

const practiceLink=sl=>sl==="blink"?"#/practice":"#/practice/"+sl;
function guidedNextHref(){
  const sl=pendingMethods()[0];
  if(!sl)return "#/finish";
  if(!doneTests(sl).size && !lsGet(sl==="blink"?"adl.trained":"adl.trained."+sl)) return practiceLink(sl);
  return `#/method/${sl}/test/${nextTestFor(sl)}`;
}
function showSaved(slug,test,reason){
  const next=nextTestFor(slug);
  app.innerHTML=`<section class="victory"><div>✓</div><h1>${METHODS[slug].title} · Test ${test} saved</h1>
    <p>${reason==="timer"?"Time ran out. We saved the dots you finished tracking. ":""}${doneTests(slug).size} of ${N_TESTS} tests complete.</p>
    <a class="launch" href="${next?`#/method/${slug}/test/${next}`:`#/summary/${slug}`}">${next?"Start test "+next:pendingMethods().length?"Continue":"Add your details"} →</a>
    <a class="sub" href="#/">Back to all steps</a></section>`;
  app.querySelector(".launch").focus();window.scrollTo(0,0);
}
function accessPage() {
  app.innerHTML = `<section class="wrapup"><a href="#/">← All steps</a>
    <h1>Choose accessible methods</h1>
    <p>Skip a method if you can’t use it. Tests you’ve already completed will be kept.</p>
    <form><fieldset>
      <label><input type="checkbox" name="vis"> Blind or low vision · Skip the visual method</label>
      <label><input type="checkbox" name="hear"> Hearing difficulty · Skip both sound methods</label>
    </fieldset><button class="launch">Save and return →</button></form></section>`;
  const form = app.querySelector("form");
  for (const k of ["vis", "hear"]) form.elements[k].checked = lsGet("adl." + k) === "1";
  form.onsubmit = event => {
    event.preventDefault();
    if (form.elements.vis.checked && form.elements.hear.checked) {
      form.elements.hear.setCustomValidity("Choose one option so at least one method is available.");
      form.elements.hear.reportValidity();
      return;
    }
    for (const k of ["vis", "hear"]) lsSet("adl." + k, form.elements[k].checked ? "1" : "0");
    location.hash = "#/";
  };
  form.onchange = () => form.elements.hear.setCustomValidity("");
}

let sending = false;
function finishPage(){
  if (pendingMethods().length) return renderGuidedHome();
  if (!isDraft()) return completionPage();
  const session = getParticipant();
  const claimKey = "adl.claim." + session;
  document.title = "One last step · Asteroid Detection Lab";
  app.innerHTML = `<section class="wrapup">
    <a href="#/">← All steps</a>
    <h1>One last step</h1>
    <p>${requiredMethods().length === 3 ? "All three methods complete." : "Your tests are complete."} Add your details to send your results to the researcher.</p>
    <form>
      <label>First name<input type="text" name="name" autocomplete="given-name" maxlength="60" required></label>
      <label>What is your background in astronomy?
        <select name="group" required><option value="">Choose the closest match</option>
          ${GUIDED_GROUPS.map(g=>`<option value="${g.slug}">${g.label}</option>`).join("")}
        </select>
      </label>
      <label>Listening device (optional)<select name="audio_device">
        <option value="">Choose a device</option><option>Headphones</option><option>Speakers</option><option>Not sure</option>
      </select></label>
      <fieldset><legend>Do either of these apply? (optional)</legend>
        <label><input type="checkbox" name="vision_impaired"> Blind or low vision</label>
        <label><input type="checkbox" name="hearing_difficulty"> Hearing difficulty</label>
      </fieldset>
      <button class="launch" type="submit">Submit results →</button>
      <div role="status"></div>
    </form></section>`;
  const form = app.querySelector("form");
  form.elements.vision_impaired.checked = lsGet("adl.vis") === "1";
  form.elements.hearing_difficulty.checked = lsGet("adl.hear") === "1";
  const group = form.elements.group;
  const first = form.elements.namedItem("name");
  const status = form.querySelector('[role="status"]');
  const button = form.querySelector("button");
  const claimed = lsGet(claimKey);
  if (claimed) {
    group.value = claimed.replace(/[0-9]+$/, "");
    group.disabled = true;
  }
  first.oninput = () => first.setCustomValidity("");
  form.onsubmit = async event => {
    event.preventDefault();
    if (sending || session !== getParticipant() || !isDraft()) return;
    if (!first.value.trim()) {
      first.setCustomValidity("Enter your first name.");
      first.reportValidity();
      return;
    }
    const details = {
      name: first.value.trim(), group: group.value, browser_id: getBrowserId(),
      audio_device: form.elements.audio_device.value,
      vision_impaired: form.elements.vision_impaired.checked ? "yes" : "no",
      hearing_difficulty: form.elements.hearing_difficulty.checked ? "yes" : "no"
    };
    const incomplete = HUMAN_METHODS.filter(m => doneTests(m).size < N_TESTS);
    if (incomplete.some(m => m === "blink" ? details.vision_impaired !== "yes" : details.hearing_difficulty !== "yes")
        || (incomplete.length && details.vision_impaired === "yes" && details.hearing_difficulty === "yes")) {
      status.textContent = "Your answers differ from the methods you skipped. Return to All steps to update your accessibility choices.";
      return;
    }
    sending = true;
    for (const control of form.elements) control.disabled = true;
    button.textContent = "Submitting…";
    status.textContent = "";
    try {
      let participant = lsGet(claimKey);
      if (!participant) {
        const claim = await postStudy("/api/claim-id", {group: details.group});
        if (!new RegExp("^" + details.group + "[0-9]{1,3}$").test(claim.id)) throw Error("Invalid ID");
        participant = claim.id;
        localStorage.setItem(claimKey, participant);
      }
      // Only a deliberate Submit creates named records. Replace this run
      // on retry, preserving prior participants and the original CSV format.
      const rows = HUMAN_METHODS.flatMap(method =>
        Array.from(doneTests(method).values(), row => ({...row, ...details, participant})));
      const others = loadResults().filter(row => row.participant !== participant);
      const keys = [...new Set(rows.map(row => participant + "|" + row.method))];
      if (syncInProgress) await syncInProgress;
      localStorage.setItem(STORE_KEY, JSON.stringify([...others, ...rows]));
      localStorage.setItem("adl.dirty", JSON.stringify([...new Set([...getDirty(), ...keys])]));
      localStorage.setItem("adl.guided.pending", participant);
      await flushSync();
      if (getDirty().some(key => keys.includes(key))) throw Error("Retry required");
      confirmSubmission(participant, details);
      sending = false;
      if (location.hash === "#/complete") route();
      else location.hash = "#/complete";
    } catch {
      status.textContent = "We couldn’t confirm all results. Your tests are saved in this browser. Check your connection and try again.";
      for (const control of form.elements) control.disabled = false;
      group.disabled = !!lsGet(claimKey);
      if (!app.querySelector("#backup")) {
        const backup = document.createElement("button");
        backup.type = "button";
        backup.id = "backup";
        backup.className = "sub";
        backup.textContent = "Download my results";
        backup.onclick = () => downloadMine(loadResults(DRAFT_ROWS).map(row =>
          ({ ...row, ...details, participant: lsGet(claimKey) || session })));
        form.after(backup);
      }
      button.textContent = "Retry submission →";
    } finally {
      sending = false;
    }
  };
}
function confirmSubmission(participant, details) {
  localStorage.setItem(SUBMITTED, participant);
  localStorage.setItem("adl.pid", participant);
  lsSet("adl.group", details.group);
  lsSet("adl.vis", details.vision_impaired === "yes" ? "1" : "0");
  lsSet("adl.hear", details.hearing_difficulty === "yes" ? "1" : "0");
  setAudio(details.audio_device);
  localStorage.removeItem(DRAFT_ROWS);
  localStorage.removeItem("adl.claim." + lsGet(DRAFT_ID));
  localStorage.removeItem("adl.guided.pending");
}

// A previous submit may have been interrupted after one or more uploads.
// Retry only the queued methods and keep the same server-assigned identity.
async function resumeSubmission(participant) {
  const rows = loadResults().filter(row => row.participant === participant);
  if (!rows.length) {
    localStorage.removeItem("adl.guided.pending");
    finishPage();
    return;
  }
  sending = true;
  app.innerHTML = '<section class="victory"><h1 role="status">Checking your submission…</h1></section>';
  try {
    await flushSync();
    if (getDirty().some(key => key.startsWith(participant + "|"))) throw Error("Retry required");
    confirmSubmission(participant, rows[0]);
    completionPage();
  } catch {
    app.innerHTML = `<section class="victory"><h1>Results saved on this device</h1>
      <p>We couldn’t confirm all your results. Check your connection and try again.</p>
      <button class="launch" id="retry">Retry submission</button>
      <button class="sub" id="backup">Download my results</button></section>`;
    app.querySelector("#retry").onclick = () => resumeSubmission(participant);
    app.querySelector("#backup").onclick = () => downloadMine(rows);
  } finally {
    sending = false;
  }
}

async function postStudy(url, body) {
  const response = await fetch(url, {
    method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error("Submission failed");
  return response.json();
}
function completionPage(){
  if (isDraft()) return finishPage();
  document.title = "Results submitted · Asteroid Detection Lab";
  app.innerHTML = `<section class="victory"><div>✓</div><h1>Results submitted</h1>
    <p>Thank you. The researcher has received your results.</p>
    <a class="launch" href="#/database">View study results →</a>
    <p>Your results</p>
    ${HUMAN_METHODS.filter(m => doneTests(m).size === N_TESTS).map(m =>
      `<a class="sub" href="#/summary/${m}">${METHODS[m].title} →</a>`).join("")}
    <button class="sub" id="myCsv">Download my results</button>
    <button class="sub next-person">Start a new participant</button></section>`;
  app.querySelector("#myCsv").onclick = downloadMine;
}
function routeGuided(hash){
  const pending = lsGet("adl.guided.pending");
  if (isDraft() && pending && pending === lsGet("adl.claim." + getParticipant())) {
    resumeSubmission(pending);
    return;
  }
  if (getDirty().length) flushSync();
  const match=hash.match(/^#\/method\/(blink|sid|conventional)(?:\/test\/([1-8]))?$/);
  if(!getParticipant()){
    lsSet(DRAFT_ID,"draft-"+crypto.randomUUID());
    if(!getParticipant()){app.innerHTML="<p>Allow local browser storage to save progress, then reload this page.</p>";return}
  }
  if (!isDraft()) {
    completionPage();
  } else if (hash === "#/access") accessPage();
  else if(hash==="#/practice")renderHunt(null,0);
  else if(["#/practice/sid","#/practice/conventional"].includes(hash))renderListening(hash.split("/")[2]);
  else if(match)renderGuidedWorkspace(match[1],Number(match[2] || nextTestFor(match[1]) || 1));
  else if(hash==="#/feedback"||hash==="#/finish")finishPage();
  else if(hash==="#/complete")completionPage();
  else if(hash.startsWith("#/summary/")){
    const m=pendingMethods()[0];
    if(!m)finishPage();
    else{
      const i=HUMAN_METHODS.indexOf(m);
      app.innerHTML=`<section class="victory"><div>✓</div><h1>Step ${i+1} · ${stepNames[i]}</h1>
      <p>Try an untimed practice round before starting the next set of tests.</p>
      <a class="launch" href="${practiceLink(m)}">Start practice →</a>
      <a class="sub" href="#/method/${m}/test/${nextTestFor(m)}">Skip practice and start real test ${nextTestFor(m)} →</a></section>`;
    }
  }else renderGuidedHome();
  if (app.querySelector(".visual")) bindTestHelp(match?.[1]);
  app.focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"});
}

// Reuse each screen's Pause and photo controls so help and shortcuts
// cannot advance a locked frame or spend time while the dialog is open.
function bindTestHelp(method) {
  const pause = app.querySelector("#pause");
  const tips = {
    blink: "Play the four photos and watch for moving dots. Stop to circle each one. Replay as often as you like. Choose another photo to mark the same dots there. Click a circle to remove it.",
    sid: "Scan slowly for a higher, pulsing tone. Select the dot, then check the gold ring in each of the next three photos. Confirm each position or cancel the dot. Keep listening for more.",
    conventional: "Listen for a higher, louder tone. Select the dot, then locate it yourself in the next three photos. Cancel if it stays still. Keep listening for other moving dots."
  };
  if (pause && tips[method]) {
    const open = document.createElement("button");
    open.className = "test-help";
    open.textContent = "Help";
    app.querySelector(".visual-head span").after(open);
    const dialog = document.createElement("dialog");
    dialog.className = "info-dialog";
    dialog.setAttribute("aria-labelledby", "helpTitle");
    dialog.innerHTML = `<h2 id="helpTitle">How to use ${METHODS[method].title}</h2>
      <p>${tips[method]}</p>
      <p>${method === "blink" ? "Use 1–4 or the arrow keys when photo buttons appear." :
        "Use the arrow keys to move the ring and Space to select. Escape cancels a dot."}</p>
      <p>Some fields have no asteroids. Review your selections and save when you’re finished. The timer pauses while help is open.</p>
      <form method="dialog"><button class="primary-button">Back to test</button></form>`;
    app.append(dialog);
    let resume = false;
    open.onclick = () => {
      resume = !pause.hidden && pause.textContent === "Pause";
      if (resume) pause.click();
      dialog.showModal();
    };
    dialog.onclose = () => {
      if (resume && pause.isConnected && pause.textContent === "Resume") pause.click();
    };
  }
  state.keyHandler = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,textarea,select") ||
        app.querySelector("dialog[open]") || pause?.textContent === "Resume") return;
    const photos = [...app.querySelectorAll(".picks button")].filter(b => b.getClientRects().length);
    if (!photos.length) return;
    const current = photos.findIndex(b => b.getAttribute("aria-pressed") === "true");
    const visual = app.querySelector(".sound") === null;
    let index;
    if (/^[1-4]$/.test(event.key)) index = Number(event.key) - 1;
    else if (event.key === "," || (visual && event.key === "ArrowLeft")) index = (current + 3) % 4;
    else if (event.key === "." || (visual && event.key === "ArrowRight")) index = (current + 1) % 4;
    if (photos[index] && !photos[index].disabled) {
      event.preventDefault();
      photos[index].click();
    }
  };
  document.addEventListener("keydown", state.keyHandler);
}
