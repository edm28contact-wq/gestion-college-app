"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const C=require("../cuisine/tablette/core.js");
const now=Date.parse("2026-12-24T11:00:00Z");
const stamp=n=>new Date(now+n).toISOString();
test("4 emplacements par station, 2 stations par défaut, C uniquement si associée",()=>{
 assert.deepEqual(C.pages([]),["A","B","Govee"]);
 assert.deepEqual(C.pages([{slot:4},{slot:8}]),["A","B","Govee"]);
 assert.deepEqual(C.pages([{slot:9}]),["A","B","C","Govee"]);
});
test("MEATER refuse les anciennes et fausses valeurs, zéro est valide",()=>{
 const p={slot:1,label:"A1",present:true,internal_c:0,ambient_c:2,measured_at:stamp(-1000)};
 assert.equal(C.meaterCard(p,{target_c:65},now,1).value,0);
 assert.equal(C.meaterCard({...p,internal_c:null},{},now,1).value,null);
 assert.equal(C.meaterCard({...p,measured_at:stamp(-31000)},{},now,1).value,null);
 assert.equal(C.meaterCard({...p,internal_c:65},{cloud_error:true},now,1).value,null);
 assert.equal(C.meaterCard({...p,internal_c:65},{},now,1).kind,"reached");
 assert.equal(C.meaterCard({...p,present:false},{last_ok_at:stamp(-1000)},now,1).status,"Sonde en charge (présumée)");
});
test("Govee accepte 0 et les congélateurs, refuse le cache périmé, sans alarme",()=>{
 const r={label:"Frigo",min_c:0,max_c:3,sensor:{status:"online",fresh:true,temperature_c:0,checked_at:stamp(-2000)}};
 assert.equal(C.goveeCard(r,now).value,0);
 assert.equal(C.goveeCard(r,now).kind,"normal");
 assert.equal(C.goveeCard({...r,sensor:{...r.sensor,temperature_c:8}},now).kind,"alert");
 assert.equal(C.goveeCard({...r,sensor:{...r.sensor,checked_at:stamp(-131000)}},now).value,null);
 assert.equal(C.goveeCard({...r,sensor:null},now).value,null);
});
test("aucune sonnerie historique à l'ouverture, un seul déclenchement par parcours",()=>{
 const seen=new Set(),e={id:"target1",finished_at:stamp(-1000),reached_c:65.1};
 assert.deepEqual(C.consumeEvents([e],seen,NaN,now,true,true),[]);
 assert.deepEqual(C.consumeEvents([e],seen,now-30000,now,true,true),[]);
 const next={...e,id:"target2",finished_at:stamp(-2000)};
 assert.deepEqual(C.consumeEvents([next],seen,now-30000,now,true,true),["target2"]);
 assert.deepEqual(C.consumeEvents([next],seen,now-30000,now,true,true),[]);
});
test("la désactivation distante consomme l'événement; pas de reprise rétroactive",()=>{
 const seen=new Set(),e={id:"muted",finished_at:stamp(-1000),reached_c:65.2};
 assert.deepEqual(C.consumeEvents([e],seen,now-30000,now,false,true),[]);
 assert.deepEqual(C.consumeEvents([e],seen,now-30000,now,true,true),[]);
});
test("aucune alarme Govee, avant 65, hors fenêtre, ou application en arrière-plan",()=>{
 const seen=new Set();
 const events=[{id:"old",finished_at:stamp(-31000),reached_c:65},{id:"cold",finished_at:stamp(-1000),reached_c:64.99},{id:"null",finished_at:stamp(-1000),reached_c:null}];
 assert.deepEqual(C.consumeEvents(events,seen,now-60000,now,true,true),[]);
 assert.deepEqual(C.consumeEvents([{id:"hidden",finished_at:stamp(-1000),reached_c:65}],seen,now-30000,now,true,false),[]);
});
test("réutilise le collecteur MEATER, contrôle serveur admin et isolé de l'accès tablette",()=>{
 const back=fs.readFileSync(path.join(__dirname,"../supabase/functions/kitchen-api/tablet-api.ts"),"utf8");
 const index=fs.readFileSync(path.join(__dirname,"../supabase/functions/kitchen-api/index.ts"),"utf8");
 assert.match(back,/u\?\.scope !== "admin"/);
 assert.match(back,/const sessionHash=await hash\(token\)/);
 assert.match(back,/eq\("session_hash", sessionHash\)/);
 assert.match(back,/eq\("pair_hash", await hash\(code\)\)\.gt\("pair_expires_at"/);
 assert.match(back,/\.eq\("status", "target"\)\.gte\("reached_c", TARGET_C\)/);
 assert.doesNotMatch(back,/pollMeater\(/);
 assert.match(index,/if\(action\.startsWith\("tablet-"\)\)return await handleTablet/);
});

test("démarrage manuel MEATER depuis la tablette : données fraîches, sonde réelle et unicité",()=>{
 const p={slot:1,label:"A1",present:true,internal_c:0,ambient_c:2,measured_at:stamp(-1000)};
 const state={configured:true,manual_reheat_available:true,last_ok_at:stamp(-1000),cloud_error:false,paths:[]};
 const check=(probe=p,settings=state)=>C.meaterStartControl(probe,settings,now,1);
 assert.equal(check().canStart,true,"0 °C reste une valeur valide");
 assert.equal(check({...p,internal_c:64.9}).canStart,true);
 assert.equal(check({...p,internal_c:65}).canStart,false);
 assert.equal(check({...p,internal_c:-11}).canStart,false);
 assert.equal(check({...p,internal_c:null}).canStart,false);
 assert.equal(check({...p,present:false}).canStart,false);
 assert.equal(check({...p,measured_at:stamp(-31000)}).canStart,false);
 assert.equal(check(null).canStart,false);
 assert.equal(check(p,{...state,cloud_error:true}).canStart,false);
 assert.equal(check(p,{...state,last_ok_at:stamp(-31000)}).canStart,false);
 assert.equal(check(p,{...state,configured:false}).canStart,false);
 assert.equal(check(p,{...state,manual_reheat_available:false}).canStart,false);
 const active={id:"suivi",slot:1,status:"running",deadline_at:stamp(3600000)};
 const control=check(p,{...state,paths:[active]});
 assert.equal(control.canStart,false);
 assert.equal(control.running.id,"suivi");
 assert.equal(check(p,{...state,paths:[{...active,status:"target"}]}).canStart,true);
});
test("la tablette web propose un départ confirmé et affiche le chronomètre serveur",()=>{
 const app=fs.readFileSync(path.join(__dirname,"../cuisine/tablette/app.js"),"utf8");
 const html=fs.readFileSync(path.join(__dirname,"../cuisine/tablette/index.html"),"utf8");
 const sw=fs.readFileSync(path.join(__dirname,"../cuisine/tablette/sw.js"),"utf8");
 const css=fs.readFileSync(path.join(__dirname,"../cuisine/tablette/style.css"),"utf8");
 assert.match(app,/api\("tablet-reheat-start",\{slot:slot\}\)/);
 assert.match(app,/C\.meaterStartControl\(p,visible,now\(\),slot\)/);
 assert.match(app,/if\(confirmSlot!==slot\|\|Date\.now\(\)>confirmUntil\)/);
 assert.match(app,/startingSlot=slot/);
 assert.match(app,/if\(error\.status===401\)\{resetPair/);
 assert.match(app,/result\.status!=="running"/);
 assert.match(app,/data-meater-deadline/);
 assert.match(app,/setInterval\(updatePathClocks,1000\)/);
 assert.doesNotMatch(app,/public-api\.cloud\.meater\.com/);
 assert.match(css,/\.meater-start/);
 for(const asset of ["core.js","app.js","style.css"]){
  assert.match(html,new RegExp(asset.replace(".","\\.")+"\\?v=3"));
  assert.match(sw,new RegExp(asset.replace(".","\\.")+"\\?v=3"));
 }
 assert.match(sw,/chambertin-tablet-v3/);
});
