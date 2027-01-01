"use strict";
(function(){
 const LABELS={A:"MEATER A",B:"MEATER B",C:"MEATER C",Govee:"Govee",Tasks:"Tâches",Menu:"Menus",Planning:"Planning",Reception:"Réceptions",PMS:"PMS",Stocks:"Stocks"};
 const STATIONS=["A","B","C"];
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function reorder(orders,from,to,after=false){
  if(!Array.isArray(orders)||from===to||!orders.includes(from)||!orders.includes(to))return orders.slice();
  const next=orders.filter(p=>p!==from);
  next.splice(next.indexOf(to)+(after?1:0),0,from);
  return next;
 }
 function distribute(assignment,slot,destination){
  if(!Number.isInteger(slot)||slot<1||slot>12||!([...STATIONS,""].includes(destination)))return {error:"Sonde ou page incorrecte."};
  const source=STATIONS.find(id=>(assignment[id]||[]).includes(slot))||"";
  if(source===destination)return {same:true,assignment};
  const next=Object.fromEntries(STATIONS.map(id=>[id,(assignment[id]||[]).filter(n=>n!==slot)]));
  if(destination&&next[destination].length>=6)return {error:"La page MEATER "+destination+" contient déjà 6 sondes."};
  if(destination)next[destination].push(slot);
  for(const id of STATIONS)next[id].sort((a,b)=>a-b);
  return {assignment:next};
 }
 function mount(root,{view,suitePages,suiteForm,suiteField,form,field,getState,getDirty}){
  if(view!=="general")return ()=>{};
  const host=document.createElement("section");
  host.className="tablet-dnd-editor";
  host.setAttribute("aria-label","Organisation visuelle de la tablette");
  root.prepend(host);
  let page=view!=="general"&&Object.hasOwn(LABELS,view)?view:"A",dragged=null,message="";
  function pages(){
   return suitePages.map(([id],i)=>({id,i,checked:!!suiteField("suite_"+id)?.checked,position:Number(suiteField("order_"+id)?.value)||i+1}))
    .filter(x=>x.checked).sort((a,b)=>a.position-b.position||a.i-b.i).map(x=>x.id);
  }
  function assigned(){
   const value={A:[],B:[],C:[]};
   for(let slot=1;slot<=12;slot++){
    const p=field("slot_"+slot)?.value;
    if(STATIONS.includes(p))value[p].push(slot);
   }
   return value;
  }
  function title(slot){
   const list=getState()?.catalog?.meater||[];
   const probe=list.find(p=>p.slot===slot);
   return probe?.label||("MEATER "+STATIONS[Math.floor((slot-1)/4)]+((slot-1)%4+1)+" · non associée");
  }
  function publishOrder(order){
   const all=suitePages.map(([id])=>id);
   let pos=0;
   for(const id of [...order,...all.filter(id=>!order.includes(id))]){
    const f=suiteField("order_"+id);
    if(f)f.value=String(++pos);
   }
   suiteForm.dispatchEvent(new Event("input",{bubbles:true}));
  }
  function swap(from,to,after=false){
   const order=pages(),next=reorder(order,from,to,after);
   if(order.join("|")===next.join("|"))return;
   publishOrder(next);
   page=from;message="Ordre modifié. Enregistrez les pages pour appliquer le changement.";
   render();
  }
  function relocate(slot,destination){
   const current=assigned(),result=distribute(current,slot,destination);
   if(result.error){message=result.error;render();return;}
   if(result.same){message="Cette sonde est déjà sur cette page.";render();return;}
   const input=field("slot_"+slot),custom=field("layout_custom");
   if(!input||!custom){message="Chargement des réglages des sondes en cours.";render();return;}
   custom.checked=true;
   input.value=destination;
   form.dispatchEvent(new Event("input",{bubbles:true}));
   let enabled=false;
   if(destination){
    const checkbox=suiteField("suite_"+destination);
    if(checkbox&&!checkbox.checked){
     checkbox.checked=true;enabled=true;publishOrder([...pages().filter(p=>p!==destination),destination]);
    }
   }
   page=destination||page;
   message=title(slot)+(destination?" déplacée vers "+LABELS[destination]:" masquée")+". "+(enabled?"Page activée. ":"")+"Enregistrez la disposition des sondes"+(enabled?" et les pages.":".");
   render();
  }
  function togglePage(id,enabled){
   const checkbox=suiteField("suite_"+id);
   if(!checkbox||checkbox.checked===enabled)return;
   const before=pages();
   if(!enabled&&["A","B","C","Govee"].includes(id)&&before.filter(p=>["A","B","C","Govee"].includes(p)).length===1){
    message="Il faut garder au moins une page de températures active.";render();return;
   }
   checkbox.checked=enabled;
   publishOrder(enabled?[...before,id]:before.filter(p=>p!==id));
   const start=suiteField("suite_start");
   if(!enabled&&start?.value===id){start.value="";suiteForm.dispatchEvent(new Event("input",{bubbles:true}));}
   page=enabled?id:(pages()[0]||"A");
   message=(enabled?"Page ajoutée : ":"Page masquée : ")+(LABELS[id]||id)+". Enregistrez l’ordre des pages.";
   render();
  }
  function render(){
   const state=getState(),dirty=getDirty?.()||{};
   if(!state?.display){host.innerHTML='<h3>Écran de la tablette · édition directe</h3><p class="muted">Chargement des réglages de la tablette sélectionnée…</p>';return;}
   const order=pages(),groups=assigned();
   if(!order.includes(page))page=order.includes(view)?view:(order[0]||"A");
   const label=id=>LABELS[id]||id;
   const tabs=order.map((id,i)=>'<div class="dnd-page '+(id===page?"selected":"")+'" draggable="true" data-page="'+id+'"><button type="button" class="dnd-preview-button" data-show-page="'+id+'" aria-pressed="'+(page===id)+'" title="Afficher '+esc(label(id))+'"><span class="dnd-grip" aria-hidden="true">⠿</span> '+esc(label(id))+'</button><button type="button" data-move-page="'+id+'" data-direction="-1" '+(i===0?"disabled":"")+' aria-label="Déplacer '+esc(label(id))+' à gauche">←</button><button type="button" data-move-page="'+id+'" data-direction="1" '+(i===order.length-1?"disabled":"")+' aria-label="Déplacer '+esc(label(id))+' à droite">→</button></div>').join("");
   const available=Array.from({length:12},(_,i)=>i+1).filter(slot=>!STATIONS.some(p=>groups[p].includes(slot)));
   const destinationSelect=slot=>'<select data-probe-destination="'+slot+'" aria-label="Déplacer '+esc(title(slot))+'"><option value="">Masquer</option>'+STATIONS.map(id=>'<option value="'+id+'"'+(groups[id].includes(slot)?" selected":"")+'>'+label(id)+'</option>').join("")+'</select>';
   const tile=slot=>'<div class="dnd-preview-tile" draggable="true" data-slot="'+slot+'"><small>⠿ Déplacer</small><strong>'+esc(title(slot))+'</strong><span class="dnd-value">— °C</span><label>Placer sur '+destinationSelect(slot)+'</label></div>';
   const check=(name,text)=>'<label class="dnd-inline"><input type="checkbox" data-inline="'+name+'"'+(suiteField(name)?.checked?" checked":"")+'>'+text+'</label>';
   const num=(name,text,min,max)=>'<label class="dnd-inline">'+text+' <input type="number" data-inline-number="'+name+'" min="'+min+'" max="'+max+'" value="'+esc(suiteField(name)?.value||min)+'"></label>';
   let body="";
   if(STATIONS.includes(page)){
    body='<div class="dnd-preview-tiles">'+(groups[page].length?groups[page].map(tile).join(""):'<p class="muted">Aucune sonde. Faites-en glisser une sur cette page.</p>')+'</div><label class="dnd-add">Ajouter une sonde <select data-add-slot aria-label="Ajouter une sonde sur '+label(page)+'"><option value="">Choisir parmi les sondes masquées</option>'+available.map(slot=>'<option value="'+slot+'">'+esc(title(slot))+'</option>').join("")+'</select></label>';
   }else if(page==="Tasks")body='<div class="dnd-screen-options"><strong>Affichage des tâches</strong>'+check("task_group","Regrouper par catégorie")+check("task_pending_only","Montrer les tâches à effectuer")+num("photo_seconds","Compte à rebours photo (s)",3,10)+'</div>';
   else if(page==="Govee")body='<div class="dnd-screen-options"><strong>Chambres froides</strong>'+check("cold_alarm","Sonnerie des chambres froides")+num("cold_delay","Durée avant sonnerie (s)",60,900)+'<p class="muted">La sélection précise des chambres est disponible dans les réglages Govee.</p></div>';
   else if(page==="Reception")body='<div class="dnd-screen-options"><strong>Réceptions</strong>'+check("receipt_photo","Photo obligatoire à la réception")+'</div>';
   else if(page==="Planning")body='<div class="dnd-screen-options"><strong>Planning</strong>'+check("staff_absences","Prendre en compte les absences")+'</div>';
   else if(page==="PMS")body='<div class="dnd-screen-options"><strong>Rapports sanitaires</strong>'+check("report_day","Quotidiens")+check("report_week","Hebdomadaires")+check("report_month","Mensuels")+'</div>';
   else if(page==="Stocks")body='<div class="dnd-screen-options"><strong>Gestion des stocks</strong>'+check("stock_write","Autoriser les sorties avec PIN")+'<p class="muted">Le catalogue est choisi dans les réglages Stocks.</p></div>';
   else body='<div class="dnd-screen-options"><strong>'+esc(label(page))+'</strong><p class="muted">Utilisez les réglages de cette page pour modifier son contenu.</p></div>';
   const inactive=suitePages.filter(([id])=>!order.includes(id)).map(([id])=>'<button type="button" class="dnd-inactive-page" data-enable-page="'+id+'">+ '+esc(label(id))+'</button>').join("");
   const probe=slot=>'<div class="dnd-probe" draggable="true" data-slot="'+slot+'"><span class="dnd-grip" aria-hidden="true">⠿</span><strong>'+esc(title(slot))+'</strong>'+destinationSelect(slot)+'</div>';
   const bucket=id=>{const values=id?groups[id]:available;return '<div class="dnd-bucket" data-target="'+id+'"><div class="dnd-bucket-head"><strong>'+(id?label(id):"Sondes masquées")+'</strong><span>'+values.length+(id?"/6":"")+'</span></div><div class="dnd-probe-items">'+(values.length?values.map(probe).join(""):'<p class="muted">Glissez une sonde ici</p>')+'</div></div>';};
   host.innerHTML='<div class="dnd-heading"><h3>Écran de la tablette · édition directe</h3><p class="muted">Glissez une page pour modifier l’ordre. Déposez une sonde directement sur l’onglet MEATER de destination. Cliquez sur les options pour les modifier.</p></div>'+
    '<div class="dnd-device'+(field("orientation")?.value==="portrait"?" portrait":"")+'"><div class="dnd-top"><strong>Cours Chambertin · Cuisine</strong><span>Mode modification · '+esc(state.device_name||"Tablette")+'</span></div><div class="dnd-pages" aria-label="Pages de la tablette">'+tabs+'</div><div class="dnd-screen" data-screen-target="'+page+'"><div class="dnd-screen-heading"><h4>'+esc(label(page))+'</h4><button type="button" data-toggle-page="'+page+'" title="Masquer cette page sur la tablette">Masquer cette page</button></div>'+body+'</div></div>'+
    '<div class="dnd-inactive-pages"><strong>Afficher une page masquée :</strong> '+(inactive||'<span class="muted">Toutes les pages sont actives</span>')+'</div>'+
    '<details class="dnd-probe-editor"><summary>Vue d’ensemble des sondes (facultatif)</summary><p class="muted">Autre moyen de déplacer les sondes entre les pages. Maximum 6 sondes par page.</p><div class="dnd-buckets">'+["A","B","C",""].map(bucket).join("")+'</div></details>'+
    '<p class="dnd-message" role="status">'+esc(message||"Prévisualisation : aucune modification appliquée à la tablette avant enregistrement.")+'</p>'+
    '<div class="dnd-saves"><button type="button" class="btn primary" data-save-pages '+(!dirty.advanced||dirty.pending?"disabled":"")+'>Enregistrer les pages'+(dirty.advanced?" *":"")+'</button><button type="button" class="btn primary" data-save-probes '+(!dirty.display||dirty.pending?"disabled":"")+'>Enregistrer les sondes'+(dirty.display?" *":"")+'</button></div>'+
    '<p class="muted">* Modifications non enregistrées. Les mesures et associations physiques des sondes ne changent pas.</p>';
  }
  host.addEventListener("click",event=>{
   const button=event.target.closest("button");if(!button)return;
   if(button.dataset.showPage){page=button.dataset.showPage;render();return;}
   if(button.dataset.enablePage){togglePage(button.dataset.enablePage,true);return;}
   if(button.dataset.togglePage){togglePage(button.dataset.togglePage,false);return;}
   if(button.dataset.movePage){
    const order=pages(),from=button.dataset.movePage,index=order.indexOf(from),target=order[index+Number(button.dataset.direction)];
    if(target)swap(from,target,Number(button.dataset.direction)>0);
    return;
   }
   if(button.hasAttribute("data-save-pages")){suiteForm.querySelector("[data-suite-save]")?.click();return;}
   if(button.hasAttribute("data-save-probes")){form.querySelector("[data-tablet-save]")?.click();return;}
  });
  host.addEventListener("input",event=>event.stopPropagation());
  host.addEventListener("change",event=>{
   const picker=event.target.closest("[data-probe-destination]");
   if(picker){relocate(Number(picker.dataset.probeDestination),picker.value);return;}
   const add=event.target.closest("[data-add-slot]");
   if(add){if(add.value)relocate(Number(add.value),page);return;}
   const option=event.target.closest("[data-inline],[data-inline-number]");
   if(option){
    const name=option.dataset.inline||option.dataset.inlineNumber,field=suiteField(name);
    if(!field)return;
    if(option.hasAttribute("data-inline"))field.checked=option.checked;
    else {
     const n=Number(option.value);
     if(!Number.isFinite(n)||n<Number(option.min)||n>Number(option.max)){
      message="Valeur invalide pour ce réglage.";render();return;
     }
     field.value=option.value;
    }
    message="Réglage modifié sur l’écran. Enregistrez les pages pour appliquer le changement.";
    suiteForm.dispatchEvent(new Event("input",{bubbles:true}));
    render();
   }
  });
  host.addEventListener("dragstart",event=>{
   const item=event.target.closest("[data-slot],[data-page]");
   if(!item)return;
   dragged=item.hasAttribute("data-slot")?{kind:"slot",slot:Number(item.dataset.slot)}:{kind:"page",id:item.dataset.page};
   if(event.dataTransfer){event.dataTransfer.setData("text/plain",JSON.stringify(dragged));event.dataTransfer.effectAllowed="move";}
   item.classList.add("dragging");
  });
  host.addEventListener("dragover",event=>{
   if(!dragged)return;
   const target=dragged.kind==="page"?event.target.closest("[data-page]"):event.target.closest("[data-page],[data-screen-target],[data-target]");
   if(!target)return;
   event.preventDefault();
   for(const node of host.querySelectorAll(".drop-hover"))if(node!==target)node.classList.remove("drop-hover");
   target.classList.add("drop-hover");
   if(event.dataTransfer)event.dataTransfer.dropEffect="move";
  });
  host.addEventListener("drop",event=>{
   if(!dragged)return;
   event.preventDefault();
   if(dragged.kind==="page"){
    const target=event.target.closest("[data-page]");
    if(target){
     const rect=target.getBoundingClientRect();
     const after=rect.width>0&&event.clientX>rect.left+rect.width/2;
     swap(dragged.id,target.dataset.page,after);
    }
   }else{
    const target=event.target.closest("[data-page],[data-screen-target],[data-target]");
    if(target){
     const destination=target.dataset.page??target.dataset.screenTarget??target.dataset.target;
     if(destination&&!STATIONS.includes(destination)){
      message="Déposez une sonde MEATER sur A, B ou C.";render();
     }else relocate(dragged.slot,destination);
    }
   }
   dragged=null;
   for(const node of host.querySelectorAll(".drop-hover"))node.classList.remove("drop-hover");
  });
  host.addEventListener("dragend",()=>{dragged=null;host.querySelectorAll(".dragging,.drop-hover").forEach(el=>el.classList.remove("dragging","drop-hover"));});
  const style=document.createElement("style");
  style.textContent='.tablet-dnd-editor{padding:18px;border:1px solid #d5e0e6;border-radius:16px;background:#f8fbfd;margin:0 0 22px}.dnd-heading h3{margin:0 0 6px;font-size:19px}.dnd-heading p{margin:0 0 14px}.dnd-device{border:10px solid #263746;border-radius:18px;overflow:hidden;background:#e8f0f5}.dnd-top{background:#164359;color:#fff;padding:11px 14px;display:flex;justify-content:space-between;font-size:12px;gap:12px}.dnd-pages{display:flex;flex-wrap:wrap;gap:7px;padding:12px;background:#dfeaf1}.dnd-page{display:flex;align-items:center;border:1px solid #b6cad6;border-radius:10px;background:white;cursor:grab}.dnd-page.selected{background:#e8f4fa;border:2px solid #2f86a6}.dnd-page button{border:0;background:transparent;min-height:43px;min-width:30px;cursor:pointer;color:#28566d;font-weight:700}.dnd-page button:disabled{opacity:.35;cursor:default}.dnd-preview-button{padding:9px!important}.dnd-screen{padding:17px;min-height:145px}.dnd-screen h4{margin:0 0 12px}.dnd-preview-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.dnd-preview-tile{background:white;border:1px solid #c5d6e0;border-radius:10px;padding:12px;display:grid;gap:8px;cursor:grab}.dnd-preview-tile strong{font-size:21px}.dnd-preview-tile small{color:#607989}.dnd-probe-editor{margin:18px 0}.dnd-probe-editor h4{margin:0 0 6px}.dnd-buckets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.dnd-bucket{background:#fff;border:2px dashed #b6cad5;border-radius:12px;padding:12px;min-height:130px}.dnd-bucket-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.dnd-probe-items{display:grid;gap:7px}.dnd-probe{padding:9px;border:1px solid #d9e3ea;border-radius:8px;background:#f9fbfc;display:flex;gap:9px;align-items:center;cursor:grab;flex-wrap:wrap}.dnd-probe strong{flex:1;min-width:100px;font-size:12px}.dnd-probe select{max-width:145px;min-width:100px}.dnd-grip{color:#7393a4;font-size:18px}.dnd-page.dragging,.dnd-probe.dragging,.dnd-preview-tile.dragging{opacity:.4}.dnd-message{padding:11px;background:#ebf4f9;border-radius:8px;color:#24536a;font-weight:700}.dnd-saves{display:flex;gap:10px;flex-wrap:wrap}.dnd-saves button{min-height:52px;font-weight:800;font-size:15px}.dnd-saves button:disabled{opacity:.5}.tablet-dnd-editor button:focus-visible,.tablet-dnd-editor select:focus-visible{outline:3px solid #3684a8;outline-offset:3px}@media(max-width:680px){.dnd-buckets{grid-template-columns:1fr}.tablet-dnd-editor{padding:12px}.dnd-top{font-size:10px}}';
  style.textContent+='.dnd-device{width:100%;margin:12px auto;max-width:920px;box-shadow:0 12px 32px #26374626}.dnd-device.portrait{max-width:490px}.dnd-device.portrait .dnd-pages{justify-content:center}.dnd-top{align-items:center;gap:12px}.dnd-top strong{font-size:13px}.dnd-pages{min-height:62px}.dnd-page{transition:border-color .15s,background .15s}.dnd-page.drop-hover,.dnd-bucket.drop-hover,.dnd-screen.drop-hover{outline:3px dashed #2888bc;outline-offset:-3px;background:#d9eef8}.dnd-page.selected{background:#d7edf7;border-color:#3885a8}.dnd-screen{min-height:260px;padding:18px}.dnd-screen-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}.dnd-screen-heading h4{margin:0;font-size:19px}.dnd-screen-heading button{border:1px solid #d6e0e7;background:white;color:#516679;padding:9px 13px;border-radius:8px;cursor:pointer;font-size:12px}.dnd-screen-heading button:hover{border-color:#b95959;color:#992f2f}.dnd-preview-tiles{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.dnd-preview-tile{min-height:150px;align-content:space-between;gap:11px}.dnd-preview-tile strong{font-size:14px;color:#294a61}.dnd-preview-tile .dnd-value{font-size:25px;font-weight:800}.dnd-preview-tile label{font-size:12px;color:#536b7d;display:grid;gap:5px}.dnd-preview-tile select{min-width:120px;min-height:38px;max-width:100%}.dnd-add{display:flex;flex-wrap:wrap;gap:9px;align-items:center;margin-top:16px;font-weight:750;color:#28566d}.dnd-add select{min-height:42px;max-width:100%}.dnd-screen-options{background:white;border:1px solid #d1dfe7;border-radius:12px;padding:16px;display:grid;gap:12px;max-width:620px}.dnd-screen-options>strong{font-size:18px}.dnd-inline{display:flex!important;align-items:center;gap:10px;font-size:14px!important;font-weight:650!important;margin:0!important}.dnd-inline input[type=checkbox]{width:22px;height:22px;accent-color:#216d8e;margin:0}.dnd-inline input[type=number]{width:100px;min-height:42px}.dnd-inactive-pages{display:flex;flex-wrap:wrap;align-items:center;gap:9px;margin:12px 0;padding:12px;background:#eef3f6;border-radius:10px;font-size:13px}.dnd-inactive-page{border:1px solid #acc8d6;background:#fff;color:#245a72;border-radius:8px;padding:10px 13px;min-height:42px;cursor:pointer;font-weight:750}.dnd-inactive-page:hover{background:#dceef6}.dnd-probe-editor{background:white;border:1px solid #d9e3ea;border-radius:12px;padding:14px;margin:15px 0}.dnd-probe-editor>summary{cursor:pointer;color:#28566d;font-weight:750;font-size:14px}.dnd-probe-editor[open]>summary{margin-bottom:12px}.dnd-probe-editor .dnd-buckets{margin-top:12px}.dnd-message{margin:14px 0}.dnd-saves button{min-height:58px}.dnd-grip{color:#607e8f}.dnd-preview-tile.dragging,.dnd-page.dragging{opacity:.5}.tablet-dnd-editor [data-slot],.tablet-dnd-editor [data-page]{touch-action:pan-y}@media(max-width:680px){.dnd-screen{padding:10px}.dnd-preview-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.dnd-preview-tile{padding:9px;min-width:0}.dnd-preview-tile select{min-width:0;width:100%}.dnd-page button{min-height:38px}.dnd-top{flex-wrap:wrap}}';
  root.append(style);
  render();
  return render;
 }
 window.KitchenTabletDnD={mount,reorder,distribute};
})();
