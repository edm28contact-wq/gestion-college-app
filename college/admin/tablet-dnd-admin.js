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
  if(!["general","A","B","C"].includes(view))return ()=>{};
  const host=document.createElement("section");
  host.className="tablet-dnd-editor";
  host.setAttribute("aria-label","Organisation visuelle de la tablette");
  root.prepend(host);
  let page=STATIONS.includes(view)?view:"A",dragged=null,message="";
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
   return probe?.label||("MEATER "+STATIONS[Math.floor((slot-1)/4)]+((slot-1)%4+1)+(list.length?" · non associée":""));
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
  function render(){
   const state=getState(),dirty=getDirty?.()||{};
   if(!state?.display){host.innerHTML='<h3>Organisation visuelle</h3><p class="muted">Chargement des réglages de cette tablette…</p>';return;}
   const order=pages(),groups=assigned();
   if(!order.includes(page))page=order[0]||"A";
   const tabs=order.map((id,i)=>'<div class="dnd-page '+(id===page?"selected":"")+'" draggable="true" data-page="'+id+'"><button type="button" class="dnd-preview-button" data-show-page="'+id+'" aria-pressed="'+(page===id)+'" title="Voir la page"><span aria-hidden="true">⠿</span> '+esc(LABELS[id]||id)+'</button><button type="button" data-move-page="'+id+'" data-direction="-1" '+(i===0?"disabled":"")+' aria-label="Déplacer '+esc(LABELS[id])+' à gauche">←</button><button type="button" data-move-page="'+id+'" data-direction="1" '+(i===order.length-1?"disabled":"")+' aria-label="Déplacer '+esc(LABELS[id])+' à droite">→</button></div>').join("");
   const probe=slot=>'<div class="dnd-probe" draggable="true" data-slot="'+slot+'"><span class="dnd-grip" aria-hidden="true">⠿</span><strong>'+esc(title(slot))+'</strong><select data-probe-destination="'+slot+'" aria-label="Déplacer '+esc(title(slot))+'"><option value="">Masquer</option>'+STATIONS.map(id=>'<option value="'+id+'"'+(groups[id].includes(slot)?" selected":"")+'>'+LABELS[id]+'</option>').join("")+'</select></div>';
   const available=Array.from({length:12},(_,i)=>i+1).filter(slot=>!STATIONS.some(p=>groups[p].includes(slot)));
   const bucket=id=>{
    const assignedSlots=id?groups[id]:available;
    return '<div class="dnd-bucket" data-target="'+id+'"><div class="dnd-bucket-head"><strong>'+(id?LABELS[id]:"Sondes masquées")+'</strong><span>'+assignedSlots.length+(id?"/6":"")+'</span></div><div class="dnd-probe-items">'+(assignedSlots.length?assignedSlots.map(probe).join(""):'<p class="muted">Déposez une sonde ici</p>')+'</div></div>';
   };
   const tile=id=>groups[id].map(slot=>'<div class="dnd-preview-tile" draggable="true" data-slot="'+slot+'"><small>'+esc(title(slot))+'</small><strong>— °C</strong><small>Valeur non reproduite</small></div>').join("")||'<p class="muted">Aucune sonde sur cette page.</p>';
   const displayed=STATIONS.includes(page)?'<div class="dnd-preview-tiles">'+tile(page)+'</div>':'<p class="muted">Cette page est active dans la navigation de la tablette.</p>';
   host.innerHTML='<div class="dnd-heading"><h3>Organisation visuelle · '+esc(state.device_name||"Tablette")+'</h3><p class="muted">Déplacez les pages dans la barre ci-dessous avec la souris, ou utilisez les flèches.</p></div><div class="dnd-device"><div class="dnd-top">Cours Chambertin · Cuisine <span>Simulation de configuration</span></div><div class="dnd-pages">'+tabs+'</div><div class="dnd-screen"><h4>'+esc(LABELS[page]||page)+'</h4>'+displayed+'</div></div><div class="dnd-probe-editor"><h4>Déplacer les sondes entre les pages MEATER</h4><p class="muted">Glissez les sondes dans les colonnes A, B ou C, ou utilisez leur menu déroulant. Maximum 6 sondes par page. Les sondes Govee ne sont pas concernées.</p><div class="dnd-buckets">'+["A","B","C",""].map(bucket).join("")+'</div></div><p class="dnd-message" role="status">'+esc(message||"Les changements ne sont appliqués qu’après enregistrement.")+'</p><div class="dnd-saves"><button type="button" class="btn primary" data-save-pages '+(!dirty.advanced||dirty.pending?"disabled":"")+'>Enregistrer l’ordre des pages'+(dirty.advanced?" *":"")+'</button><button type="button" class="btn primary" data-save-probes '+(!dirty.display||dirty.pending?"disabled":"")+'>Enregistrer les sondes'+(dirty.display?" *":"")+'</button></div><p class="muted">* Modifications non enregistrées. Déplacer une sonde ne modifie ni sa mesure ni son association physique.</p>';
  }
  host.addEventListener("click",event=>{
   const button=event.target.closest("button");if(!button)return;
   if(button.dataset.showPage){page=button.dataset.showPage;render();return;}
   if(button.dataset.movePage){
    const order=pages(),from=button.dataset.movePage,index=order.indexOf(from),target=order[index+Number(button.dataset.direction)];
    if(target)swap(from,target,Number(button.dataset.direction)>0);
    return;
   }
   if(button.hasAttribute("data-save-pages")){suiteForm.querySelector("[data-suite-save]")?.click();return;}
   if(button.hasAttribute("data-save-probes")){form.querySelector("[data-tablet-save]")?.click();return;}
  });
  host.addEventListener("change",event=>{
   const picker=event.target.closest("[data-probe-destination]");
   if(picker)relocate(Number(picker.dataset.probeDestination),picker.value);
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
   const target=dragged.kind==="page"?event.target.closest("[data-page]"):event.target.closest("[data-target]");
   if(!target)return;
   event.preventDefault();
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
    const target=event.target.closest("[data-target]");
    if(target)relocate(dragged.slot,target.dataset.target);
   }
   dragged=null;
  });
  host.addEventListener("dragend",()=>{dragged=null;host.querySelectorAll(".dragging").forEach(el=>el.classList.remove("dragging"));});
  const style=document.createElement("style");
  style.textContent='.tablet-dnd-editor{padding:18px;border:1px solid #d5e0e6;border-radius:16px;background:#f8fbfd;margin:0 0 22px}.dnd-heading h3{margin:0 0 6px;font-size:19px}.dnd-heading p{margin:0 0 14px}.dnd-device{border:10px solid #263746;border-radius:18px;overflow:hidden;background:#e8f0f5}.dnd-top{background:#164359;color:#fff;padding:11px 14px;display:flex;justify-content:space-between;font-size:12px;gap:12px}.dnd-pages{display:flex;flex-wrap:wrap;gap:7px;padding:12px;background:#dfeaf1}.dnd-page{display:flex;align-items:center;border:1px solid #b6cad6;border-radius:10px;background:white;cursor:grab}.dnd-page.selected{background:#e8f4fa;border:2px solid #2f86a6}.dnd-page button{border:0;background:transparent;min-height:43px;min-width:30px;cursor:pointer;color:#28566d;font-weight:700}.dnd-page button:disabled{opacity:.35;cursor:default}.dnd-preview-button{padding:9px!important}.dnd-screen{padding:17px;min-height:145px}.dnd-screen h4{margin:0 0 12px}.dnd-preview-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.dnd-preview-tile{background:white;border:1px solid #c5d6e0;border-radius:10px;padding:12px;display:grid;gap:8px;cursor:grab}.dnd-preview-tile strong{font-size:21px}.dnd-preview-tile small{color:#607989}.dnd-probe-editor{margin:18px 0}.dnd-probe-editor h4{margin:0 0 6px}.dnd-buckets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.dnd-bucket{background:#fff;border:2px dashed #b6cad5;border-radius:12px;padding:12px;min-height:130px}.dnd-bucket-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.dnd-probe-items{display:grid;gap:7px}.dnd-probe{padding:9px;border:1px solid #d9e3ea;border-radius:8px;background:#f9fbfc;display:flex;gap:9px;align-items:center;cursor:grab;flex-wrap:wrap}.dnd-probe strong{flex:1;min-width:100px;font-size:12px}.dnd-probe select{max-width:145px;min-width:100px}.dnd-grip{color:#7393a4;font-size:18px}.dnd-page.dragging,.dnd-probe.dragging,.dnd-preview-tile.dragging{opacity:.4}.dnd-message{padding:11px;background:#ebf4f9;border-radius:8px;color:#24536a;font-weight:700}.dnd-saves{display:flex;gap:10px;flex-wrap:wrap}.dnd-saves button{min-height:52px;font-weight:800;font-size:15px}.dnd-saves button:disabled{opacity:.5}.tablet-dnd-editor button:focus-visible,.tablet-dnd-editor select:focus-visible{outline:3px solid #3684a8;outline-offset:3px}@media(max-width:680px){.dnd-buckets{grid-template-columns:1fr}.tablet-dnd-editor{padding:12px}.dnd-top{font-size:10px}}';
  host.append(style);
  render();
  return render;
 }
 window.KitchenTabletDnD={mount,reorder,distribute};
})();
