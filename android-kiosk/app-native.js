"use strict";
(function(){
  var C=window.ChambertinTabletCore;
  var API="https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api";
  var TOKEN="chambertin_tablet_token_v1", SEEN="chambertin_tablet_alarm_seen_v1", LAYOUT="chambertin_tablet_layout_v1", TEST="chambertin_tablet_alarm_test_v1";
  var $=function(id){return document.getElementById(id);};
  var esc=function(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
  var degrees=function(v){return v===null?"—":Number(v).toLocaleString("fr-FR",{minimumFractionDigits:1,maximumFractionDigits:1});};
  var time=function(v){return v?new Date(v).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"";};
  var token=localStorage.getItem(TOKEN)||"",state=null,govee=null,selected="A",baseline=NaN,serverOffset=0,liveAt=0,goveeAt=0,meaterError=false,goveeError=false;
  var epoch=0,stateTimer=null,goveeTimer=null,stateBusy=false,goveeBusy=false,wakeLock=null,wakePending=false,installEvent=null,audioBlocked=!matchMedia("(display-mode: standalone)").matches;
  var display={mode:"swipe",page:"A",cycle_seconds:30,show_empty:true,history:true,brightness:0,volume:0,orientation:"auto"};
  var displayRevision=-1,remoteAck=0,remoteResult="idle",remotePending=0,remoteRunning=0,lastMove=Date.now();
  var alarmTestAck=0,alarmTestResult="idle",alarmTestTimer=null,alarmTestRunning=false;
  var modern=false;try{modern=window.ChambertinNative&&window.ChambertinNative.appVersion()==="1.8";}catch(e){}
  var commandAck=0,commandResult="idle",commandPending=null;
  try{var savedCommand=JSON.parse(localStorage.getItem("chambertin_command_v18")||"null");if(savedCommand&&savedCommand.revision>0){commandAck=savedCommand.revision;commandResult=savedCommand.result;}}catch(e){}
  function tasksEnabled(){return modern&&display.tasks_enabled!==false;}
  function addTasks(all){return tasksEnabled()?all.concat(["Tasks"]):all;}
  function screenPages(){
    var probes=(state&&state.probes)||[],layout=display.layout,all=C.pages(probes);
    if(layout){
      all=["A","B","C"].filter(function(page){return layout.meater[page].length>0;});
      if(layout.govee===null||layout.govee.length>0)all.push("Govee");
      return addTasks(all.length?all:["A"]);
    }
    if(!display.show_empty)all=all.filter(function(page){return page==="Govee"||probes.some(function(p){return ["A","B","C"][Math.floor((Number(p.slot)-1)/4)]===page;});});
    return addTasks(all.length?all:["A","Govee"]);
  }
  function pageSlots(page){
    if(display.layout)return display.layout.meater[page]||[];
    var start=["A","B","C"].indexOf(page)*4+1;
    return [start,start+1,start+2,start+3];
  }
  function selectedRooms(rows,idKey){
    var layout=display.layout,ids=layout&&layout.govee;
    if(!ids)return rows;
    return ids.map(function(id){return rows.filter(function(row){return String(row[idKey]).toLowerCase()===id;})[0];}).filter(Boolean);
  }
  function validLayout(layout){
    if(layout==null)return true;
    if(!layout.meater)return false;
    var seen={},count=0;
    for(var i=0;i<3;i++){
      var slots=layout.meater[["A","B","C"][i]];
      if(!Array.isArray(slots)||slots.length>6)return false;
      for(var j=0;j<slots.length;j++){
        var slot=slots[j];
        if(!validInt(slot,1,12)||seen[slot])return false;
        seen[slot]=true;count++;
      }
    }
    if(layout.govee===null)return true;
    if(!Array.isArray(layout.govee)||layout.govee.length>6)return false;
    var ids={};
    for(var k=0;k<layout.govee.length;k++){
      var id=layout.govee[k];
      if(typeof id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)||ids[id])return false;
      ids[id]=true;
    }
    return count>0||layout.govee.length>0;
  }
  function countClass(n){return " layout-grid count-"+(n>6?"many":n);}
  function changePage(page){if(screenPages().indexOf(page)!==-1){if(selected==="Tasks"&&page!=="Tasks")closeTask();selected=page;lastMove=Date.now();}}
  function reportQuery(){
    var k="unknown";
    try{if(window.ChambertinNative&&typeof window.ChambertinNative.deviceMode==="function")k=window.ChambertinNative.deviceMode();}catch(e){}
    if(["locked","maintenance","unmanaged","unknown"].indexOf(k)===-1)k="unknown";
    var m=meaterError||(state&&state.cloud_error)?"unavailable":state&&C.recent(state.last_ok_at,now(),30000)?"live":"waiting";
    var g=goveeError?"unavailable":govee&&Date.now()-goveeAt<150000?"live":"waiting";
    var powerReport="";
    try{if(window.ChambertinNative&&typeof window.ChambertinNative.powerStatus==="function")powerReport=window.ChambertinNative.powerStatus();}catch(e){}
    var match=/^(-1|0|[1-9][0-9]{0,9}):(on|off|blocked)$/.exec(powerReport);
    return "v="+(modern&&match?"1.8":match?"1.7":"1.5")+"&p="+selected+"&k="+k+"&m="+m+"&g="+g+"&sr="+displayRevision+"&rr="+remoteAck+"&res="+remoteResult+(match?"&pr="+match[1]+"&ps="+match[2]+"&ar="+alarmTestAck+"&ats="+alarmTestResult:"")+(modern&&match?"&cr="+commandAck+"&cs="+commandResult:"");
  }
  function validInt(v,min,max){return typeof v==="number"&&Number.isFinite(v)&&Math.floor(v)===v&&v>=min&&v<=max;}
  function applyRemote(next){
    var d=next.display,r=next.settings_revision;
    if(next.power && window.ChambertinNative && typeof window.ChambertinNative.applyPower==="function"){
      try{window.ChambertinNative.applyPower(JSON.stringify(next.power));}catch(e){}
    }
    if(d&&validInt(r,0,2147483647)&&r!==displayRevision&&["swipe","cycle","fixed"].indexOf(d.mode)!==-1&&
      ["A","B","C","Govee"].indexOf(d.page)!==-1&&validInt(d.cycle_seconds,10,120)&&typeof d.show_empty==="boolean"&&typeof d.history==="boolean"&&
      (d.brightness===0||validInt(d.brightness,20,100))&&(d.volume===0||validInt(d.volume,10,100))&&["auto","portrait","landscape"].indexOf(d.orientation)!==-1&&validLayout(d.layout)){
      var layoutChanged=JSON.stringify(display.layout||null)!==JSON.stringify(d.layout||null);
      display=d;try{localStorage.setItem(LAYOUT,JSON.stringify(d.layout||null));}catch(e){}
      changePage(screenPages().indexOf(d.page)!==-1?d.page:screenPages()[0]);
      if(!d.history||layoutChanged)closeHistory();
      try{
        if(window.ChambertinNative&&typeof window.ChambertinNative.applyDisplay==="function"&&
          window.ChambertinNative.applyDisplay(d.brightness,d.volume,d.orientation)===true)displayRevision=r;
      }catch(e){}
    }
    if(validInt(next.refresh_ack,0,2147483647)&&next.refresh_ack>remoteAck){
      remoteAck=next.refresh_ack;remoteResult=next.refresh_result==="error"?"error":"ok";
    }
    if(validInt(next.refresh_revision,0,2147483647)&&next.refresh_revision>remoteAck&&next.refresh_revision>remoteRunning&&next.refresh_revision>remotePending){
      remotePending=next.refresh_revision;
      if(!goveeBusy)refreshGovee();
    }
  }
  function acknowledgeCommand(revision,result){commandAck=revision;commandResult=result;commandPending=null;try{localStorage.setItem("chambertin_command_v18",JSON.stringify({revision:revision,result:result}));}catch(e){}}
  function applyCommand(cmd,serverTime){
    if(!modern||!cmd||!validInt(cmd.revision,1,2147483647)||cmd.revision<=commandAck)return;
    if(commandPending&&commandPending.revision===cmd.revision){
      var mode=window.ChambertinNative.deviceMode();
      if(mode===commandPending.expected)acknowledgeCommand(cmd.revision,"ok");
      else if(Date.now()>commandPending.timeout)acknowledgeCommand(cmd.revision,"error");
      return;
    }
    if(Date.parse(cmd.until)<=serverTime){acknowledgeCommand(cmd.revision,"expired");return;}
    if(cmd.kind==="history"){
      if(taskSending||($("taskProof")&&!$("taskProof").hidden)){acknowledgeCommand(cmd.revision,"error");return;}
      if(!display.history||screenPages().indexOf(cmd.page)===-1||cmd.page==="Tasks"||["day","week","month"].indexOf(cmd.period)===-1){acknowledgeCommand(cmd.revision,"error");return;}
      closeTask();historySelected=cmd.page;openHistory(cmd.page,cmd.period);acknowledgeCommand(cmd.revision,"ok");return;
    }
    if(["maintenance30","maintenance","lock"].indexOf(cmd.kind)!==-1){
      try{
        if(window.ChambertinNative.maintenance(cmd.kind,Date.now()+Math.min(30000,Date.parse(cmd.until)-serverTime),cmd.revision,token)){
          commandPending={revision:cmd.revision,expected:cmd.kind==="lock"?"locked":"maintenance",timeout:Date.now()+12000};return;
        }
      }catch(e){}
    }
    acknowledgeCommand(cmd.revision,"error");
  }
  function resetRemote(){displayRevision=-1;remoteAck=remotePending=remoteRunning=0;remoteResult="idle";}
  var seenIds=[];
  var seen={has:function(id){return seenIds.indexOf(id)!==-1;},add:function(id){if(!this.has(id))seenIds.push(id);},clear:function(){seenIds=[];}};
  try{var prior=JSON.parse(localStorage.getItem(SEEN)||"[]");if(Array.isArray(prior))prior.slice(-250).forEach(function(id){if(typeof id==="string")seen.add(id);});}catch(error){}
  var now=function(){return Date.now()+serverOffset;};
  var audio=$("alarm");
  function saveSeen(){seenIds=seenIds.slice(-250);try{localStorage.setItem(SEEN,JSON.stringify(seenIds));}catch(error){}}
  function saveAlarmTest(revision,result){
    alarmTestAck=revision;alarmTestResult=result;
    try{localStorage.setItem(TEST,JSON.stringify({revision:revision,result:result}));}catch(e){}
  }
  function loadAlarmTest(){
    alarmTestAck=0;alarmTestResult="idle";
    try{var x=JSON.parse(localStorage.getItem(TEST)||"null");
      if(x&&validInt(x.revision,1,2147483647)&&["ok","error","expired","busy"].indexOf(x.result)!==-1){alarmTestAck=x.revision;alarmTestResult=x.result;}
    }catch(e){}
  }
  function stopAlarmTest(){
    clearTimeout(alarmTestTimer);alarmTestTimer=null;
    if(alarmTestRunning){alarmTestRunning=false;audio.pause();try{audio.currentTime=0;}catch(e){}}
  }
  function alarmTest(command,serverTime,normalTriggered){
    if(!command||!validInt(command.revision,0,2147483647))return;
    if(validInt(command.ack,0,2147483647)&&command.ack>alarmTestAck&&["ok","error","expired","busy"].indexOf(command.result)!==-1){
      saveAlarmTest(command.ack,command.result);
    }
    if(command.revision<=alarmTestAck||!command.until)return;
    var until=Date.parse(command.until);
    if(!Number.isFinite(until)||serverTime>=until||document.hidden){saveAlarmTest(command.revision,"expired");return;}
    if(normalTriggered||alarmTestRunning||audio.paused===false){saveAlarmTest(command.revision,"busy");return;}
    var rev=command.revision,generation=epoch;
    // Record consumption before requesting playback, even if the WebView restarts.
    saveAlarmTest(rev,"error");
    alarmTestRunning=true;
    try{
      audio.currentTime=0;
      Promise.resolve(audio.play()).then(function(){
        if(epoch!==generation||alarmTestAck!==rev||!alarmTestRunning)return;
        audioBlocked=false;saveAlarmTest(rev,"ok");renderHeader();
      },function(){if(epoch===generation&&alarmTestAck===rev){stopAlarmTest();audioBlocked=true;saveAlarmTest(rev,"error");renderHeader();}});
      alarmTestTimer=setTimeout(stopAlarmTest,3000);
    }catch(e){stopAlarmTest();saveAlarmTest(rev,"error");}
  }
  function stopAlarm(){stopAlarmTest();audio.pause();try{audio.currentTime=0;}catch(error){}}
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
  var nativeRequests={},nativeCounter=0;
  window.ChambertinNativeResult=function(id,status,raw){
    var pending=nativeRequests[id];if(!pending)return;
    delete nativeRequests[id];clearTimeout(pending.timer);
    var data;try{data=JSON.parse(raw);}catch(error){data={error:"Réponse indisponible"};}
    if(status<200||status>=300){var e=Error(data.error||"Connexion indisponible");e.status=status;pending.reject(e);}
    else pending.resolve(data);
  };
  function nativeApi(action,body,auth){
    return new Promise(function(resolve,reject){
      var id=Date.now()+"-"+(++nativeCounter), payload="";
      if(action==="tablet-pair"){
        var code=String(body&&body.code||"").replace(/[-\s]/g,"").toUpperCase();
        if(!/^[A-F0-9]{12}$/.test(code)){reject(Error("Code de jumelage invalide"));return;}
        payload=JSON.stringify({code:code});
      }
      if(action==="login"||action==="task-check")payload=JSON.stringify(body);
      if(action==="tablet-history")payload=historyQuery(body);
      if(action==="tablet-state"&&typeof body==="string")payload=body;
      var timer=setTimeout(function(){delete nativeRequests[id];reject(Error("Connexion au serveur indisponible"));},action==="tablet-govee"?35000:25000);
      nativeRequests[id]={resolve:resolve,reject:reject,timer:timer};
      try{window.ChambertinNative.request(id,action,payload,auth||"");}
      catch(error){clearTimeout(timer);delete nativeRequests[id];reject(Error("Interface Android indisponible"));}
    });
  }
  function api(action,body,auth){
    if(auth===undefined)auth=token;
    if(window.ChambertinNative&&typeof window.ChambertinNative.request==="function")return nativeApi(action,body,auth);
    return new Promise(function(resolve,reject){
      var xhr=new XMLHttpRequest();
      var history=action==="tablet-history",telemetry=action==="tablet-state"&&typeof body==="string";
      xhr.open(body&&!history&&!telemetry?"POST":"GET",API+"?action="+encodeURIComponent(action)+(history?"&"+historyQuery(body):telemetry?"&"+body:""),true);
      xhr.timeout=action==="tablet-govee"?25000:12000;
      xhr.setRequestHeader("content-type","application/json");
      if(auth)xhr.setRequestHeader("x-admin-session",auth);
      xhr.onload=function(){
        var data;try{data=JSON.parse(xhr.responseText);}catch(error){data={error:"Réponse indisponible"};}
        if(xhr.status<200||xhr.status>=300){var error=Error(data.error||"Connexion indisponible");error.status=xhr.status;reject(error);return;}
        resolve(data);
      };
      xhr.onerror=xhr.ontimeout=function(){reject(Error("Connexion indisponible"));};
      xhr.send(body&&!history&&!telemetry?JSON.stringify(body):null);
    });
  }
  function resetPair(message){
    if(message===undefined)message="";
    closeTask();taskData=null;taskLoaded=0;taskBusy=false;closeHistory();resetRemote();stopAlarmTest();alarmTestAck=0;alarmTestResult="idle";localStorage.removeItem(TEST);
    try{if(window.ChambertinNative&&typeof window.ChambertinNative.clearPower==="function")window.ChambertinNative.clearPower();}catch(e){}
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;token="";state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;
    localStorage.removeItem(TOKEN);localStorage.removeItem(LAYOUT);delete display.layout;stopAlarm();if(wakeLock)wakeLock.release().catch(function(){});
    $("monitor").hidden=true;$("pairing").hidden=false;$("pairStatus").textContent=message;
  }
  function openMonitor(){
    closeHistory();resetRemote();loadAlarmTest();
    epoch++;clearTimeout(stateTimer);clearTimeout(goveeTimer);stateBusy=goveeBusy=false;state=null;govee=null;baseline=NaN;liveAt=goveeAt=0;meaterError=goveeError=false;
    try{var cached=JSON.parse(localStorage.getItem(LAYOUT)||"null");if(validLayout(cached))display.layout=cached;}catch(e){}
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
  function tile(card,kind){
    var subtitle=kind==="meater"?(card.ambient===null?"":("Ambiante : "+degrees(card.ambient)+" °C")):((card.min===null?"Max. ":degrees(card.min)+" à ")+(card.max===null?"—":degrees(card.max))+" °C");
    var meter=kind==="meater"&&card.value!==null?'<div class="meter" aria-hidden="true"><span style="width:'+Math.max(0,Math.min(100,card.value/card.target*100))+'%"></span></div>':"";
    return '<article class="tile '+card.kind+'"><div><h2>'+esc(card.label)+'</h2><div class="sub">'+esc(subtitle)+'</div></div><div class="value">'+degrees(card.value)+'<small>°C</small></div><div><div class="status">'+esc(card.status)+'</div><div class="sub">'+(card.stamp?"Mesure : "+esc(time(card.stamp)):"")+'</div>'+meter+'</div></article>';
  }
  function render(){
    var visibleState=meaterError||!liveAt||Date.now()-liveAt>=20000?null:state;
    var visibleGovee=goveeError||!goveeAt||Date.now()-goveeAt>=150000?null:govee;
    var all=screenPages();if(display.mode==="fixed")selected=all.indexOf(display.page)!==-1?display.page:all[0];else if(all.indexOf(selected)===-1)selected=all[0];
    $("historyOpen").hidden=!display.history||selected==="Tasks";$("prev").hidden=$("next").hidden=$("dots").hidden=display.mode==="fixed";
    $("pageTitle").textContent=selected==="Tasks"?"Tâches de la cantine":selected==="Govee"?"GOVEE · Chambres froides":"MEATER · Station "+selected;
    $("tiles").hidden=selected==="Tasks";if($("taskPage"))$("taskPage").hidden=selected!=="Tasks";
    $("tiles").className="tiles"+(selected==="Govee"?" govee":"");
    if(selected==="Tasks"){
      refreshTasks(false);
    }else if(selected==="Govee"){
      var rooms=selectedRooms((govee&&govee.rooms)||[],"id");
      $("tiles").className+=countClass(rooms.length);
      $("tiles").innerHTML=rooms.length?rooms.map(function(r){
        var card=visibleGovee?C.goveeCard(r,now()):C.goveeCard({label:r.label,min_c:r.min_c,max_c:r.max_c,sensor:r.sensor?{fresh:false}:null},now());
        return tile(card,"govee");
      }).join(""):'<p class="empty">'+(goveeError?"Connexion Govee indisponible":"En attente des chambres froides")+'</p>';
    }else{
      var slots=pageSlots(selected),probes=(state&&state.probes)||[],html=[];
      $("tiles").className+=countClass(slots.length);
      for(var i=0;i<slots.length;i++){var slot=slots[i],p=null;for(var j=0;j<probes.length;j++){if(Number(probes[j].slot)===slot){p=probes[j];break;}}html.push(tile(C.meaterCard(p,visibleState||{target_c:65,cloud_error:!!p},now(),slot),"meater"));}
      $("tiles").innerHTML=html.join("");
    }
    var nav=$("dots");
    if(nav.dataset.pages!==all.join(",")){nav.dataset.pages=all.join(",");nav.innerHTML=all.map(function(p){return '<button type="button" data-page="'+p+'">'+(p==="Tasks"?"Tâches":p==="Govee"?"Govee":"MEATER "+p)+'</button>';}).join("");}
    Array.prototype.forEach.call(nav.querySelectorAll("button"),function(b){var active=b.dataset.page===selected;b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false");});
    renderHeader();
  }
  function refreshState(){
    if(!token||stateBusy)return;
    var generation=epoch;stateBusy=true;clearTimeout(stateTimer);
    return api("tablet-state",reportQuery()).then(function(next){
      if(generation!==epoch)return;
      var serverTime=Date.parse(next.now);if(!Number.isFinite(serverTime)||!Array.isArray(next.probes)||!Array.isArray(next.events)||typeof next.alarm_enabled!=="boolean")throw Error("Réponse MEATER invalide");
      serverOffset=serverTime-Date.now();state=next;liveAt=Date.now();meaterError=false;applyRemote(next);
      var triggered=C.consumeEvents(next.events,seen,baseline,serverTime,next.alarm_enabled,!document.hidden);
      if(!Number.isFinite(baseline))baseline=serverTime-30000;saveSeen();
      if(!next.alarm_enabled&&!alarmTestRunning)stopAlarm();
      else if(triggered.length){stopAlarmTest();playAlarm();}
      alarmTest(next.alarm_test,serverTime,triggered.length>0);applyCommand(next.command,serverTime);
    }).catch(function(error){
      if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}meaterError=true;stopAlarm();
    }).then(function(){
      if(generation===epoch){stateBusy=false;render();stateTimer=setTimeout(refreshState,5000);}
    });
  }
  function refreshGovee(){
    if(!token||goveeBusy)return;
    var generation=epoch,command=remotePending;remotePending=0;remoteRunning=command;goveeBusy=true;clearTimeout(goveeTimer);
    return api("tablet-govee").then(function(next){
      if(generation!==epoch)return;
      if(!Array.isArray(next.rooms))throw Error("Réponse Govee invalide");
      govee=next;goveeAt=Date.now();goveeError=false;
    }).catch(function(error){
      if(generation!==epoch)return;if(error.status===401){resetPair(error.message);return;}goveeError=true;
    }).then(function(){
      if(generation===epoch){goveeBusy=false;if(command){remoteAck=command;remoteResult=goveeError||meaterError||(state&&state.cloud_error)?"error":"ok";}remoteRunning=0;render();
        if(remotePending>remoteAck)refreshGovee();else goveeTimer=setTimeout(refreshGovee,60000);}
    });
  }
  var historyPeriod="day",historyOffset=0,historySelected="A",historyRevision=0,historyBusy=false,historyQueued=false;
  var historyLimits={day:365,week:52,month:12};
  function historyQuery(body){
    if(!body||["day","week","month"].indexOf(body.period)===-1||typeof body.offset!=="number"||
      !Number.isFinite(body.offset)||Math.floor(body.offset)!==body.offset||body.offset<0||body.offset>historyLimits[body.period])throw Error("Période invalide");
    return "period="+body.period+"&offset="+body.offset;
  }
  function closeHistory(){
    historyRevision++;historyQueued=false;$("historyPanel").hidden=true;
  }
  function historyLabel(date){
    if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return "";
    return date.substr(8,2)+"/"+date.substr(5,2)+"/"+date.substr(0,4);
  }
  function historyCard(row,label,isGovee){
    var n=C.number(row.readings),has=n!==null&&n>0;
    var stats=[["Minimum",row.min_c],["Moyenne",row.mean_c],["Maximum",row.max_c]];
    var html='<article class="history-card"><h2>'+esc(label)+'</h2>';
    if(has)html+='<div class="history-stats">'+stats.map(function(x){
      var v=C.number(x[1]);return '<div class="history-stat">'+x[0]+'<strong>'+esc(degrees(v))+(v===null?"":" °C")+'</strong></div>';
    }).join("")+'</div>';
    else html+='<p class="history-note">Aucun relevé enregistré</p>';
    html+='<div class="history-note">'+(has?n+" relevé"+(n!==1?"s":""):"0 relevé");
    if(isGovee)html+=" · "+(C.number(row.alerts)||0)+" hors seuil";
    else html+=" · "+(C.number(row.targets)||0)+" cible(s) atteinte(s) · "+(C.number(row.expired)||0)+" parcours expiré(s)";
    return html+"</div></article>";
  }
  function historyRender(result){
    if(!result||result.period!==historyPeriod||result.offset!==historyOffset||
      !historyLabel(result.start_date)||!historyLabel(result.end_date)||
      !Array.isArray(result.meater)||!Array.isArray(result.govee))throw Error("Historique indisponible");
    $("historyRange").textContent=historyLabel(result.start_date)+(result.start_date===result.end_date?"":" – "+historyLabel(result.end_date));
    var html=[],isGovee=historySelected==="Govee";
    if(isGovee)selectedRooms(result.govee,"room_id").forEach(function(r){html.push(historyCard(r,r.label||"Chambre froide",true));});
    else{
      var slots=pageSlots(historySelected);
      for(var i=0;i<slots.length;i++){
        var slot=slots[i],item=null;
        for(var j=0;j<result.meater.length;j++)if(Number(result.meater[j].slot)===slot){item=result.meater[j];break;}
        var fallback="Sonde "+["A","B","C"][Math.floor((slot-1)/4)]+((slot-1)%4+1);
        html.push(item?historyCard(item,item.label||fallback,false):'<article class="history-card"><h2>'+esc(fallback)+'</h2><p class="history-note">Sonde non associée</p></article>');
      }
    }
    $("historyCards").innerHTML=html.join("");
    $("historyStatus").textContent=html.length?"":"Aucune chambre froide configurée";
  }
  function requestHistory(){
    if($("historyPanel").hidden||!token)return;
    historyRevision++;historyQueued=true;
    $("historyRange").textContent="Chargement…";$("historyCards").innerHTML="";
    $("historyStatus").textContent="Récupération des relevés enregistrés…";$("historyRetry").hidden=true;
    $("historyPrev").disabled=historyOffset>=historyLimits[historyPeriod];$("historyNext").disabled=historyOffset===0;
    ["day","week","month"].forEach(function(p){
      var button=$("history"+p.charAt(0).toUpperCase()+p.slice(1));button.className=historyPeriod===p?"active":"";button.setAttribute("aria-pressed",historyPeriod===p?"true":"false");
    });
    if(historyBusy)return;
    historyQueued=false;historyBusy=true;var revision=historyRevision,generation=epoch;
    api("tablet-history",{period:historyPeriod,offset:historyOffset}).then(function(result){
      if(generation===epoch&&revision===historyRevision&&!$("historyPanel").hidden)historyRender(result);
    }).catch(function(error){
      if(generation!==epoch)return;
      if(error.status===401){resetPair(error.message);return;}
      if(revision!==historyRevision||$("historyPanel").hidden)return;
      $("historyRange").textContent="Indisponible";$("historyStatus").textContent=error.message||"Historique indisponible";$("historyRetry").hidden=false;
    }).then(function(){
      historyBusy=false;if(historyQueued&&!$("historyPanel").hidden)requestHistory();
    });
  }
  function openHistory(page,period){
    if(!display.history)return;
    historySelected=typeof page==="string"?page:selected;historyPeriod=period||"day";historyOffset=0;
    $("historyTitle").textContent=historySelected==="Govee"?"Historique · Govee":"Historique · MEATER "+historySelected;
    $("historySource").textContent=historySelected==="Govee"?"Relevés Govee enregistrés, hors mesures invalidées.":"Mesures des parcours MEATER enregistrés (pas toutes les températures en direct).";
    $("historyPanel").hidden=false;requestHistory();
  }
  $("historyOpen").addEventListener("click",openHistory);
  $("historyClose").addEventListener("click",closeHistory);
  $("historyRetry").addEventListener("click",requestHistory);
  ["day","week","month"].forEach(function(p){$("history"+p.charAt(0).toUpperCase()+p.slice(1)).addEventListener("click",function(){historyPeriod=p;historyOffset=0;requestHistory();});});
  $("historyPrev").addEventListener("click",function(){if(historyOffset<historyLimits[historyPeriod]){historyOffset++;requestHistory();}});
  $("historyNext").addEventListener("click",function(){if(historyOffset>0){historyOffset--;requestHistory();}});
  var taskData=null,taskLoaded=0,taskBusy=false,taskCurrent=null,taskPhoto="",taskSending=false,taskGeneration=0;
  function refreshTasks(force){
    if(!modern||!token||taskBusy||(!force&&Date.now()-taskLoaded<30000))return;
    taskBusy=true;taskLoaded=Date.now();var generation=epoch;
    api("tablet-tasks").then(function(data){
      if(generation!==epoch)return;
      if(!Array.isArray(data.tasks)||!Array.isArray(data.checks)||!Array.isArray(data.staff))throw Error("Liste indisponible");
      taskData=data;renderTasks();
    }).catch(function(e){if(generation===epoch)$("taskStatus").textContent=e.message;}).then(function(){taskBusy=false;});
  }
  function renderTasks(){
    if(!taskData)return;
    var n=0,staff=taskData.staff;
    $("taskList").innerHTML=taskData.tasks.map(function(t){
      var check=taskData.checks.filter(function(c){return c.task_id===t.id;})[0];
      var agent=staff.filter(function(a){return a.id===(check?check.performed_by:t.assigned_to);})[0];
      if(check)n++;
      return '<button type="button" class="task-row'+(check?' done':'')+'" data-task="'+esc(t.id)+'" '+(check?'disabled':'')+'><span class="task-check">'+(check?'✓':'')+'</span><span>'+esc(t.label||t.title||"Tâche")+'<small>'+esc(check?("Validée"+(agent?" par "+agent.name:"")+" · "+time(check.performed_at)):((agent?"Attribuée à "+agent.name:"À faire")) )+'</small></span></button>';
    }).join("")||'<p>Aucune tâche prévue aujourd’hui.</p>';
    $("taskProgress").textContent=n+" / "+taskData.tasks.length+" tâches validées";
    $("taskStatus").textContent="Liste du "+taskData.day.split("-").reverse().join("/");
  }
  function closeTask(){
    if(!modern||!$("taskProof"))return;
    taskGeneration++;taskCurrent=null;taskPhoto="";taskSending=false;$("taskProof").hidden=true;$("taskPin").value="";$("taskPreview").hidden=true;$("taskPreview").removeAttribute("src");$("taskProofStatus").textContent="";
  }
  function openTask(id){
    if(!taskData||taskSending)return;
    var t=taskData.tasks.filter(function(t){return t.id===id;})[0];if(!t)return;
    closeTask();taskCurrent=t;$("taskName").textContent=t.label||t.title||"Tâche";
    $("taskStaff").innerHTML='<option value="">Choisir votre nom</option>'+taskData.staff.filter(function(a){return !t.assigned_to||t.assigned_to===a.id;}).map(function(a){return '<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>';}).join("");
    if(t.assigned_to)$("taskStaff").value=t.assigned_to;
    $("taskProof").hidden=false;
  }
  if(modern&&$("taskPage")){
    $("taskReload").addEventListener("click",function(){refreshTasks(true);});
    $("taskList").addEventListener("click",function(e){var b=e.target;while(b&&b!==$("taskList")){if(b.getAttribute("data-task")){openTask(b.getAttribute("data-task"));return;}b=b.parentElement;}});
    $("taskCancel").addEventListener("click",function(){if(!taskSending)closeTask();});
    $("taskCamera").addEventListener("click",function(){if(taskSending||!taskCurrent)return;try{window.ChambertinNative.capturePhoto();}catch(e){$("taskProofStatus").textContent="Caméra indisponible";}});
    window.ChambertinPhotoResult=function(jpeg,error){if(!taskCurrent||taskSending)return;if(!jpeg){$("taskProofStatus").textContent=error||"Photo annulée";return;}taskPhoto=jpeg;$("taskPreview").src="data:image/jpeg;base64,"+jpeg;$("taskPreview").hidden=false;$("taskProofStatus").textContent="Photo prête. Validez avec votre PIN.";}
    $("taskSave").addEventListener("click",function(){
      if(taskSending||!taskCurrent)return;
      var staffId=$("taskStaff").value,pin=$("taskPin").value,photo=taskPhoto,t=taskCurrent,day=taskData.day,generation=taskGeneration;
      if(!staffId||!/^\d{6,8}$/.test(pin)||!photo){$("taskProofStatus").textContent="Nom, PIN et photo obligatoires.";return;}
      taskSending=true;$("taskSave").disabled=true;$("taskPin").value="";$("taskProofStatus").textContent="Enregistrement sécurisé…";
      api("login",{staff_id:staffId,pin:pin},"").then(function(a){if(generation!==taskGeneration)throw Error("Validation annulée");if(!a.token)throw Error("Connexion refusée");return api("task-check",{task_id:t.id,day:day,photo_jpeg:photo},a.token);}).then(function(){
        if(generation!==taskGeneration)return;closeTask();refreshTasks(true);$("taskStatus").textContent="Tâche et photo enregistrées.";
      }).catch(function(e){if(generation===taskGeneration){$("taskProofStatus").textContent=e.message;refreshTasks(true);}}).then(function(){taskSending=false;$("taskSave").disabled=false;});
    });
  }
  function move(delta){if(display.mode==="fixed"||taskSending||($("taskProof")&&!$("taskProof").hidden))return;var all=screenPages();changePage(all[(all.indexOf(selected)+delta+all.length)%all.length]);render();}
  $("dots").addEventListener("click",function(event){var b=event.target;while(b&&b!==$("dots")){if(b.getAttribute("data-page")){if(display.mode!=="fixed"){changePage(b.getAttribute("data-page"));render();}return;}b=b.parentElement;}});
  $("prev").addEventListener("click",function(){move(-1);});$("next").addEventListener("click",function(){move(1);});
  var origin=null,surface=$("surface");
  function startSwipe(x,y,id){if($("taskProof")&&!$("taskProof").hidden)return;origin={x:x,y:y,id:id};}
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
  document.addEventListener("keydown",function(event){if($("monitor").hidden)return;if(!$("historyPanel").hidden){if(event.key==="Escape")closeHistory();return;}if(event.key==="ArrowLeft")move(-1);else if(event.key==="ArrowRight")move(1);});
  $("pairForm").addEventListener("submit",function(e){
    e.preventDefault();var button=$("pairButton");if(button.disabled)return;button.disabled=true;$("pairStatus").textContent="Jumelage en cours…";
    unlockSound();
    api("tablet-pair",{code:$("pairCode").value},"").then(function(result){
      if(!/^[a-f0-9]{64}$/.test(result.token))throw Error("Réponse de jumelage invalide");
      localStorage.setItem(TOKEN,result.token);token=result.token;seen.clear();saveSeen();$("pairCode").value="";openMonitor();
    }).catch(function(error){$("pairStatus").textContent=error.message;}).then(function(){button.disabled=false;});
  });
  $("soundUnlock").addEventListener("click",unlockSound);
  document.addEventListener("visibilitychange",function(){if(!document.hidden){keepAwake();refreshState();if(Date.now()-goveeAt>60000)refreshGovee();}else{stopAlarm();if(!taskSending)closeTask();}});
  window.addEventListener("online",function(){refreshState();refreshGovee();});
  window.addEventListener("offline",function(){meaterError=goveeError=true;stopAlarm();render();});
  window.addEventListener("beforeinstallprompt",function(event){event.preventDefault();installEvent=event;$("install").hidden=false;});
  $("install").addEventListener("click",function(){if(installEvent){Promise.resolve(installEvent.prompt()).then(function(){installEvent=null;$("install").hidden=true;});}});
  window.addEventListener("appinstalled",function(){$("install").hidden=true;});
  setInterval(function(){if(token&&!document.hidden){render();keepAwake();}},5000);
  setInterval(function(){if(token&&!document.hidden&&$("historyPanel").hidden&&display.mode==="cycle"&&selected!=="Tasks"&&Date.now()-lastMove>=display.cycle_seconds*1000)move(1);},1000);
  if(!window.ChambertinNative&&"serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(function(){});
  if(token)openMonitor();else resetPair();
  $("pairButton").disabled=false;
})();
