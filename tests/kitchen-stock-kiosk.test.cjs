"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const base=path.join(__dirname,"../cuisine/stock-kiosk");
const source=fs.readFileSync(path.join(base,"kiosk.js"),"utf8");
const html=fs.readFileSync(path.join(base,"index.html"),"utf8");
const css=fs.readFileSync(path.join(base,"style.css"),"utf8");
function state(){
  const env={window:{}};
  vm.runInNewContext(source,env);
  return env.window.StockKioskCart;
}
test("Stock kiosk : un scan ajoute une unité et conserve un seul article par code",()=>{
 const cart=state();
 let draft={};
 for(let i=0;i<5;i++){
  const result=cart.scan(draft,"3012345678901");
  assert.equal(result.ok,true);
  draft=result.cart;
 }
 assert.equal(draft["3012345678901"].scans,5);
 assert.equal(draft["3012345678901"].quantity,5);
 assert.equal(Object.keys(draft).length,1);
 assert.equal(cart.count(draft),5);
 const next=cart.scan(draft,"QR:PRODUIT-2").cart;
 assert.equal(Object.keys(next).length,2);
 assert.equal(cart.count(next),6);
});
test("Stock kiosk : les + et - ajustent la quantité sans changer le nombre de scans",()=>{
 const store=state();
 const s=store.scan({},"3311223344").cart;
 const x=store.adjust(s,"3311223344",1);
 const y=store.adjust(x,"3311223344",-1);
 assert.equal(y["3311223344"].scans,1);
 assert.equal(y["3311223344"].quantity,1);
 const z=store.adjust(y,"3311223344",-1);
 assert.equal(store.adjust(z,"3311223344",-1)["3311223344"].quantity,0);
 assert.equal(s["3311223344"].quantity,1);
 assert.equal(store.adjust(s,"unknown",1),s);
});
test("Stock kiosk : invalid scans ignored and not included in the cart",()=>{
 const cart=state();
 for(const value of ["","  ","A","XY","\u0000ABC","\n123"]){
  const res=cart.scan({},value);
  assert.equal(res.ok,false,value);
  assert.equal(Object.keys(res.cart).length,0);
 }
 assert.equal(cart.scan({}," ABC-123 ").code,"ABC-123");
});
test("Stock kiosk : home, separate entry/exit baskets and no unsanctioned stock transactions",()=>{
 assert.match(html,/id="home"/);
 assert.match(html,/id="checkout" hidden/);
 assert.match(html,/data-mode="in"/);
 assert.match(html,/data-mode="out"/);
 assert.match(html,/id="homeButton"/);
 assert.match(source,/const carts=\{in:\{\},out:\{\}\}/);
 assert.match(source,/function showHome\(\)/);
 assert.match(source,/\$\("homeButton"\)\.addEventListener\("click",showHome\)/);
 assert.match(source,/const qty=count\(carts\[x\]\)/);
 assert.match(html,/id="saveCart" disabled/);
 assert.doesNotMatch(source,/fetch\(|record_stock_event|stockMove/);
});
test("Stock kiosk : keyboard-wedge scanner sends Enter, beep only on accepted scan, silence on invalid scan",()=>{
 assert.match(source,/addEventListener\("keydown",event=>\{/);
 assert.match(source,/if\(event\.key!=="Enter"\)return/);
 assert.match(source,/submitScan\(\$\("barcodeInput"\)\.value\)/);
 assert.match(source,/beep\(true\)/);
 assert.doesNotMatch(source,/beep\(false\)/);
 assert.match(source,/if\(!ok\)return;/);
 assert.match(source,/new Ctx\(\)/);
 assert.match(source,/activeAudio\.resume\(\)/);
 assert.match(source,/osc\.frequency\.value=frequency/);
 assert.match(source,/tones=\[\[1040,0,0\.135,0\.18\],\[2080,0,0\.115,0\.038\]\]/);
 assert.match(source,/\$\("toggleSound"\)\.textContent=sound/);
 assert.doesNotMatch(source,/\$\("soundState"\)/);
 assert.match(source,/root\.StockKioskCart\.scan\(carts\[mode\],raw\)/);
 assert.match(html,/id="testBeep"/);
 assert.match(html,/id="toggleSound"/);
 assert.match(css,/\.qty-control \.minus\{background:#c13b3b\}/);
 assert.match(css,/\.qty-control \.plus\{background:#168248\}/);
});
