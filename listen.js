function samplePhotos(target){
  return [1,2,3,4].map(frame=>{
    const c=document.createElement("canvas");c.width=c.height=512;
    const ctx=c.getContext("2d"),im=ctx.createImageData(512,512);
    let seed=frame*713;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    for(let i=0;i<im.data.length;i+=4){
      const v=14+rand()*14;
      im.data.set([v,v,v,255],i);
    }
    ctx.putImageData(im,0,0);
    seed=412;
    function star(x,y,a,r){
      const g=ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,`rgba(255,255,255,${a})`);g.addColorStop(1,"rgba(255,255,255,0)");
      ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    for(let i=0;i<370;i++)star(rand()*512,rand()*512,rand()**3,1+rand()*2.6);
    star(...target(frame),1,4);
    return c.toDataURL();
  });
}
function renderListening(slug,test=0){
  const practice=!test, auto=slug==="sid", step=auto?2:3, next=nextTestFor(slug);
  const real=next?`#/method/${slug}/test/${next}`:`#/summary/${slug}`;
  const realLabel=next?(next===1?"Start real test":"Resume real test "+next):"Continue study";
  const method=METHODS[slug], target=f=>[201+(f-1)*5,226+(f-1)*2];
  let frame=1, reviewing=false, ready=false, disposed=false, hint=false;
  Object.assign(state,{markers:[],remaining:DEFAULT_SECONDS,limit:DEFAULT_SECONDS,timerStarted:false,refused:0,building:null,confirming:false,locked:false,paused:false,cursor:{x:256,y:256},evalOut:{score:0,conc:0}});
  const urls=practice?samplePhotos(target):photoUrls(slug,test);
  document.title=`${method.title} · ${practice?"Practice":"Test "+test}`;
  app.innerHTML=`<section class="workspace-view visual hunt sound" data-accent="${method.accent}">
    <header class="visual-head"><div><a href="#/">← All steps</a><span>Step ${step} · ${method.title}</span>
    <h1 class="${practice?"training-title":"test-title"}">${practice?"Practice round":`Real test ${test} of ${N_TESTS}`}</h1></div>
    <div class="clock">${practice?`<a class="start-real" href="${real}">${realLabel} →</a>`:'<div><strong id="time">02:00</strong><button id="pause" hidden>Pause</button></div>'}</div></header>
    <p class="context">${auto?"Listen for movement across four photos. <b>The ring follows the dot for you.</b>":"Listen to one photo at a time. <b>Follow the same dot through four photos.</b>"}</p>
    <div class="visual-grid hunt-grid">
    <section class="photo-area">
      <div id="skyStage" class="field-frame" aria-label="Sky. Move with arrow keys and press space to select.">
        ${urls.map((src,i)=>`<img class="field-img ${i?"":"is-visible"}" src="${src}" alt="">`).join("")}
        <div id="markerLayer"></div><span id="helper" hidden></span>
        <div class="pause-cover" hidden><strong>Paused</strong><button id="resume">Resume</button></div>
      </div>
      <div class="photo-status"><span id="photo"></span><span id="saved"></span></div>
    </section>
    <aside class="visual-guide">
      <ol class="phases">${["Listen",auto?"Confirm":"Follow","Save"].map((s,i)=>`<li><b>${i+1}</b>${s}</li>`).join("")}</ol>
      <div id="audioBox">
        <h2 id="taskTitle"></h2>
        <p id="audioHint" role="status"></p>
        <span hidden id="audioScore"></span><span hidden id="audioGate"></span>
        <div id="intro"><p class="quiet">Use headphones or speakers at a comfortable volume. A mouse works best.</p>
        <button id="audioStart" class="go">${practice?"Start listening practice":"Start timed test"}</button>
        <p class="quiet">${practice?"Take your time. Practice isn’t scored.":"You have two minutes once the sound starts."}</p>
        ${practice?"":`<a class="practice-option" href="#/practice/${slug}">Practice first</a>`}</div>
        <div id="live" hidden>
          <div id="steps" class="picks">${[1,2,3,4].map(f=>`<button data-frame="${f}">${f}</button>`).join("")}</div>
          <button id="confirm" class="go" hidden></button>
          <button id="pick" hidden>Circle at cursor</button>
          <button id="cancel" hidden>Cancel this dot</button>
          <div class="tools"><button id="undo">↶ Undo last dot</button>${practice?'<button id="hint">Show hint</button>':""}</div>
          <button id="review"></button>
          <button id="save" class="go" hidden>Save test ✓</button>
          <button id="edit" hidden>Keep listening</button>
          ${practice?`<a class="start-real launch" id="trained" hidden href="${real}">${realLabel} →</a>`:""}
        </div>
      </div>
    </aside></div></section>`;
  const root=app.querySelector(".sound"), q=s=>root.querySelector(s), stage=q("#skyStage"), guide=q("#audioHint");
  state.disposeHunt=()=>{disposed=true;coach?.dispose()};
  const controls=setupGuidedAudio(slug,test,stage,draw,()=>frame,go,urls);
  const coach=(auto?guideTracking:guideManual)(root,practice,target,controls,update);
  function go(f){frame=f;state.onFrame?.();draw()}
  function draw(){
    const tracking=state.confirming||!!state.building,n=state.markers.length;
    q("#photo").textContent=`Photo ${frame} of 4`;
    q("#saved").textContent=`${n} ${n===1?"dot":"dots"} saved`;
    root.querySelectorAll("img").forEach((im,i)=>im.classList.toggle("is-visible",i===frame-1));
    root.querySelectorAll(".marker").forEach(el=>el.remove());
    for(const m of [...state.markers,...(state.building?[state.building]:[])]){
      const at=m.track[frame-1];if(!at)continue;
      const el=document.createElement("span");el.className="marker";
      el.style.cssText=`left:${at[0]/5.12}%;top:${at[1]/5.12}%;pointer-events:none`;
      q("#markerLayer").append(el);
    }
    const k=reviewing||practice&&n&&!tracking?2:tracking?1:0;
    root.querySelectorAll(".phases li").forEach((el,i)=>{el.setAttribute("aria-current",k===i?"step":"false");el.classList.toggle("past",i<k)});
    q("#taskTitle").textContent=reviewing?"Ready to save?":tracking?`${auto?"Confirm":"Find"} the dot in photo ${frame}`:n?"Dot saved":auto?"Listen for a moving dot":"Listen for a bright dot";
    q("#intro").hidden=ready;q("#live").hidden=!ready;
    q("#helper").hidden=!practice||!ready||!hint||state.confirming||reviewing;
    if(practice){const [x,y]=target(frame);q("#helper").style.cssText=`left:${x/5.12}%;top:${y/5.12}%`;
      q("#trained").hidden=!n||tracking;q("#hint").textContent=hint?"Hide hint":"Show hint"}
    q("#steps").hidden=auto||!tracking;
    root.querySelectorAll("[data-frame]").forEach(b=>{
      const f=+b.dataset.frame;b.disabled=auto||f>(state.building?.unlocked||1);
      b.setAttribute("aria-pressed",String(f===frame));
      b.onclick=()=>{if(!auto&&!b.disabled)go(f)};
    });
    q("#confirm").hidden=!state.confirming;
    q("#confirm").textContent=`Confirm photo ${frame} →`;
    q("#pick").hidden=reviewing||state.confirming;
    q("#cancel").hidden=!tracking;
    q("#undo").disabled=!n;
    q(".tools").hidden=reviewing||state.confirming||(!practice&&(tracking||!n));
    q("#undo").hidden=tracking||!n;
    q("#review").hidden=practice||tracking||reviewing;
    q("#review").textContent=n?"Review and save →":"I found nothing →";
    q("#edit").hidden=q("#save").hidden=!reviewing;
    coach?.paint(ready,reviewing,frame,hint);
    stage.classList.toggle("inactive",!ready||reviewing);
  }
  function update(){if(!disposed)draw()}
  function clock(){
    if(practice)return;
    state.timer=setInterval(()=>{state.remaining--;q("#time").textContent=formatTime(state.remaining);if(!state.remaining)finish("timer")},1000);
  }
  state.beginTimer=()=>{
    ready=true;state.timerStarted=true;
    if(!practice)q("#pause").hidden=false;
    if(practice){hint=true;guide.textContent="Move slowly inside the dashed circle. Listen for a higher, louder tone and click the dot."}
    if(practice)coach.demonstrate();else draw();
    clock();
  };
  state.refreshFrameButtons=update;
  q("#confirm").onclick=()=>{
    controls.act();
    if(!state.confirming&&!practice)stage.focus({preventScroll:true});
  };
  if(!practice)stage.addEventListener("pointerdown",()=>{
    if(root.dataset.mode==="find"&&state.markers.length&&!q("#edit").hidden&&!state.paused)coach.resume();
  });
  q("#pick").onclick=controls.act;
  q("#cancel").onclick=()=>{controls.cancel();stage.focus({preventScroll:true})};
  q("#undo").onclick=()=>{state.markers.pop();draw();guide.textContent="Last dot removed. Keep listening."};
  if(practice)q("#hint").onclick=()=>{hint=!hint;guide.className="audio-hint";draw();if(!auto)guide.textContent=hint?"Listen inside the dashed circle and select the dot.":"Listen for a higher, louder tone close to your last position."};
  q("#review").onclick=()=>{
    reviewing=true;state.audio.update(0,0);draw();
    guide.textContent=state.markers.length?"Check the blue circles. Saving finalizes these dots and ends this test.":"Saving ends this test with no dots selected.";
    q("#edit").focus({preventScroll:true});
  };
  q("#edit").onclick=()=>{reviewing=false;draw();coach.resume()};
  q("#save").onclick=()=>finish(state.markers.length?"view_results":"none_detected");
  if(!practice){
    q("#pause").onclick=()=>{
      state.paused=!state.paused;state.onPause(state.paused);
      q(".pause-cover").hidden=!state.paused;
      q(".visual-guide").inert=state.paused;
      q("#photoActions").inert=state.paused;
      q("#pause").textContent=state.paused?"Resume":"Pause";
      if(state.paused)clearInterval(state.timer);else clock();
    };
    q("#resume").onclick=e=>{e.stopPropagation();q("#pause").click()};
  }
  root.addEventListener("click",e=>{if(e.target.closest(".start-real"))lsSet("adl.trained."+slug,"1")});
  state.soundBlocked=()=>!ready||reviewing||disposed||root.dataset.mode==="complete";
  state.inputBlocked=()=>coach?.blocked();
  state.soundUpdate=update;
  state.practiceTarget=practice?target:null;
  draw();
  async function finish(reason){
    if(practice||state.locked)return;
    state.locked=true;clearInterval(state.timer);cancelAnimationFrame(state.raf);state.audio.stop();
    q("#pause").hidden=true;q("#live").hidden=true;if(auto)q("#mainAction").hidden=true;q("#photoActions").hidden=true;guide.textContent="Saving…";
    try{
      const truth=await loadTruth();if(disposed)return;
      scoreTrial(truth,slug,test,reason);
    }catch(err){guide.textContent="Couldn’t save. Keep this page open and try again.";const retry=document.createElement("button");retry.textContent="Retry";retry.onclick=()=>{retry.remove();state.locked=false;finish(reason)};guide.after(retry);return}
    showSaved(slug,test,reason);
  }
}
function guideTracking(root,practice,target,controls,refresh){
  const q=s=>root.querySelector(s), stage=q("#skyStage"), text=q("#audioHint");
  const touch=matchMedia("(pointer: coarse)").matches;
  const line=touch?"Drag slowly across the sky. Lift your finger and tap Circle here when the tone rises.":"Sweep slowly across the sky, one row at a time. Click where the tone rises and pulses.";
  const find=touch?"Drag through the dashed circle. Lift your finger at the high tone, then tap Circle here.":"Move slowly through the dashed circle. Click the dot where the tone rises and pulses.";
  let lastMode="", saved=0;
  root.classList.add("tracking-lab");
  q(".context").innerHTML="Faint background tones stay steady. <b>Listen for a higher tone that pulses.</b>";
  q("#audioStart").textContent=practice?"▶  Hear an example":"Start timed test";
  q("#audioBox").insertAdjacentHTML("afterbegin",`<div id="mainAction">
      <button id="example" class="go" hidden>▶ Replay example</button>
      <button id="skipDemo" hidden>Try it myself →</button>
    </div>`);
  const main=q("#mainAction");
  for(const id of ["audioStart","pick","trained","edit"]){
    const el=q("#"+id);if(el)main.append(el);
  }
  stage.insertAdjacentHTML("afterend",`<div id="photoActions" role="group" aria-label="Check this photo" hidden>
    <button id="replaySound" hidden>▶ Replay sound</button>
  </div>`);
  q("#photoActions").prepend(q("#confirm"));
  q("#replaySound").onclick=controls.replaySound;
  q("#steps").after(Object.assign(document.createElement("ol"),{id:"trackingSteps"}));
  q("#trackingSteps").setAttribute("aria-label","Dot positions across four photos");
  q("#trackingSteps").innerHTML=[1,2,3,4].map(f=>`<li>Photo ${f}<small></small></li>`).join("");
  q("#live").insertAdjacentHTML("beforeend",`<button id="retryPractice" hidden>↻ Practice again</button>
    <p class="quiet" id="shortcut"></p>`);
  q("#pause")?.setAttribute("aria-label","Pause or resume the test");
  q("#pick").textContent="Circle here";
  q("#pick").classList.add("go");
  q("#live").insertAdjacentHTML("beforebegin",`<div id="searchTips" hidden>
    <div><span>1</span><p><b>Scan slowly</b><br>Move the white ring across one row of sky at a time.</p></div>
    <div><span>2</span><p><b>Pause when the tone pulses</b><br>Move back a little if the sound fades.</p></div>
    <div><span>3</span><p><b>Click the dot</b><br>Check the gold ring in the next three photos.</p></div>
  </div>`);
  q("#cancel").textContent="Cancel this dot";
  q("#edit").classList.add("go");
  q("#save").classList.remove("go");
  function resume(){
    root.dataset.scanning="true";
    refresh();
    text.textContent=touch?"Drag across the sky to find another dot. Tap Circle here when the tone pulses.":"Move the white ring across a new part of the sky. Click when the tone pulses.";
    stage.focus({preventScroll:true});
    stage.scrollIntoView({block:"nearest"});
  }
  q("#review").classList.add("review-sound");
  q("#audioHint").textContent=practice?"Watch the white ring cross the practice dot. Listen for the pulse as the ring crosses the dot.":line;
  q("#audioHint").className="audio-hint";
  const example=soundExample(root,target,controls,refresh,()=>{text.textContent=find});
  const demonstrate=example.start,stopDemo=example.stop;
  q("#example").onclick=demonstrate;
  q("#skipDemo").onclick=stopDemo;
  q("#retryPractice").onclick=()=>{state.markers=[];refresh();demonstrate()};

  function paint(ready,reviewing,frame,hint){
    const demo=example.active();
    const n=state.markers.length, tracking=state.confirming;
    const mode=!ready?"intro":demo?"demo":reviewing?"review":tracking?"confirm":practice&&n?"complete":"find";
    const changed=lastMode!==mode||n!==saved;
    root.dataset.mode=mode;
    q("#audioStart").hidden=ready;
    if(changed && mode==="find")root.dataset.scanning="false";
    const selected=mode==="find" && !practice && n>0;
    const afterDot=selected && root.dataset.scanning!=="true";
    q("#edit").hidden=!(afterDot||reviewing);
    q("#save").textContent=n?"Save dots and finish test":"Finish with no dots";
    if(ready&&!tracking)q("#saved").textContent=n+" "+(n===1?"dot":"dots")+" selected";
    const searching=mode==="find"&&!touch&&!practice&&!afterDot;
    q("#searchTips").hidden=!searching;
    q("#review").classList.toggle("empty",!n);
    q("#photo").textContent=tracking?`Checking photo ${frame} of 4`:demo?"Sound example":reviewing?"Photo 1 of 4":"Listening across 4 photos";
    if(!ready)q("#photo").textContent="4 photos · 1 sound";
    if(tracking)q("#saved").textContent=`${frame-1} of 4 positions selected`;
    q("#skipDemo").hidden=!demo;
    q("#example").hidden=!(practice&&mode==="find"&&!touch);
    q("#pick").hidden=mode!=="find"||!touch||afterDot;
    q("#save").hidden=!reviewing;
    q("#retryPractice").hidden=mode!=="complete";
    q("#trackingSteps").hidden=!tracking&&mode!=="complete";
    q("#cancel").hidden=!tracking;
    q("#photoActions").hidden=!tracking;
    q("#confirm").hidden=!tracking;
    q("#replaySound").hidden=!tracking;
    q("#confirm").textContent=frame===4?"Confirm dot ✓":`Confirm photo ${frame} →`;
    q("#hint")?.toggleAttribute("hidden",mode!=="find");
    if(practice)q("#trained").hidden=mode!=="complete";
    q("#review").hidden=practice||tracking||reviewing;
    q("#review").textContent=n?"Review selected dots →":"I found nothing →";
    if(selected && q("#review").parentElement!==main)main.append(q("#review"));
    if(!selected && q("#review").parentElement===main)q("#save").before(q("#review"));
    q(".tools").hidden=mode!=="find"||(!practice&&!n);
    q("#undo").hidden=!n;
    q("#helper").hidden=!practice||!(demo||mode==="find"&&hint);
    q("#shortcut").hidden=mode!=="find"||touch||afterDot;
    q("#shortcut").textContent="Keyboard: move with the arrows and select with Space.";
    if(practice&&touch){
      if(!q(".tools").contains(q("#example")))q(".tools").append(q("#example"));q("#example").hidden=mode!=="find";
    }
    q("#trackingSteps").querySelectorAll("li").forEach((el,i)=>{
      const done=mode==="complete"||i+1<frame;
      el.className=done?"checked":i+1===frame?"checking":"";
      el.querySelector("small").textContent=done?"✓ Done":i+1===frame?"Check now":"Next";
    });
    q("#taskTitle").textContent=({
      intro:practice?"Learn the sound":"Find moving dots by ear",
      demo:"Listen as the ring moves",
      find:practice?"Your turn":afterDot?(n===1?"1 dot selected":n+" dots selected"):n?"Look for another dot":"Follow the sound",
      confirm:`Check the ring in photo ${frame}`,
      complete:"You tracked your first dot!",
      review:n?`${n} ${n===1?"dot":"dots"} selected`:"No dots selected"
    })[mode];
    if(changed){
      text.className="audio-hint";
      if(demo)text.textContent="The pitch rises as the white ring reaches the dot, then falls as it moves away.";
      if(mode==="find")text.textContent=practice?(hint?find:line):n?"Blue circles show the dots you’ve already found. Keep listening for more.":searching?"Find as many moving dots as you can. Some skies have none.":line;
      if(mode==="complete")text.textContent="You confirmed the same dot in all four photos. In the test, keep searching for more dots or save when you’re done.";
    }
    if(afterDot&&changed)text.textContent="Blue circles show your selections. Keep listening to find more dots, or review your choices before saving.";
    if(mode==="find"&&practice&&!changed&&text.className==="audio-hint")text.textContent=hint?find:line;
    if(tracking&&changed){
      const bar=q("#photoActions");
      if(bar.getBoundingClientRect().bottom>window.innerHeight)bar.scrollIntoView({block:"nearest",behavior:"instant"});
    }
    lastMode=mode;saved=n;
  }
  return {paint,resume,demonstrate,blocked:()=>example.active()||practice&&state.markers.length>0,dispose:example.dispose};
}


function soundExample(root,target,controls,refresh,finished){
  const stage=root.querySelector("#skyStage");
  let demo=false, animation=0;
  const sample=()=>target(1);
  function stopDemo(){
    cancelAnimationFrame(animation);
    demo=false;
    const [x,y]=sample();controls.moveTo(x-38,y);
    refresh();
    finished();
    stage.focus({preventScroll:true});
  }
  function demonstrate(){
    const [x,y]=sample();
    demo=true;
    refresh();
    const start=performance.now();
    function tick(now){
      if(!root.isConnected||!demo)return;
      const elapsed=now-start;
      if(elapsed>=3200){stopDemo();return}
      const offset=elapsed<1250?-38*(1-elapsed/1250):elapsed<1950?0:38*(elapsed-1950)/1250;
      controls.moveTo(x+offset,y);
      animation=requestAnimationFrame(tick);
    }
    tick(start);
  }
  return {start:demonstrate,stop:stopDemo,active:()=>demo,dispose:()=>cancelAnimationFrame(animation)};
}
function guideManual(root,practice,target,controls,refresh){
  const q=s=>root.querySelector(s), stage=q("#skyStage"), text=q("#audioHint");
  const touch=matchMedia("(pointer: coarse)").matches;
  const instruction=touch?"Drag slowly over the sky. Lift your finger at a high tone, then tap Circle here.":"Move slowly over the sky. Click a dot when its tone gets higher and louder.";
  const find=touch?"Drag inside the dashed circle. Lift your finger at the high tone, then tap Circle here.":"Move through the dashed circle. Click the dot where the sound gets higher and louder.";
  let lastMode="", lastFrame=1, scanning=false;
  root.classList.add("manual-lab");
  stage.insertAdjacentHTML("afterend",`<div id="photoActions" hidden>
    <div id="manualNav"></div><div id="manualButtons"></div></div>`);
  q("#manualNav").append(q("#steps"));
  const actions=q("#manualButtons");
  actions.innerHTML=`<button id="example" hidden>▶ Replay example</button><button id="skipDemo" hidden>Try it myself →</button>`;
  for(const id of ["audioStart","pick","edit","review","save","trained"]){
    const button=q("#"+id);
    if(button)actions.append(button);
  }
  q("#audioStart").textContent=practice?"▶ Hear an example":"Start timed test";
  q("#pick").textContent="Circle here";
  q("#edit").classList.add("go");
  q("#save").classList.remove("go");
  q("#review").classList.remove("go");
  q("#live").insertAdjacentHTML("beforeend",`<button id="retryPractice" hidden>↻ Practice again</button>`);
  q("#audioHint").textContent=practice?"Watch the white ring cross a bright dot. Listen for the tone to rise and fall.":instruction;
  q(".context").innerHTML="Each photo has its own sound. <b>Find the same moving dot in all four.</b>";
  const demo=soundExample(root,target,controls,refresh,()=>{text.textContent=find;});
  q("#example").onclick=demo.start;
  q("#skipDemo").onclick=demo.stop;
  q("#retryPractice").onclick=()=>{state.markers=[];demo.start()};
  function resume(){
    scanning=true;
    refresh();
    text.textContent=instruction;
    stage.focus({preventScroll:true});
    stage.scrollIntoView({block:"nearest"});
  }
  function paint(ready,reviewing,frame,hint){
    const track=state.building,n=state.markers.length;
    const mode=!ready?"intro":demo.active()?"demo":reviewing?"review":track?"follow":practice&&n?"complete":"find";
    const changed=mode!==lastMode||frame!==lastFrame;
    if(changed&&mode==="find")scanning=false;
    const done=mode==="complete",search=mode==="find",selected=search&&n&&!scanning;
    root.dataset.mode=mode;
    q("#photoActions").hidden=false;
    q("#audioStart").hidden=ready;
    q("#skipDemo").hidden=!demo.active();
    q("#example").hidden=!practice||!search;
    q("#example").classList.toggle("go",!touch);
    q("#pick").hidden=!touch||(!search&&!track)||!!selected;
    q("#pick").classList.add("go");
    q("#review").hidden=practice||!search;
    q("#review").textContent=n?"Review selected dots →":"I found nothing →";
    q("#edit").hidden=!selected&&!reviewing;
    q("#save").hidden=!reviewing;
    q("#save").textContent=n?"Save dots and finish test":"Finish with no dots";
    q("#retryPractice").hidden=!done;
    if(practice){
      q("#trained").hidden=!done;
      q("#helper").hidden=!ready||done||(!hint&&!demo.active());
      q("#hint").hidden=done||demo.active();
    }
    q(".tools").hidden=reviewing||done||demo.active()||(!practice&&(track||!n));
    q("#photo").textContent=demo.active()?"Sound example":`Photo ${frame} of 4`;
    q("#saved").textContent=track?`${track.track.length} of 4 positions selected`:`${n} ${n===1?"dot":"dots"} selected`;
    q("#steps").hidden=!track&&!done;
    root.querySelectorAll("[data-frame]").forEach(b=>{
      const f=+b.dataset.frame, current=track&&f===frame, picked=done||!!track?.track[f-1];
      b.disabled=done||f>(track?.unlocked||1);
      b.classList.toggle("picked",picked&&!current);
      b.setAttribute("aria-pressed",String(!!current));
      b.innerHTML=`Photo ${f}<small>${current?"Here":picked?"✓ Done":b.disabled?"Locked":"Continue"}</small>`;
    });
    q("#taskTitle").textContent=({
      intro:practice?"Learn the sound":"Follow a moving dot",
      demo:"Listen to the bright dot",find:selected?`${n} ${n===1?"dot":"dots"} selected`:n?"Find another dot":practice?"Your turn":"Listen to photo 1",
      follow:`Find the dot in photo ${frame}`,complete:"You tracked a dot!",review:n?`${n} ${n===1?"dot":"dots"} selected`:"No dots selected"
    })[mode];
    if(changed){
      text.className="audio-hint";
      if(search)text.textContent=selected?"Your dots are circled in blue. Keep listening to find more.":practice&&hint?find:instruction;
      if(done)text.textContent="You circled the same dot in all four photos. In the test, return to photo 1 to search for more.";
      if(demo.active())text.textContent="The pitch rises as the ring crosses the dot. Next, you’ll follow the dot yourself.";
      if(track)text.textContent=frame<track.unlocked?"Click to correct this photo, then choose Continue below the image.":"Listen near the last position. Circle the same dot again to continue.";
    }
    if(changed&&track&&q("#photoActions").getBoundingClientRect().bottom>innerHeight)
      q("#photoActions").scrollIntoView({block:"nearest",behavior:"instant"});
    lastMode=mode;lastFrame=frame;
  }
  return {paint,resume,demonstrate:demo.start,blocked:()=>demo.active()||practice&&state.markers.length>0,dispose:demo.dispose};
}
