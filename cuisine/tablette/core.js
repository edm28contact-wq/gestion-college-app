"use strict";
(function(root){
  var MEATER_FRESH_MS=30000, GOVEE_FRESH_MS=130000, MAX_EVENT_AGE_MS=30000;
  var number=function(v){return v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;};
  var timestamp=function(v){return v?Date.parse(v):NaN;};
  var recent=function(v,now,limit){return Number.isFinite(timestamp(v))&&timestamp(v)>=now-limit&&timestamp(v)<=now+10000;};
  function pages(probes){return ["A","B"].concat((probes||[]).some(function(p){return Number(p.slot)>8;})?["C"]:[],["Govee"]);}
  function meaterCard(p,state,now,slot){
    var target=number(state&&state.target_c);if(target===null)target=65;
    var label=(p&&p.label)||("Sonde "+["A","B","C"][Math.floor((slot-1)/4)]+((slot-1)%4+1));
    var valid=!!p&&p.present===true&&!(state&&state.cloud_error)&&recent(p.measured_at,now,MEATER_FRESH_MS)&&number(p.internal_c)!==null;
    var value=valid?number(p.internal_c):null;
    var reached=value!==null&&value>=target;
    var status=!p?"Non associée":valid?(reached?"Cible atteinte":"Objectif : "+target+" °C"):(state&&state.cloud_error)?"Connexion MEATER indisponible":p.present===false&&recent(state&&state.last_ok_at,now,MEATER_FRESH_MS)?"Sonde en charge (présumée)":"Valeur indisponible";
    return {label:label,value:value,target:target,ambient:valid?number(p.ambient_c):null,stamp:valid?p.measured_at:null,status:status,kind:valid?(reached?"reached":"heating"):"unavailable"};
  }
  function meaterStartControl(p,state,now,slot){
    var paths=state&&Array.isArray(state.paths)?state.paths:[],running=null;
    for(var i=0;i<paths.length;i++){
      var item=paths[i];
      if(Number(item.slot)===slot&&item.status==="running"){running=item;break;}
    }
    if(running)return {canStart:false,running:running,reason:"Chronomètre déjà en cours"};
    if(!state)return {canStart:false,reason:"En attente des données MEATER"};
    if(!state.configured)return {canStart:false,reason:"Compte MEATER non configuré"};
    if(!state.manual_reheat_available)return {canStart:false,reason:"Mode de suivi technique indisponible"};
    if(state.cloud_error||!recent(state.last_ok_at,now,MEATER_FRESH_MS))return {canStart:false,reason:"Connexion MEATER sans mesure récente"};
    if(!p)return {canStart:false,reason:"Sonde non associée"};
    if(p.present!==true||!recent(p.measured_at,now,MEATER_FRESH_MS))return {canStart:false,reason:"Sonde en charge ou valeur indisponible"};
    var value=number(p.internal_c);
    if(value===null)return {canStart:false,reason:"Température non mesurée"};
    if(value< -10||value>=65)return {canStart:false,reason:"Température initiale hors plage (-10 à moins de 65 °C)"};
    return {canStart:true,reason:"",temperature:value};
  }
  function goveeCard(room,now){
    var s=room.sensor;
    var value=(s&&s.status)==="online"&&s.fresh===true&&recent(s.checked_at,now,GOVEE_FRESH_MS)?number(s.temperature_c):null;
    var min=number(room.min_c),max=number(room.max_c);
    var alert=value!==null&&((min!==null&&value<min)||(max!==null&&value>max));
    return {label:room.label,value:value,min:min,max:max,stamp:value===null?null:s.checked_at,status:value===null?(!s?"Capteur non associé":"Valeur indisponible"):alert?"Hors seuil":"Dans les seuils",kind:value===null?"unavailable":alert?"alert":"normal"};
  }
  // Accept a confirmed target only once, never replay historical or muted events.
  function consumeEvents(events,seen,baseline,now,enabled,visible){
    var triggered=[];
    events=Array.isArray(events)?events:[];
    for(var i=0;i<events.length;i++){var e=events[i];
      if(typeof (e&&e.id)!=="string"||seen.has(e.id))continue;
      seen.add(e.id);
      if(!enabled||!visible||!Number.isFinite(baseline)||number(e.reached_c)===null||number(e.reached_c)<65)continue;
      var at=timestamp(e.finished_at);
      if(Number.isFinite(at)&&at>baseline&&at>=now-MAX_EVENT_AGE_MS&&at<=now+10000)triggered.push(e.id);
    }
    return triggered;
  }
  var api={number:number,timestamp:timestamp,recent:recent,pages:pages,meaterCard:meaterCard,goveeCard:goveeCard,consumeEvents:consumeEvents,meaterStartControl:meaterStartControl};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ChambertinTabletCore=api;
})(typeof globalThis!=="undefined"?globalThis:this);
