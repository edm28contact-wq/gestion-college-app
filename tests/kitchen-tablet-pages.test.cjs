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
