"use strict";
(function(){
  var C=window.ChambertinTabletCore;
  var API="https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api";
  var TOKEN="chambertin_tablet_token_v1", SEEN="chambertin_tablet_alarm_seen_v1";
  var $=function(id){return document.getElementById(id);};
  var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
  var degrees=function(v){return v===null?"—":Number(v).toLocaleString("fr-FR",{minimumFractionDigits:1,maximumFractionDigits:1});};
  var time=function(v){return v?new Date(v).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"";};
  var token=localStorage.getItem(TOKEN)||"",state=null,govee=null,selected="A",baseline=NaN,serverOffset=0,liveAt=0,goveeAt=0,meaterError=false,goveeError=false;
  var epoch=0,stateTimer=null,goveeTimer=null,stateBusy=false,goveeBusy=false,wakeLock=null,wakePending=false,installEvent=null,audioBlocked=!matchMedia("(display-mode: standalone)").matches;
  var seenIds=[],startingSlot=0,confirmSlot=0,confirmUntil=0,pathFeedback={};
  var seen={has:function(id){return seenIds.indexOf(id)!==-1;},add:function(id){if(!this.has(id))seenIds.push(id);},clear:function(){seenIds=[];}};
  try{var prior=JSON.parse(localStorage.getItem(SEEN)||"[]");if(Array.isArray(prior))prior.slice(-250).forEach(function(id){if(typeof id==="string")seen.add(id);});}catch(error){}
  var now=function(){return Date.now()+serverOffset;};
  var audio=$("alarm");
  function saveSeen(){seenIds=seenIds.slice(-250);try{localStorage.setItem(SEEN,JSON.stringify(seenIds));}catch(error){}}
  function stopAlarm(){audio.pause();try{audio.currentTime=0;}catch(error){}}
  function playAlarm(){
    try{audio.currentTime=0;return Promise.resolve(audio.play()).then(function(){audioBlocked=false;renderHeader();},function(){audioBlocked=true;renderHeader();});}
    catch(error){audioBlocked=true;renderHeader();}
  }
  function unlockSound(){
    // Prime the player silently in the user gesture, including legacy WebView.
    function fail(){audio.muted=false;audioBlocked=true;renderHeader();}
    try{audio.muted=true;return Promise.resolve(audio.play()).then(function(){audio.pause();audio.currentTime=0;audio.muted=false;audioBlocked=false;renderHeader();},fail);}
    catch(error){fail();}
  }
  function keepAwake(){
    if(!token||document.hidden||wakeLock||wakePending||!navigator.wakeLock)return;
    wakePending=true;
    navigator.wakeLock.request("screen").then(function(lock){
      if(!token||document.hidden)return lock.release();
      wakeLock=lock;lock.addEventListener("release",function(){if(wakeLock===lock)wakeLock=null;});
    }).then(function(){wakePending=false;},function(){wakePending=false;});
  }
  function api(action,body,auth){
    if(auth===undefined)auth=token;
    return new Promise(function(resolve,reject){
      var xhr=new XMLHttpRequest();
      xhr.open(body?"POST":"GET",API+"?action="+encodeURIComponent(action),true);
      xhr.timeout=action==="tablet-govee"?25000:12000;
      xhr.setRequestHeader("content-type","application/json");
      if(auth)xhr.setRequestHeader("x-admin-session",auth);
      xhr.onload=function(){
        var data;try{data=JSON.parse(xhr.responseText);}catch(error){data={error:"Réponse indisponible"};}
        if(xhr.status<200||xhr.status>=300){var error=Error(data.error||"Connexion indisponible");error.status=xhr.status;reject(error);return;}
        resolve(data);
      };
      xhr.onerror=xhr.ontimeout=function(){reject(Error("Connexion indisponible"));};
      xhr.send(body?JSON.stringify(body):null);
    });
  }
  function resetPair(message){
    if(message===undefined)message="";
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;startingSlot=confirmSlot=confirmUntil=0;pathFeedback={};token="";state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;
    localStorage.removeItem(TOKEN);stopAlarm();if(wakeLock)wakeLock.release().catch(function(){});
    $("monitor").hidden=true;$("pairing").hidden=false;$("pairStatus").textContent=message;
  }
  function openMonitor(){
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;startingSlot=confirmSlot=confirmUntil=0;pathFeedback={};state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;meaterError=goveeError=false;
    $("pairing").hidden=true;$("monitor").hidden=false;
    render();void keepAwake();void refreshState();void refreshGovee();
  }
  function renderHeader(){
    var connected=selected==="Govee"?!!govee&&!goveeError&&Date.now()-goveeAt<150000:!!state&&!meaterError&&!state.cloud_error&&C.recent(state.last_ok_at,now(),30000)&&Date.now()-liveAt<20000;
    var conn=$("connection");
    conn.className="connection "+(connected?"live":(liveAt||goveeAt||meaterError||goveeError?"error":""));
    conn.lastElementChild.textContent=connected?"En direct":(selected==="Govee"?goveeError?"Govee indisponible":"Attente Govee":meaterError||(state&&state.cloud_error)?"MEATER indisponible":"Attente MEATER");
    var enabled=(state&&state.alarm_enabled)===true&&!meaterError&&Date.now()-liveAt<20000;
    $("alarmState").className="alarm-state "+(enabled?"on":"off");
    $("alarmState").textContent=!state||meaterError||Date.now()-liveAt>=20000?"Sonnerie : état inconnu":state.alarm_enabled?(audioBlocked?"Sonnerie : son à autoriser":"Sonnerie activée"):"Sonnerie désactivée";
    $("soundUnlock").hidden=!enabled||!audioBlocked;
  }
  function tile(card,kind,extras){
    var subtitle=kind==="meater"?(card.ambient===null?"":("Ambiante : "+degrees(card.ambient)+" °C")):((card.min===null?"Max. ":degrees(card.min)+" à ")+(card.max===null?"—":degrees(card.max))+" °C");
    var meter=kind==="meater"&&card.value!==null?'<div class="meter" aria-hidden="true"><span style="width:'+Math.max(0,Math.min(100,card.value/card.target*100))+'%"></span></div>':"";
    return '<article class="tile '+card.kind+(kind==='meater'?' meater-path-tile':'')+'"><div><h2>'+esc(card.label)+'</h2><div class="sub">'+esc(subtitle)+'</div></div><div class="value">'+degrees(card.value)+'<small>°C</small></div><div><div class="status">'+esc(card.status)+'</div><div class="sub">'+(card.stamp?"Mesure : "+esc(time(card.stamp)):"")+'</div>'+meter+'</div>'+(extras||'')+'</article>';
  }
  function pathCountdown(deadline){
    var remaining=Math.ceil((Date.parse(deadline)-now())/1000);
    if(!Number.isFinite(remaining))return "Heure de fin inconnue";
    if(remaining<=0)return "Échéance atteinte";
    return "Temps restant : "+Math.floor(remaining/60)+" min "+("0"+(remaining%60)).slice(-2)+" s";
  }
  function updatePathClocks(){
    if($("monitor").hidden)return;
    var timers=document.querySelectorAll("[data-meater-deadline]");
    for(var i=0;i<timers.length;i++)timers[i].textContent=pathCountdown(timers[i].getAttribute("data-meater-deadline"));
  }
  function pathControls(slot,p,visibleState){
    var control=C.meaterStartControl(p,visibleState,now(),slot);
    if(control.running){
      var deadline=control.running.deadline_at||"";
      return '<div class="meater-path-control active"><strong>Suivi démarré</strong><span data-meater-deadline="'+esc(deadline)+'">'+esc(pathCountdown(deadline))+'</span></div>';
    }
    var waiting=startingSlot===slot,asking=confirmSlot===slot&&Date.now()<confirmUntil;
    var caption=waiting?"Démarrage en cours…":asking?"Confirmer le départ":control.canStart?"Démarrer le suivi (1 h)":"Démarrage indisponible";
    var note=pathFeedback[slot]||(asking?"Un second appui lance réellement le chronomètre de 60 min.":control.reason||"Suivi technique, distinct du registre HACCP.");
    return '<div class="meater-path-control"><button type="button" class="meater-start'+(asking?' confirm':'')+'" data-meater-start="'+slot+'" '+(!control.canStart||startingSlot?'disabled':'')+'>'+esc(caption)+'</button><small role="status">'+esc(note)+'</small></div>';
  }
  function startMeater(slot){
    if(startingSlot||selected==="Govee"||!state)return;
    var p=null;
    for(var i=0;i<state.probes.length;i++)if(Number(state.probes[i].slot)===slot){p=state.probes[i];break;}
    var visible=meaterError||!liveAt||Date.now()-liveAt>=20000?null:state;
    var control=C.meaterStartControl(p,visible,now(),slot);
    if(!control.canStart){pathFeedback[slot]=control.reason;render();return;}
    if(confirmSlot!==slot||Date.now()>confirmUntil){
      confirmSlot=slot;confirmUntil=Date.now()+15000;
      pathFeedback[slot]="Confirmez pour démarrer le suivi de 60 min. La mesure doit provenir de la sonde réelle.";
      render();return;
    }
    confirmSlot=confirmUntil=0;startingSlot=slot;
    pathFeedback[slot]="Démarrage demandé au serveur…";render();
    var generation=epoch;
    api("tablet-reheat-start",{slot:slot}).then(function(result){
      if(generation!==epoch)return;
      if(!result||result.status!=="running"||Number(result.slot)!==slot||!result.id)throw Error("Le serveur n’a pas confirmé le départ.");
      pathFeedback[slot]=result.existing?"Chronomètre déjà en cours.":"Parcours démarré sur le serveur.";
      state.paths=(state.paths||[]).filter(function(item){return Number(item.slot)!==slot||item.status==="target"||item.status==="expired";});
      state.paths.push(result);
    }).catch(function(error){
      if(generation!==epoch)return;
      if(error.status===401){resetPair(error.message);return;}
      pathFeedback[slot]=error.message||"Impossible de démarrer le parcours.";
    }).then(function(){
      if(generation!==epoch)return;
      startingSlot=0;render();void refreshState();
    });
  }
  function render(){
    var visibleState=meaterError||!liveAt||Date.now()-liveAt>=20000?null:state;
    var visibleGovee=goveeError||!goveeAt||Date.now()-goveeAt>=150000?null:govee;
    var all=C.pages((state&&state.probes)||[]);if(all.indexOf(selected)===-1)selected="A";
    $("pageTitle").textContent=selected==="Govee"?"GOVEE · Chambres froides":"MEATER · Station "+selected;
    $("tiles").className="tiles"+(selected==="Govee"?" govee":"");
    if(selected==="Govee"){
      var rooms=(govee&&govee.rooms)||[];
      $("tiles").innerHTML=rooms.length?rooms.map(function(r){
        var card=visibleGovee?C.goveeCard(r,now()):C.goveeCard({label:r.label,min_c:r.min_c,max_c:r.max_c,sensor:r.sensor?{fresh:false}:null},now());
        return tile(card,"govee");
      }).join(""):'<p class="empty">'+(goveeError?"Connexion Govee indisponible":"En attente des chambres froides")+'</p>';
    }else{
      var start=["A","B","C"].indexOf(selected)*4+1,probes=(state&&state.probes)||[],html=[];
      for(var i=0;i<4;i++){var slot=start+i,p=null;for(var j=0;j<probes.length;j++){if(Number(probes[j].slot)===slot){p=probes[j];break;}}html.push(tile(C.meaterCard(p,visibleState||{target_c:65,cloud_error:!!p},now(),slot),"meater",pathControls(slot,p,visibleState)));}
      $("tiles").innerHTML=html.join("");
    }
    var nav=$("dots");
    if(nav.dataset.pages!==all.join(",")){nav.dataset.pages=all.join(",");nav.innerHTML=all.map(function(p){return '<button type="button" data-page="'+p+'">'+(p==="Govee"?"Govee":"MEATER "+p)+'</button>';}).join("");}
    Array.prototype.forEach.call(nav.querySelectorAll("button"),function(b){var active=b.dataset.page===selected;b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false");});
    renderHeader();updatePathClocks();
  }
  function refreshState(){
    if(!token||stateBusy)return;
    var generation=epoch;stateBusy=true;clearTimeout(stateTimer);
    return api("tablet-state").then(function(next){
      if(generation!==epoch)return;
      var serverTime=Date.parse(next.now);if(!Number.isFinite(serverTime)||!Array.isArray(next.probes)||!Array.isArray(next.events)||typeof next.alarm_enabled!=="boolean")throw Error("Réponse MEATER invalide");
      serverOffset=serverTime-Date.now();state=next;liveAt=Date.now();meaterError=false;
      var triggered=C.consumeEvents(next.events,seen,baseline,serverTime,next.alarm_enabled,!document.hidden);
      if(!Number.isFinite(baseline))baseline=serverTime-30000;saveSeen();
      if(!next.alarm_enabled)stopAlarm();else if(triggered.length)playAlarm();
    }).catch(function(error){
      if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}meaterError=true;stopAlarm();
    }).then(function(){
      if(generation===epoch){stateBusy=false;render();stateTimer=setTimeout(refreshState,5000);}
    });
  }
  function refreshGovee(){
    if(!token||goveeBusy)return;
    var generation=epoch;goveeBusy=true;clearTimeout(goveeTimer);
    return api("tablet-govee").then(function(next){
      if(generation!==epoch)return;
      if(!Array.isArray(next.rooms))throw Error("Réponse Govee invalide");
      govee=next;goveeAt=Date.now();goveeError=false;
    }).catch(function(error){
      if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}goveeError=true;
    }).then(function(){
      if(generation===epoch){goveeBusy=false;render();goveeTimer=setTimeout(refreshGovee,60000);}
    });
  }
  function move(delta){var all=C.pages((state&&state.probes)||[]);selected=all[(all.indexOf(selected)+delta+all.length)%all.length];render();}
  $("tiles").addEventListener("click",function(event){
    var button=event.target;
    while(button&&button!==$("tiles")&&!button.getAttribute("data-meater-start"))button=button.parentElement;
    if(button&&button!==$("tiles")&&!button.disabled){
      var slot=Number(button.getAttribute("data-meater-start"));
      if(Number.isInteger(slot)&&slot>=1&&slot<=12)startMeater(slot);
    }
  });
  $("dots").addEventListener("click",function(event){var b=event.target;while(b&&b!==$("dots")){if(b.getAttribute("data-page")){selected=b.getAttribute("data-page");render();return;}b=b.parentElement;}});
  $("prev").addEventListener("click",function(){move(-1);});$("next").addEventListener("click",function(){move(1);});
  var origin=null,surface=$("surface");
  function startSwipe(x,y,id){origin={x:x,y:y,id:id};}
  function endSwipe(x,y,id){if(!origin||origin.id!==id)return;var dx=x-origin.x,dy=y-origin.y;origin=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)move(dx<0?1:-1);}
  if("PointerEvent" in window){
    surface.addEventListener("pointerdown",function(e){if(e.isPrimary)startSwipe(e.clientX,e.clientY,e.pointerId);});
    surface.addEventListener("pointerup",function(e){endSwipe(e.clientX,e.clientY,e.pointerId);});
    surface.addEventListener("pointercancel",function(){origin=null;});
  }else{
    surface.addEventListener("touchstart",function(e){if(e.touches.length===1){var t=e.touches[0];startSwipe(t.clientX,t.clientY,t.identifier);}else origin=null;});
    surface.addEventListener("touchend",function(e){for(var i=0;i<e.changedTouches.length;i++){var t=e.changedTouches[i];endSwipe(t.clientX,t.clientY,t.identifier);}});
    surface.addEventListener("touchcancel",function(){origin=null;});
  }
  document.addEventListener("keydown",function(event){if($("monitor").hidden)return;if(event.key==="ArrowLeft")move(-1);else if(event.key==="ArrowRight")move(1);});
  $("pairForm").addEventListener("submit",function(e){
    e.preventDefault();var button=$("pairButton");if(button.disabled)return;button.disabled=true;$("pairStatus").textContent="Jumelage en cours…";
    unlockSound();
    api("tablet-pair",{code:$("pairCode").value},"").then(function(result){
      if(!/^[a-f0-9]{64}$/.test(result.token))throw Error("Réponse de jumelage invalide");
      localStorage.setItem(TOKEN,result.token);token=result.token;seen.clear();saveSeen();$("pairCode").value="";openMonitor();
    }).catch(function(error){$("pairStatus").textContent=error.message;}).then(function(){button.disabled=false;});
  });
  $("soundUnlock").addEventListener("click",unlockSound);
  document.addEventListener("visibilitychange",function(){if(!document.hidden){keepAwake();refreshState();if(Date.now()-goveeAt>60000)refreshGovee();}else stopAlarm();});
  window.addEventListener("online",function(){refreshState();refreshGovee();});
  window.addEventListener("offline",function(){meaterError=goveeError=true;stopAlarm();render();});
  window.addEventListener("beforeinstallprompt",function(event){event.preventDefault();installEvent=event;$("install").hidden=false;});
  $("install").addEventListener("click",function(){if(installEvent){Promise.resolve(installEvent.prompt()).then(function(){installEvent=null;$("install").hidden=true;});}});
  window.addEventListener("appinstalled",function(){$("install").hidden=true;});
  setInterval(function(){if(token&&!document.hidden){render();keepAwake();}},5000);
  setInterval(updatePathClocks,1000);
  if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(function(){});
  if(token)openMonitor();else resetPair();
  $("pairButton").disabled=false;
})();
