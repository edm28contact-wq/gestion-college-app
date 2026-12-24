"use strict";
(function(){
  const C=window.ChambertinTabletCore;
  const API="https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api";
  const TOKEN="chambertin_tablet_token_v1", SEEN="chambertin_tablet_alarm_seen_v1";
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const degrees=v=>v===null?"—":Number(v).toLocaleString("fr-FR",{minimumFractionDigits:1,maximumFractionDigits:1});
  const time=v=>v?new Date(v).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"";
  let token=localStorage.getItem(TOKEN)||"",state=null,govee=null,selected="A",baseline=NaN,serverOffset=0,liveAt=0,goveeAt=0,meaterError=false,goveeError=false;
  let epoch=0,stateTimer=null,goveeTimer=null,stateBusy=false,goveeBusy=false,wakeLock=null,wakePending=false,installEvent=null,audioBlocked=!matchMedia("(display-mode: standalone)").matches;
  const seen=new Set();try{const prior=JSON.parse(localStorage.getItem(SEEN)||"[]");if(Array.isArray(prior))for(const id of prior.slice(-250))if(typeof id==="string")seen.add(id);}catch{}
  const now=()=>Date.now()+serverOffset;
  const audio=$("alarm");
  function saveSeen(){while(seen.size>250)seen.delete(seen.values().next().value);try{localStorage.setItem(SEEN,JSON.stringify([...seen]));}catch{}}
  function stopAlarm(){audio.pause();audio.currentTime=0;}
  async function playAlarm(){
    try{audio.currentTime=0;await audio.play();audioBlocked=false;}
    catch{audioBlocked=true;}
    renderHeader();
  }
  async function unlockSound(){
    // The alarm must remain silent unless a confirmed target occurs. Prime via a muted user gesture.
    try{audio.muted=true;await audio.play();audio.pause();audio.currentTime=0;audio.muted=false;audioBlocked=false;}catch{audio.muted=false;audioBlocked=true;}
    renderHeader();
  }
  async function keepAwake(){
    if(!token||document.hidden||wakeLock||wakePending||!navigator.wakeLock)return;
    wakePending=true;
    try{const lock=await navigator.wakeLock.request("screen");if(!token||document.hidden){await lock.release();return;}wakeLock=lock;lock.addEventListener("release",()=>{if(wakeLock===lock)wakeLock=null;});}catch{}finally{wakePending=false;}
  }
  async function api(action,body,auth=token){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),action==="tablet-govee"?25000:12000);
    try{
      const response=await fetch(API+"?action="+encodeURIComponent(action),{method:body?"POST":"GET",headers:{"content-type":"application/json",...(auth?{"x-admin-session":auth}:{})},body:body?JSON.stringify(body):undefined,cache:"no-store",signal:controller.signal});
      const data=await response.json().catch(()=>({error:"Réponse indisponible"}));
      if(!response.ok){const error=Error(data.error||"Connexion indisponible");error.status=response.status;throw error;}
      return data;
    }finally{clearTimeout(timeout);}
  }
  function resetPair(message=""){
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;token="";state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;
    localStorage.removeItem(TOKEN);stopAlarm();wakeLock?.release().catch(()=>{});
    $("monitor").hidden=true;$("pairing").hidden=false;$("pairStatus").textContent=message;
  }
  function openMonitor(){
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;meaterError=goveeError=false;
    $("pairing").hidden=true;$("monitor").hidden=false;
    render();void keepAwake();void refreshState();void refreshGovee();
  }
  function renderHeader(){
    const connected=selected==="Govee"?!!govee&&!goveeError&&Date.now()-goveeAt<150000:!!state&&!meaterError&&!state.cloud_error&&C.recent(state.last_ok_at,now(),30000)&&Date.now()-liveAt<20000;
    const conn=$("connection");
    conn.className="connection "+(connected?"live":(liveAt||goveeAt||meaterError||goveeError?"error":""));
    conn.lastElementChild.textContent=connected?"En direct":(selected==="Govee"?goveeError?"Govee indisponible":"Attente Govee":meaterError||state?.cloud_error?"MEATER indisponible":"Attente MEATER");
    const enabled=state?.alarm_enabled===true&&!meaterError&&Date.now()-liveAt<20000;
    $("alarmState").className="alarm-state "+(enabled?"on":"off");
    $("alarmState").textContent=!state||meaterError||Date.now()-liveAt>=20000?"Sonnerie : état inconnu":state.alarm_enabled?(audioBlocked?"Sonnerie : son à autoriser":"Sonnerie activée"):"Sonnerie désactivée";
    $("soundUnlock").hidden=!enabled||!audioBlocked;
  }
  function tile(card,kind){
    const subtitle=kind==="meater"?(card.ambient===null?"":("Ambiante : "+degrees(card.ambient)+" °C")):((card.min===null?"Max. ":degrees(card.min)+" à ")+(card.max===null?"—":degrees(card.max))+" °C");
    const meter=kind==="meater"&&card.value!==null?'<div class="meter" aria-hidden="true"><span style="width:'+Math.max(0,Math.min(100,card.value/card.target*100))+'%"></span></div>':"";
    return '<article class="tile '+card.kind+'"><div><h2>'+esc(card.label)+'</h2><div class="sub">'+esc(subtitle)+'</div></div><div class="value">'+degrees(card.value)+'<small>°C</small></div><div><div class="status">'+esc(card.status)+'</div><div class="sub">'+(card.stamp?"Mesure : "+esc(time(card.stamp)):"")+'</div>'+meter+'</div></article>';
  }
  function render(){
    const visibleState=meaterError||!liveAt||Date.now()-liveAt>=20000?null:state;
    const visibleGovee=goveeError||!goveeAt||Date.now()-goveeAt>=150000?null:govee;
    const all=C.pages(state?.probes||[]);if(!all.includes(selected))selected="A";
    $("pageTitle").textContent=selected==="Govee"?"GOVEE · Chambres froides":"MEATER · Station "+selected;
    $("tiles").className="tiles"+(selected==="Govee"?" govee":"");
    if(selected==="Govee"){
      const rooms=govee?.rooms||[];
      $("tiles").innerHTML=rooms.length?rooms.map(r=>tile(C.goveeCard(visibleGovee?r:{...r,sensor:r.sensor?{...r.sensor,fresh:false}:null},now()),"govee")).join(""):'<p class="empty">'+(goveeError?"Connexion Govee indisponible":"En attente des chambres froides")+'</p>';
    }else{
      const start=["A","B","C"].indexOf(selected)*4+1,probes=state?.probes||[];
      $("tiles").innerHTML=Array.from({length:4},(_,i)=>{const slot=start+i,p=probes.find(p=>Number(p.slot)===slot);return tile(C.meaterCard(p,visibleState||{target_c:65,cloud_error:!!p},now(),slot),"meater");}).join("");
    }
    const nav=$("dots");
    if(nav.dataset.pages!==all.join(",")){nav.dataset.pages=all.join(",");nav.innerHTML=all.map(p=>'<button type="button" data-page="'+p+'">'+(p==="Govee"?"Govee":"MEATER "+p)+'</button>').join("");}
    nav.querySelectorAll("button").forEach(b=>{const active=b.dataset.page===selected;b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false");});
    renderHeader();
  }
  async function refreshState(){
    if(!token||stateBusy)return;
    const generation=epoch;stateBusy=true;clearTimeout(stateTimer);
    try{
      const next=await api("tablet-state");if(generation!==epoch)return;
      const serverTime=Date.parse(next.now);if(!Number.isFinite(serverTime)||!Array.isArray(next.probes)||!Array.isArray(next.events)||typeof next.alarm_enabled!=="boolean")throw Error("Réponse MEATER invalide");
      serverOffset=serverTime-Date.now();state=next;liveAt=Date.now();meaterError=false;
      const triggered=C.consumeEvents(next.events,seen,baseline,serverTime,next.alarm_enabled,!document.hidden);
      if(!Number.isFinite(baseline))baseline=serverTime-30000;saveSeen();
      if(!next.alarm_enabled)stopAlarm();else if(triggered.length)void playAlarm();
    }catch(error){if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}meaterError=true;stopAlarm();}
    finally{if(generation===epoch){stateBusy=false;render();stateTimer=setTimeout(refreshState,5000);}}
  }
  async function refreshGovee(){
    if(!token||goveeBusy)return;
    const generation=epoch;goveeBusy=true;clearTimeout(goveeTimer);
    try{
      const next=await api("tablet-govee");if(generation!==epoch)return;
      if(!Array.isArray(next.rooms))throw Error("Réponse Govee invalide");
      govee=next;goveeAt=Date.now();goveeError=false;
    }catch(error){if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}goveeError=true;}
    finally{if(generation===epoch){goveeBusy=false;render();goveeTimer=setTimeout(refreshGovee,60000);}}
  }
  function move(delta){const all=C.pages(state?.probes||[]);selected=all[(all.indexOf(selected)+delta+all.length)%all.length];render();}
  $("dots").addEventListener("click",event=>{const b=event.target.closest("[data-page]");if(b){selected=b.dataset.page;render();}});
  $("prev").addEventListener("click",()=>move(-1));$("next").addEventListener("click",()=>move(1));
  let origin=null;
  $("surface").addEventListener("pointerdown",e=>{if(e.isPrimary)origin={x:e.clientX,y:e.clientY,id:e.pointerId};});
  $("surface").addEventListener("pointerup",e=>{if(!origin||origin.id!==e.pointerId)return;const x=e.clientX-origin.x,y=e.clientY-origin.y;origin=null;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.5)move(x<0?1:-1);});
  $("surface").addEventListener("pointercancel",()=>{origin=null;});
  document.addEventListener("keydown",event=>{if($("monitor").hidden)return;if(event.key==="ArrowLeft")move(-1);else if(event.key==="ArrowRight")move(1);});
  $("pairForm").addEventListener("submit",async e=>{
    e.preventDefault();const button=$("pairButton");if(button.disabled)return;button.disabled=true;$("pairStatus").textContent="Jumelage en cours…";
    void unlockSound();
    try{const result=await api("tablet-pair",{code:$("pairCode").value},"");if(!/^[a-f0-9]{64}$/.test(result.token))throw Error("Réponse de jumelage invalide");token=result.token;localStorage.setItem(TOKEN,token);seen.clear();saveSeen();$("pairCode").value="";openMonitor();}
    catch(error){$("pairStatus").textContent=error.message;}finally{button.disabled=false;}
  });
  $("soundUnlock").addEventListener("click",()=>void unlockSound());
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){void keepAwake();void refreshState();if(Date.now()-goveeAt>60000)void refreshGovee();}else stopAlarm();});
  window.addEventListener("online",()=>{void refreshState();void refreshGovee();});
  window.addEventListener("offline",()=>{meaterError=goveeError=true;stopAlarm();render();});
  window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();installEvent=event;$("install").hidden=false;});
  $("install").addEventListener("click",async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$("install").hidden=true;}});
  window.addEventListener("appinstalled",()=>{$("install").hidden=true;});
  setInterval(()=>{if(token&&!document.hidden){render();void keepAwake();}},5000);
  if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
  if(token)openMonitor();else resetPair();
})();
