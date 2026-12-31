function renderHunt(field,test) {
  const practice = !test;
  const upcoming = nextTestFor("blink");
  const realHref = upcoming ? `#/method/blink/test/${upcoming}` : "#/summary/blink";
  const realLabel = !upcoming ? "Continue study" : upcoming===1 ? "Start real test" : "Resume real test "+upcoming;
  const targets = f => [[.23 + f*.045, .29 + f*.022],[.77 - f*.036, .69 - f*.024]];
  const defaultInterval=practice ? 200 : 300;
  let frame=1, phase="ready", speed=defaultInterval, playback, paused=false, disposed=false, hints=false, locked=false;
  const marks=[], history=Array.from({length:5},()=>[]);
  const count=f=>marks.filter(m=>m.frame===f).length;
  const complete=()=>[1,2,3,4].every(f=>count(f)===2);
  document.title=practice?"Practice · Find the asteroids":`Method A · Test ${test}`;
  app.innerHTML=`<section class="workspace-view visual hunt" data-accent="blue">
    <header class="visual-head">
      <div><a href="#/">← All steps</a><span>Step 1 · Method A</span>
      <h1 class="${practice?"training-title":"test-title"}">${practice?"Practice round":`Real test ${test} of ${N_TESTS}`}</h1></div>
      <div class="clock">${practice?`<a class="start-real" href="${realHref}">${realLabel} →</a>`:'<div><strong id="time">02:00</strong><button id="pause" hidden>Pause</button></div>'}</div>
    </header>
    <p class="context">These four photos show the same patch of sky at different times. <b>Stars stay still. Asteroids move.</b></p>
    <div class="visual-grid hunt-grid">
      <section class="photo-area">
        ${field || '<div class="field-frame" id="skyStage"><canvas width="640" height="640"></canvas><div class="marker-layer" id="markerLayer"></div></div>'}
        <div class="photo-status"><span id="photoLabel"></span><span id="total"></span></div>
      </section>
      <aside class="visual-guide">
        <ol class="phases">${(practice?["Find","Mark","Real test"]:["Find","Mark","Save"]).map((v,i)=>`<li><b>${i+1}</b>${v}</li>`).join("")}</ol>
        <div id="guide"></div>
        <div id="feedback" role="status"></div>
      </aside>
    </div>
  </section>`;
  const root=app.querySelector(".hunt"), q=s=>root.querySelector(s);
  const stage=q("#skyStage"), guide=q("#guide"), feedback=q("#feedback"), layer=q("#markerLayer");
  if(practice) root.addEventListener("click",e=>{
    if(e.target.closest(".start-real")) lsSet("adl.trained","1");
  });
  function stop(){clearInterval(playback); playback=null;}
  state.disposeHunt=()=>{disposed=true;stop();};
  // Practice has its own synthetic sky. It never loads the scored fields or writes trial rows.
  function drawSample(displayed){
    const ctx=q("canvas").getContext("2d");
    ctx.fillStyle="#060a13";ctx.fillRect(0,0,640,640);
    let seed=237;
    const rnd=()=> (seed=seed*16807%2147483647)/2147483647;
    function dot(x,y,r,a){
      const g=ctx.createRadialGradient(x,y,0,x,y,r*3);
      g.addColorStop(0,`rgba(255,255,255,${a})`);g.addColorStop(.25,`rgba(224,240,255,${a*.9})`);g.addColorStop(1,"rgba(166,194,255,0)");
      ctx.fillStyle=g;ctx.fillRect(x-3*r,y-3*r,6*r,6*r);
    }
    for(let i=0;i<1400;i++)dot(rnd()*640,rnd()*640,.25+2.5*rnd()**5,.2+.8*rnd());
    targets(displayed).forEach(([x,y],i)=>{
      dot(x*640,y*640,4.5,1);
      if(hints && phase==="mark" && !marks.some(m=>m.frame===frame&&m.id===i)){
        ctx.beginPath();ctx.setLineDash([5,5]);ctx.strokeStyle="#ffcf71";ctx.lineWidth=2;
        ctx.arc(x*640,y*640,23,0,2*Math.PI);ctx.stroke();
      }
    });
  }
  function draw(displayed=frame){
    if(practice)drawSample(displayed);
    else root.querySelectorAll(".field-img").forEach(el=>el.classList.toggle("is-visible",+el.dataset.frame===displayed));
    layer.replaceChildren();
    marks.forEach((m,i)=>{
      if(m.frame!==displayed)return;
      const editable=phase==="mark"&&!paused&&!locked;
      const ring=document.createElement(editable?"button":"span");
      ring.className="marker";
      ring.style.left=`${100*m.nx}%`;ring.style.top=`${100*m.ny}%`;
      if(editable){
        ring.setAttribute("aria-label","Remove circle");
        ring.onclick=e=>{e.stopPropagation();remember();marks.splice(i,1);update("Mark removed.")};
      }else{
        ring.setAttribute("aria-hidden","true");
      }
      layer.append(ring);
    });
    q("#photoLabel").textContent=`Photo ${displayed} of 4`;
    q("#total").textContent=phase==="play"?(marks.length?"Circles shown on each marked photo":"Playing"):phase==="ready"?"":`${marks.length} ${marks.length===1?"circle":"circles"} across all photos`;
    root.querySelectorAll("[data-f]").forEach(b=>{
      const f=+b.dataset.f;
      b.setAttribute("aria-pressed",String(frame===f));
      if(practice){
        const n=count(f);
        b.classList.toggle("both-found",n===2);
        b.innerHTML=`Photo ${f}<small>${n===2?"✓ Both circled":n===1?"1 of 2 circled":"To do"}</small>`;
        return;
      }
      b.innerHTML=`${f}<small>${count(f)} ${count(f)===1?"dot":"dots"} circled</small>`;
    });
  }
  function remember(){history[frame].push(marks.filter(m=>m.frame===frame))}
  function update(message=""){
    draw();
    feedback.textContent=message;
    if(phase!=="mark")return;
    q("#undo").disabled=!history[frame].length;
    q("#review").hidden=practice;
    const next=frame<4 && (!practice || count(frame)) ? frame+1 : null;
    if(practice) {
      const remaining=[1,2,3,4].filter(f=>!count(f));
      const list=new Intl.ListFormat("en").format(remaining.map(String));
      q("#startNow").hidden=remaining.length>0;
      q("#photoLabel").textContent="Photo "+frame+" of 4";
      q("#total").textContent=(4-remaining.length)+" of 4 photos tried";
      q("#progress").textContent=remaining.length ?
        (remaining.length===1?"Still to try: photo ":"Still to try: photos ")+list :
        "✓ You’ve tried all 4 photos";
      q("#markPrompt").textContent=!count(frame) ?
        "Circle the same two moving dots in all four photos. Start with a dot in photo "+frame+"." :
        count(frame)===1 ? "You circled one dot in photo "+frame+". Try to find the second one." :
        "Photo "+frame+" done! You circled both moving dots."+(next?" Find them again in photo "+next+".":"");
    }
    q("#next").hidden=!next;
    q("#next").dataset.to=next||"";
    q("#review").textContent=marks.length?"Review circles →":"I found nothing →";
    q("#next").textContent=next ? "Continue to photo "+next+" →" : "Next photo →";
    if(practice && !message && complete()) feedback.textContent="Great! You found both asteroids in all four photos.";
  }
  function select(f){
    const changed=f!==frame;
    frame=f;
    hints=false;
    if(changed && phase==="mark"){
      speed=defaultInterval;
      show("play");
      return;
    }
    update();
  }
  stage.addEventListener("click",e=>{
    if(phase!=="mark"||paused||locked||e.target.closest("button"))return;
    const r=stage.getBoundingClientRect();
    let nx=(e.clientX-r.left)/r.width,ny=(e.clientY-r.top)/r.height,id;
    if(practice){
      id=targets(frame).findIndex(([x,y])=>Math.hypot(nx-x,ny-y)<.038);
      if(id<0){feedback.textContent="Try again. Replay the photos or use a hint to spot what moves.";return}
      if(marks.some(m=>m.frame===frame&&m.id===id))return;
      [nx,ny]=targets(frame)[id];
    }
    remember();marks.push({frame,nx,ny,id});update();
  });
  function play(){
    stop();
    // Only the displayed photo changes during playback. The selected photo stays fixed.
    let displayed=frame;
    playback=setInterval(()=>{displayed=displayed%4+1;draw(displayed)},speed);
  }

  function show(next){
    const toggling=guide.contains(document.activeElement) && ["stop","replay"].includes(document.activeElement.id);
    stop();phase=next;root.dataset.phase=phase;
    const n=phase==="mark"?1:phase==="review"?2:0;
    root.querySelectorAll(".phases li").forEach((li,i)=>{
      li.classList.toggle("past",i<n);li.setAttribute("aria-current",i===n?"step":"false");
      li.querySelector("b").textContent=i<n?"✓":i+1;
    });
    if(phase==="ready"){
      guide.innerHTML=`<h2>${practice?"Spot the moving dots":"Find the moving dots"}</h2>
        <p>${practice?"Two asteroids are moving. Watch for dots that shift position as the photos repeat.":"Watch for dots that change position. There may be several, or none at all."}</p>
        <button class="go" id="play">▶ &nbsp; ${practice?"Play practice photos":"Start timed test"}</button>
        <p class="quiet">${practice?"Take your time. Practice isn’t scored.":"You have two minutes. This test counts toward your results."}</p>
        ${practice?"":'<a class="practice-option" href="#/practice">Practice first</a>'}`;
      q("#play").onclick=()=>{
        if(!practice){state.timerStarted=true;q("#pause").hidden=false;runClock()}
        show("play");
      };
    }else if(phase==="play"){
      guide.innerHTML=`<button class="go" id="stop">Ⅱ &nbsp; Stop to mark photo ${frame}</button>
        <h2>Watch for movement</h2>
        <p>All four photos repeat. Stop to circle dots in <b>photo ${frame}</b>. Replay as often as you like.</p>
        <div class="speed"><label for="speed">Playback speed</label><output id="rate"></output></div>
        <input type="range" id="speed" min="1" max="15" value="${16-speed/100}">
        <div class="ends"><span>Slower</span><span>Faster</span></div>`;
      q("#stop").onclick=()=>{
        show("mark");
      };
      q("#speed").oninput=()=>{speed=(16-Number(q("#speed").value))*100;q("#rate").textContent=`${(1000/speed).toFixed(1)} photos/s`;play()};
      q("#speed").oninput();
    }else if(phase==="mark"){
      guide.innerHTML=`<button class="go" id="replay">▶ &nbsp; Replay photos</button>
        <h2>Mark photo ${frame} of 4</h2>
        ${practice?'<p id="markPrompt"></p><div id="progress" role="status"></div>':'<p>Circle each moving dot you spot. Replay brings you back to this photo.</p>'}
        <div class="picks">${[1,2,3,4].map(f=>`<button data-f="${f}"></button>`).join("")}</div>
        <div class="tools"><button id="undo">↶ Undo</button>${practice?'<button id="hint">Hint</button>':""}</div>
        <button id="next" hidden>Next photo →</button>
        ${practice?`<a id="startNow" class="start-real launch" href="${realHref}" hidden>${realLabel} →</a>`:""}
        <p class="quiet">Each photo keeps its own circles. Click a circle to remove it.</p>
        <button id="review">Review circles →</button>`;
      root.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>select(+b.dataset.f));
      q("#next").onclick=()=>select(Number(q("#next").dataset.to));
      q("#undo").onclick=()=>{
        const previous=history[frame].pop();
        if(!previous)return;
        const other=marks.filter(m=>m.frame!==frame);
        marks.splice(0,marks.length,...other,...previous);
        update("Last change undone.");
      };
      q("#replay").onclick=()=>show("play");
      q("#review").onclick=()=>show("review");
      if(practice)q("#hint").onclick=()=>{hints=true;update("Look inside the dashed circles.")};
    }else{
      guide.innerHTML=`<h2>${practice?"You’ve got it!":marks.length?"Ready to save?":"No moving dots?"}</h2>
        <p>${practice?"You tracked two asteroids across four photos. The real tests won’t show hints.":marks.length?"Check your marks before saving. You can still go back and change them.":"Save this test with no marks, or go back for another look."}</p>
        <div class="picks">${[1,2,3,4].map(f=>`<button data-f="${f}"></button>`).join("")}</div>
        <button class="go" id="save">${practice?"Finish practice":"Save test"} ✓</button>
        <button id="edit">Back to marking</button>`;
      root.querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>select(+b.dataset.f));
      q("#edit").onclick=()=>show("mark");
      q("#save").onclick=()=>finish(marks.length?"view_results":"none_detected");
    }
    update();
    if(toggling)q("#replay, #stop")?.focus({preventScroll:true});
  }
  function runClock(){
    state.timer=setInterval(()=>{
      state.remaining--;q("#time").textContent=formatTime(state.remaining);
      if(state.remaining<=0)finish("timer");
    },1000);
  }
  if(!practice){
    q("#pause").onclick=()=>{
      if(locked)return;
      paused=!paused;
      q("#pauseCover").hidden=!paused;
      q(".visual-guide").inert=paused;
      q("#pause").textContent=paused?"Resume":"Pause";
      stage.querySelector("#markerLayer").inert=paused;
      if(paused){clearInterval(state.timer);stop()}
      else{runClock();if(phase==="play")play()}
    };
    q("#pauseResume").onclick=e=>{e.stopPropagation();q("#pause").click()};
  }
  async function finish(reason){
    if(locked||practice)return;
    locked=true;stop();clearInterval(state.timer);
    if(!practice){
      q("#pause").hidden=true;
      guide.innerHTML="<h2>Saving test…</h2>";feedback.textContent="";
      try{
        const truth=await loadTruth();
        if(disposed)return;
        state.markers=marks;
        scoreTrial(truth,"blink",test,reason);
      }catch(e){
        guide.innerHTML='<p>Couldn’t save this test. Your marks are still here.</p><button id="retry">Retry</button>';
        q("#retry").onclick=()=>{locked=false;finish(reason)};return;
      }
    }else lsSet("adl.trained","1");
    showSaved("blink",test,reason);
  }
  show("ready");
}
