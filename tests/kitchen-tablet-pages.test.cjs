"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const read=path=>fs.readFileSync(path,"utf8");
const html=read("college/admin/index.html");
const admin=read("college/admin/cuisine-admin.js");
const view=read("college/admin/tablet-view-admin.js");

test("Tablettes : module charge avant les interfaces de cuisine",()=>{
 const helper=html.indexOf('src="./tablet-view-admin.js?v=');
 const controller=html.indexOf('src="./cuisine-admin.js?v=');
 assert.ok(helper>=0&&controller>helper,"Le module d'aperçu doit preceder l'administration");
 new vm.Script(view);
 new vm.Script(admin);
});

test("Tablettes : les pages de reglages correspondent aux pages de la borne",()=>{
 const source=admin.slice(admin.indexOf(" const kitchenPages="),admin.indexOf(" let loadEpoch="));
 const ctx=vm.createContext({});
 vm.runInContext(source+";this.pages=kitchenPages.tabletPages;",ctx);
 assert.deepEqual(Array.from(ctx.pages,p=>p[0]),["general","A","B","C","Govee","Tasks","Menu","Planning","Reception","PMS","Stocks"]);
 assert.match(admin,/tablet-page-layout/);
 assert.match(admin,/tabletSelectedDevice/);
});

test("Tablettes : apercu explicitement simule et pas de temperatures fictives",()=>{
 assert.match(view,/Ce n’est pas une capture en direct/);
 assert.match(view,/Valeur non reproduite/);
 assert.match(view,/data-preview-page/);
 assert.match(view,/data-device-connection/);
 assert.match(view,/data-device-battery/);
 assert.doesNotMatch(view,/Math\.random\(/);
});

test("Tablettes : modification et validation des reglages existants conservees",()=>{
 assert.match(admin,/readSuite\(\)/);
 assert.match(admin,/readConfig\(\)/);
 assert.match(admin,/operation:"suite",revision:suiteRevision/);
 assert.match(admin,/operation:"display",display,revision:editRevision/);
 assert.match(admin,/tabletHasUnsaved/);
 assert.match(admin,/tabletDiscard/);
 assert.match(view,/Modifications non enregistrées/);
 assert.match(view,/Configuration reçue par la tablette/);
});

test("Tablettes : panneau RFID et maintenance conserves mais repliables",()=>{
 for(const item of ["Connexion RFID et badges","État technique et diagnostic","Rapports et photos archivés","Maintenance et sécurité du kiosque","Alimentation, veille et vacances"])
  assert.ok(view.includes(item),item);
 assert.match(admin,/data-rfid="assign"/);
 assert.match(admin,/data-command="maintenance30"/);
});

test("Tablettes : chaque nouvel onglet reste affichable sans groupe historique",()=>{
 const match=admin.match(/for\(const el of \(groups\[key\]\|\|\[\]\)\)wrapper\.append\(el\);/);
 assert.ok(match,"Les onglets sans groupe doivent utiliser un tableau vide");
 const append=new Function("groups","key","wrapper",match[0]);
 const rows=[];
 const groups={overview:[{id:"old"}],tablet:[]};
 const panels={append:element=>rows.push(element.id)};
 for(const key of ["general","A","B","C","Govee","Tasks","Menu","Planning","Reception","PMS","Stocks","tablet"]){
  assert.doesNotThrow(()=>append(groups,key,panels),key);
 }
 append(groups,"overview",panels);
 assert.deepEqual(rows,["old"],"Les panneaux historiques restent montes");
});

test("Tablettes : gestion multi-appareils et parametres independants",()=>{
 const api=read("supabase/functions/kitchen-api/tablet-api.ts");
 assert.match(api,/action === "tablet-admin"/);
 assert.match(api,/searchParams\.get\("device"\)/);
 assert.match(api,/\.eq\("id",deviceId\)/);
 assert.match(api,/operation==="create-device"\|\|x\?\.operation==="rename-device"/);
 assert.match(api,/select\("id,device_name,last_seen_at,session_expires_at"\)/);
 assert.match(admin,/function selectTablet\(id\)/);
 assert.match(admin,/rememberTabletSelection\(id\)/);
 assert.match(admin,/getDevices:\(\)=>devices/);
 assert.match(admin,/getSelectedDevice:\(\)=>deviceId/);
 assert.match(admin,/onSelectDevice:id=>selectTablet\(id\)/);
 assert.match(admin,/sessionStorage\.setItem\("college_kitchen_selected_device"/);
 assert.match(view,/data-device-card/);
 assert.match(view,/data-fleet-devices/);
});

test("Tablettes : les cartes reflètent chaque appareil sans reutiliser les donnees du precedent",()=>{
 const begin=view.indexOf("  function renderFleet(){"),end=view.indexOf("  const quick=document.createElement",begin);
 assert.ok(begin>=0&&end>begin);
 const elements={"[data-fleet-devices]":{innerHTML:""},"[data-fleet-total]":{textContent:""}};
 const now=Date.now();
 const devices=[
  {id:1,device_name:"Cuisine principale",last_seen_at:new Date(now-3000).toISOString(),session_expires_at:new Date(now+7200000).toISOString()},
  {id:2,device_name:"Cuisine annexe",last_seen_at:null,session_expires_at:null},
  {id:3,device_name:"Stock <script>",last_seen_at:new Date(now-3600000).toISOString(),session_expires_at:new Date(now+7200000).toISOString()}
 ];
 const escape=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const ctx={
  ctx:{getDevices:()=>devices,getSelectedDevice:()=>2},
  find:selector=>elements[selector],
  e:escape
 };
 vm.runInNewContext(view.slice(begin,end)+"\nrenderFleet();",ctx);
 const html=elements["[data-fleet-devices]"].innerHTML;
 assert.match(html,/Cuisine principale/);
 assert.match(html,/Cuisine annexe/);
 assert.match(html,/Stock &lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/data-device-card="2" aria-pressed="true"/);
 assert.match(html,/data-device-card="1" aria-pressed="false"/);
 assert.match(html,/À jumeler/);
 assert.match(html,/Hors ligne/);
 assert.match(html,/En ligne/);
 assert.match(elements["[data-fleet-total]"].textContent,/3 tablettes · 1 en ligne/);
});

test("Tablettes : boutons principaux visibles et commandes reelles",()=>{
 assert.match(view,/tablet-primary-actions/);
 assert.match(view,/createAction\(addControl/);
 assert.match(view,/createAction\(pairControl/);
 assert.match(view,/createAction\(setup/);
 assert.match(view,/createAction\(alarmControl/);
 assert.match(view,/data-tablet-pair/);
 assert.match(view,/data-tablet-alarm/);
 assert.match(view,/data-open-pages/);
 assert.match(view,/tablet-large-action/);
 assert.match(view,/min-height:64px/);
 assert.match(view,/Connexion et dissociation avancées/);
 assert.match(view,/groupDetails\("Connexion RFID et badges"/);
 assert.match(admin,/alarm\.addEventListener\("click"/);
 assert.match(admin,/pair\.addEventListener\("click"/);
 assert.match(admin,/deviceSelect\.addEventListener\("change"/);
});

test("Tablettes : activation des pages et enregistrement sans commande factice",()=>{
 assert.match(view,/tablet-page-activation/);
 assert.match(view,/toggle\.addEventListener\("change",refresh\)/);
 assert.match(view,/activationRefresh\.push\(refresh\)/);
 assert.match(view,/for\(const refresh of activationRefresh\)refresh\(\)/);
 assert.match(view,/toggle\.checked/);
 assert.match(view,/Enregistrer/);
 assert.match(view,/tablet-page-steps/);
 assert.match(view,/tablet-save-actions/);
 assert.match(admin,/suiteForm\.addEventListener\("input"/);
 assert.match(admin,/suiteForm\.addEventListener\("submit"/);
 assert.match(admin,/form\.addEventListener\("submit"/);
 assert.match(view,/Modifications non enregistrées/);
});

test("Gestion des profils : menu et administration du personnel",()=>{
 const helper=read("college/admin/tablet-profiles-admin.js");
 const groupsStart=html.indexOf("const collegeMenuGroups="),groupsEnd=html.indexOf("const $=id=>",groupsStart);
 const ctx={};
 vm.runInNewContext(html.slice(groupsStart,groupsEnd)+";this.groups=collegeMenuGroups;",ctx);
 const tabletMenu=Array.from(ctx.groups,x=>[x[0],Array.from(x[1],y=>y[0])]).find(x=>x[0]==="Tablettes");
 assert.deepEqual(tabletMenu[1],["tablets","tabletPages","tabletProfiles"]);
 assert.match(html,/tabletProfiles:\["cuisine\.manage"\]/);
 assert.match(html,/tabletProfiles:window\.kitchenTabletProfilesPage/);
 assert.ok(html.indexOf("tablet-profiles-admin.js")<html.indexOf("cuisine-admin.js"));
 assert.match(admin,/tabletProfiles:\[\["staff","Profils salariés"\],\["rfid","Badges RFID"\],\["future","RFID à venir"\]\]/);
 assert.match(admin,/data-kitchen-pin/);
 assert.match(admin,/data-kitchen-active/);
 assert.match(admin,/window\.kitchenTabletProfilesPage=/);
 new vm.Script(helper);
});

test("Gestion des profils : RFID utilise les API réelles, par tablette, et distingue le futur",()=>{
 const helper=read("college/admin/tablet-profiles-admin.js");
 const api=read("supabase/functions/kitchen-api/rfid.ts");
 assert.match(helper,/api\("rfid-admin","GET",undefined,\{device:String\(device\)\}\)/);
 assert.match(helper,/api\("rfid-admin","POST",\{operation:name,staff_id:selectedStaff,event_id:eventId\},\{device:String\(device\)\}\)/);
 assert.match(helper,/reader\?\.candidate_event/);
 assert.match(helper,/data-profile-action="assign"/);
 assert.match(helper,/data-profile-action="remove"/);
 assert.match(helper,/data-profile-action="pair"/);
 assert.match(helper,/data-profile-action="revoke"/);
 assert.match(helper,/confirm\("Supprimer tous les badges/);
 assert.match(api,/user\(c,req\)\)\?\.scope!=="admin"/);
 assert.match(api,/\.eq\("tablet_id",device\)/);
 assert.match(admin,/Aucun badge ni droit d’accès n’est créé ici/);
 assert.match(admin,/Non activé : la gestion des badges existants/);
});

test("Glisser-deposer : l ordre des pages respecte la position et conserve les inactives",()=>{
 const helper=read("college/admin/tablet-dnd-admin.js");
 const context={window:{}};
 vm.runInNewContext(helper,context);
 const {reorder}=context.window.KitchenTabletDnD;
 assert.deepEqual(Array.from(reorder(["A","B","C"],"A","C",true)),["B","C","A"]);
 assert.deepEqual(Array.from(reorder(["A","B","C"],"C","A")),["C","A","B"]);
 assert.deepEqual(Array.from(reorder(["A","B","C"],"A","A")),["A","B","C"]);
 assert.match(helper,/suiteForm\.dispatchEvent\(new Event\("input"/);
 assert.match(helper,/data-move-page/);
 assert.match(helper,/dragstart/);
 assert.match(helper,/drop/);
});

test("Glisser-deposer : une sonde ne peut pas depasser la capacite d une page",()=>{
 const context={window:{}};
 vm.runInNewContext(read("college/admin/tablet-dnd-admin.js"),context);
 const {distribute}=context.window.KitchenTabletDnD;
 const original={A:[1,2,3,4,5,6],B:[7,8],C:[9]};
 const reject=distribute(original,7,"A");
 assert.match(reject.error,/6 sondes/);
 assert.deepEqual(Array.from(original.B),[7,8]);
 const move=distribute(original,7,"C");
 assert.equal(move.error,undefined);
 assert.deepEqual(Array.from(move.assignment.C),[7,9]);
 assert.deepEqual(Array.from(move.assignment.B),[8]);
 assert.deepEqual(Array.from(original.C),[9],"Le brouillon ne change pas les donnees de depart");
 const hide=distribute(original,9,"");
 assert.deepEqual(Array.from(hide.assignment.C),[]);
 assert.match(read("college/admin/tablet-dnd-admin.js"),/field\("layout_custom"\)/);
 assert.match(read("college/admin/tablet-dnd-admin.js"),/data-save-probes/);
});

test("Glisser-deposer : le module est charge et rattache uniquement aux reglages",()=>{
 const dnd=html.indexOf("tablet-dnd-admin.js");
 const view=html.indexOf("tablet-view-admin.js");
 const admin=html.indexOf("cuisine-admin.js");
 assert.ok(dnd>0&&view>dnd&&admin>view);
 assert.match(read("college/admin/tablet-view-admin.js"),/KitchenTabletDnD\?\.mount\(perPage/);
 assert.match(read("college/admin/cuisine-admin.js"),/getDirty:\(\)=>\(\{display:dirty,advanced:suiteDirty,pending\}\),field,/);
});

test("Edition directe sur la maquette : depot sur les onglets et la page",()=>{
 const helper=read("college/admin/tablet-dnd-admin.js");
 assert.match(helper,/view!=="general"/);
 assert.doesNotMatch(helper,/if\(!\["general","A","B","C"\]\.includes\(view\)\)/);
 assert.match(helper,/data-screen-target/);
 assert.match(helper,/data-page="\x27\+id\+/);
 assert.match(helper,/data-probe-destination/);
 assert.match(helper,/data-add-slot/);
 assert.match(helper,/data-toggle-page/);
 assert.match(helper,/data-enable-page/);
 assert.match(helper,/dragged\.kind==="page"\?event\.target\.closest\("\[data-page\]"\):event\.target\.closest\("\[data-page\],\[data-screen-target\],\[data-target\]"\)/);
 assert.match(helper,/target\.dataset\.page\?\?target\.dataset\.screenTarget\?\?target\.dataset\.target/);
 assert.match(helper,/if\(destination&&!STATIONS\.includes\(destination\)\)/);
 assert.match(helper,/host\.addEventListener\("input",event=>event\.stopPropagation\(\)\)/);
 assert.match(helper,/suiteForm\.dispatchEvent\(new Event\("input"/);
 assert.match(helper,/form\.dispatchEvent\(new Event\("input"/);
 assert.match(helper,/root\.append\(style\)/);
 assert.doesNotMatch(helper,/host\.append\(style\)/);
});

test("Edition directe sur l ecran : réglages modifiables sans API fictive",()=>{
 const helper=read("college/admin/tablet-dnd-admin.js");
 for(const setting of ["task_group","task_pending_only","photo_seconds","cold_alarm","cold_delay","receipt_photo","staff_absences","report_day","report_week","report_month","stock_write"])
  assert.ok(helper.includes('"'+setting+'"'),setting);
 assert.match(helper,/data-inline-number/);
 assert.match(helper,/data-save-pages/);
 assert.match(helper,/data-save-probes/);
 assert.match(helper,/Il faut garder au moins une page de températures active/);
 assert.match(helper,/Maximum 6 sondes/);
 assert.match(helper,/— °C/);
 assert.match(helper,/ne sont pas modifiées|ne changent pas/);
});

test("Éditeur visuel uniquement dans Général, paramètres dédiés dans chaque page",()=>{
 const helper=read("college/admin/tablet-dnd-admin.js");
 const context={window:{}};
 vm.runInNewContext(helper,context);
 const root={prepend(){throw Error("L’éditeur ne doit pas s’ouvrir sur une page spécifique.");}};
 for(const view of ["A","B","C","Govee","Tasks","Menu","Planning","Reception","PMS","Stocks","devices"]){
  const refresh=context.window.KitchenTabletDnD.mount(root,{view});
  assert.equal(typeof refresh,"function",view);
  assert.doesNotThrow(()=>refresh(),view);
 }
 assert.match(helper,/if\(view!=="general"\)return \(\)=>\{\};/);
 const viewCode=read("college/admin/tablet-view-admin.js");
 assert.match(viewCode,/KitchenTabletDnD\?\.mount\(perPage/);
 assert.match(viewCode,/details\[data-tablet-page\]/);
 assert.match(viewCode,/detail\.hidden=general\|\|detail\.dataset\.tabletPage!==view/);
 assert.match(viewCode,/global\.hidden=!general/);
});
