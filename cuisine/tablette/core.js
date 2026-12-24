"use strict";
(function(root){
  const MEATER_FRESH_MS=30000, GOVEE_FRESH_MS=130000, MAX_EVENT_AGE_MS=30000;
  const number=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
  const timestamp=v=>v?Date.parse(v):NaN;
  const recent=(v,now,limit)=>Number.isFinite(timestamp(v))&&timestamp(v)>=now-limit&&timestamp(v)<=now+10000;
  function pages(probes=[]){return ["A","B",...(probes.some(p=>Number(p.slot)>8)?["C"]:[]),"Govee"];}
  function meaterCard(p,state,now,slot){
    const target=number(state?.target_c)??65;
    const label=p?.label||("Sonde "+["A","B","C"][Math.floor((slot-1)/4)]+((slot-1)%4+1));
    const valid=!!p&&p.present===true&&!state?.cloud_error&&recent(p.measured_at,now,MEATER_FRESH_MS)&&number(p.internal_c)!==null;
    const value=valid?number(p.internal_c):null;
    const reached=value!==null&&value>=target;
    const status=!p?"Non associée":valid?(reached?"Cible atteinte":"Objectif : "+target+" °C"):state?.cloud_error?"Connexion MEATER indisponible":p.present===false&&recent(state?.last_ok_at,now,MEATER_FRESH_MS)?"Sonde en charge (présumée)":"Valeur indisponible";
    return {label,value,target,ambient:valid?number(p.ambient_c):null,stamp:valid?p.measured_at:null,status,kind:valid?(reached?"reached":"heating"):"unavailable"};
  }
  function goveeCard(room,now){
    const s=room.sensor;
    const value=s?.status==="online"&&s.fresh===true&&recent(s.checked_at,now,GOVEE_FRESH_MS)?number(s.temperature_c):null;
    const min=number(room.min_c),max=number(room.max_c);
    const alert=value!==null&&((min!==null&&value<min)||(max!==null&&value>max));
    return {label:room.label,value,min,max,stamp:value===null?null:s.checked_at,status:value===null?(!s?"Capteur non associé":"Valeur indisponible"):alert?"Hors seuil":"Dans les seuils",kind:value===null?"unavailable":alert?"alert":"normal"};
  }
  // Accept a confirmed target only once, never replay historical or muted events.
  function consumeEvents(events,seen,baseline,now,enabled,visible){
    const triggered=[];
    for(const e of Array.isArray(events)?events:[]){
      if(typeof e?.id!=="string"||seen.has(e.id))continue;
      seen.add(e.id);
      if(!enabled||!visible||!Number.isFinite(baseline)||number(e.reached_c)===null||number(e.reached_c)<65)continue;
      const at=timestamp(e.finished_at);
      if(Number.isFinite(at)&&at>baseline&&at>=now-MAX_EVENT_AGE_MS&&at<=now+10000)triggered.push(e.id);
    }
    return triggered;
  }
  const api={number,timestamp,recent,pages,meaterCard,goveeCard,consumeEvents};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.ChambertinTabletCore=api;
})(typeof globalThis!=="undefined"?globalThis:this);
