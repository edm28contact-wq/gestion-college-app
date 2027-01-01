"use strict";
(function(root){
  function cleanCode(value){
    if(typeof value!=="string")return null;
    if(/[\u0000-\u001f\u007f]/.test(value))return null;
    const code=value.trim();
    return code.length>=3&&code.length<=400?code:null;
  }
  function count(cart){return Object.values(cart).reduce((s,x)=>s+x.quantity,0);}
  function scan(cart,raw){
    const code=cleanCode(raw);
    if(!code)return {ok:false,cart,reason:"Code illisible ou vide."};
    const old=cart[code];
    const next={...cart,[code]:{code,scans:(old?.scans||0)+1,quantity:(old?.quantity||0)+1}};
    return {ok:true,cart:next,code,quantity:next[code].quantity};
  }
  function adjust(cart,code,delta){
    if(!Object.prototype.hasOwnProperty.call(cart,code)||![-1,1].includes(delta))return cart;
    const current=cart[code],qty=Math.max(0,current.quantity+delta);
    return {...cart,[code]:{...current,quantity:qty}};
  }
  root.StockKioskCart={scan,adjust,count,cleanCode};
  if(typeof document==="undefined")return;
  const $=id=>document.getElementById(id);
  const escape=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const carts={in:{},out:{}};
  let mode=null,activeAudio=null,sound=true,status="",statusError=false;
  const modeName=x=>x==="in"?"Entrée":"Sortie";
  function audioContext(){
    const Ctx=window.AudioContext||window.webkitAudioContext;
    if(!Ctx)return null;
    if(!activeAudio)try{activeAudio=new Ctx();}catch{return null;}
    if(activeAudio.state==="suspended")activeAudio.resume().catch(()=>{});
    return activeAudio;
  }
  function beep(ok){
    if(!sound)return;
    const ctx=audioContext();
    if(!ctx||ctx.state==="closed")return;
    try{
      if(!ok)return;
      // Bip original de style caisse de supermarché, pas un extrait YouTube.
      const tones=[[1040,0,0.135,0.18],[2080,0,0.115,0.038]];
      tones.forEach(([frequency,offset,duration,volume])=>{
        const osc=ctx.createOscillator(),gain=ctx.createGain(),begin=ctx.currentTime+offset;
        osc.type="sine";osc.frequency.value=frequency;
        gain.gain.setValueAtTime(0.001,begin);
        gain.gain.exponentialRampToValueAtTime(volume,begin+0.006);
        gain.gain.exponentialRampToValueAtTime(0.001,begin+duration);
        osc.connect(gain);gain.connect(ctx.destination);
        osc.start(begin);osc.stop(begin+duration+0.01);
      });
    }catch{status="Son bloqué par le navigateur : utilisez « Tester le bip ».";statusError=true;}
  }
  function focusScanner(){
    if(!mode)return;
    $("barcodeInput").focus();
  }
  function showHome(){
    mode=null;status="";statusError=false;
    $("home").hidden=false;$("checkout").hidden=true;
    $("homeStatus").textContent="Les paniers non validés restent disponibles lorsque vous revenez à l’accueil.";
    ["in","out"].forEach(x=>{
      const qty=count(carts[x]);
      $(x+"Draft").textContent=qty?qty+" unité"+(qty>1?"s":"")+" en attente":"Nouveau panier";
    });
  }
  function chooseMode(next){
    if(next!=="in"&&next!=="out")return;
    audioContext(); // User click unlocks sound before a scanner keyboard wedge sends keys.
    mode=next;status="";statusError=false;
    $("home").hidden=true;$("checkout").hidden=false;
    $("modeLabel").textContent=modeName(mode)+" en stock";
    $("modeTag").textContent=modeName(mode);
    $("modeTag").dataset.mode=mode;
    render();
    focusScanner();
  }
  function render(){
    if(!mode)return;
    const entries=Object.values(carts[mode]);
    const total=count(carts[mode]);
    $("cartCount").textContent=total+" unité"+(total>1?"s":"");
    $("lineCount").textContent=entries.length+" référence"+(entries.length>1?"s":"");
    $("rows").innerHTML=entries.length?entries.map(x=>
      '<tr><td class="product"><strong>Code '+escape(x.code)+'</strong><small>Produit à associer au catalogue</small></td>'+
      '<td class="scan-count">'+x.scans+'</td><td><div class="qty-control">'+
      '<button class="minus" type="button" data-code="'+escape(x.code)+'" data-change="-1" aria-label="Retirer une unité du code '+escape(x.code)+'" '+(x.quantity===0?'disabled':'')+'>−</button>'+
      '<strong>'+x.quantity+'</strong><button class="plus" type="button" data-code="'+escape(x.code)+'" data-change="1" aria-label="Ajouter une unité au code '+escape(x.code)+'">+</button></div></td></tr>').join("")
      :'<tr><td colspan="3" class="empty">Scannez un code-barres ou un QR code pour commencer.</td></tr>';
    const msg=$("status");
    msg.textContent=status;
    msg.dataset.error=String(statusError);
    $("toggleSound").textContent=sound?"Bip activé":"Bip désactivé";
    $("toggleSound").setAttribute("aria-pressed",String(sound));
    $("clearCart").disabled=!entries.length;
    $("saveCart").disabled=true;
  }
  function submitScan(raw){
    if(!mode)return;
    const result=root.StockKioskCart.scan(carts[mode],raw);
    if(result.ok){
      carts[mode]=result.cart;
      status="Scan reçu : "+result.code+" · "+result.quantity+" unité(s) dans le panier.";
      statusError=false;
      beep(true);
    }else{
      status=result.reason;
      statusError=true;
    }
    $("barcodeInput").value="";
    render();
    focusScanner();
  }
  document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>chooseMode(b.dataset.mode)));
  $("homeButton").addEventListener("click",showHome);
  $("barcodeInput").addEventListener("keydown",event=>{
    if(event.key!=="Enter")return;
    event.preventDefault();
    submitScan($("barcodeInput").value);
  });
  $("scanButton").addEventListener("click",()=>submitScan($("barcodeInput").value));
  $("rows").addEventListener("click",event=>{
    const button=event.target.closest("[data-change]");
    if(!button||!mode)return;
    carts[mode]=root.StockKioskCart.adjust(carts[mode],button.dataset.code,Number(button.dataset.change));
    status="Quantité modifiée manuellement. Le nombre de scans est conservé.";
    statusError=false;render();focusScanner();
  });
  $("clearCart").addEventListener("click",()=>{
    if(!mode||!Object.keys(carts[mode]).length)return;
    if(!confirm("Vider le panier "+modeName(mode).toLowerCase()+" ? Tous les scans non validés seront effacés."))return;
    carts[mode]={};status="Panier vidé.";statusError=false;render();focusScanner();
  });
  $("toggleSound").addEventListener("click",()=>{
    sound=!sound;
    if(sound)audioContext();
    status=sound?"Bip activé pour les scans.":"Bip désactivé.";
    statusError=false;render();focusScanner();
  });
  $("testBeep").addEventListener("click",()=>{audioContext();beep(true);focusScanner();});
  showHome();
})(typeof window==="undefined"?{}:window);
