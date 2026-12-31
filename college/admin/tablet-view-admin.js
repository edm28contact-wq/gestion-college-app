"use strict";
(function(){
 const pageNames={A:"MEATER A",B:"MEATER B",C:"MEATER C",Govee:"Chambres froides",Tasks:"Tâches",Menu:"Menus",Planning:"Planning",Reception:"Réceptions",PMS:"PMS",Stocks:"Stocks"};
 function configure(root,view,ctx){
  const {suitePages,suiteForm,suiteField,form,save,saveLine,perPage,pageGroups,find,e,getState,getSnapshot}=ctx;
  root.classList.add("tablet-admin-view");
  const deviceRow=find("[data-device-select]")?.closest(".actions");
  const suiteSection=suiteForm.parentElement,formChildren=Array.from(form.children),suiteChildren=Array.from(suiteForm.children);
  const global=document.createElement("section");
  global.className="tablet-page-group";
  global.innerHTML='<h3>Réglages généraux</h3><p class="muted">Navigation, page de départ, écran et alertes de toute la tablette.</p>';
  perPage.prepend(global);
  for(const [id] of suitePages){
   const row=suiteField("suite_"+id)?.closest(".actions");
   if(row)pageGroups.get(id)?.prepend(row);
   const desc=document.createElement("p");desc.className="muted";
   desc.textContent="Cochez pour afficher la page sur la tablette. Attribuez-lui un numéro d’ordre distinct et enregistrez ci-dessous.";
   pageGroups.get(id)?.prepend(desc);
  }
  const help={
   A:"Sondes de la première station MEATER. La répartition globale des douze sondes est modifiable plus bas.",
   B:"Sondes de la deuxième station MEATER. Déplacez une sonde entre les pages avec son sélecteur d’emplacement.",
   C:"Sondes de la troisième station MEATER. Vérifiez la présence réelle des sondes avant la mise en service.",
   Govee:"Réglez la sonnerie des chambres froides ici et sélectionnez les capteurs affichés plus bas.",
   Tasks:"Réglez le délai de la photo et la présentation. Les tâches et leurs responsables se gèrent dans Gestion cuisine.",
   Menu:"Saisissez les menus réellement prévus, leur date et les consignes associées.",
   Planning:"La prise en compte des absences influence le planning et les horaires du personnel.",
   Reception:"Décidez si une photographie est obligatoire pour valider chaque réception.",
   PMS:"Activez les rapports périodiques de traçabilité et consultez le plan de maîtrise sanitaire.",
   Stocks:"Sélectionnez le catalogue, les autorisations de sortie et les correspondances codes-barres."
  };
  for(const [id,message] of Object.entries(help)){
   const paragraph=document.createElement("p");paragraph.className="muted";paragraph.textContent=message;
   pageGroups.get(id)?.prepend(paragraph);
  }
  for(const [link,id] of [["cleaning","Tasks"],["paths","A"],["pms","PMS"],["staff","Planning"],["equipment","Govee"],["schedule","Govee"]]){
   const control=find('[data-suite-link="'+link+'"]');if(control)pageGroups.get(id)?.append(control);
  }
  for(const selector of ["[data-stock-info]","[data-stock-codes]"]){const el=find(selector);if(el)pageGroups.get("Stocks").append(el);}
  const linksHeading=Array.from(suiteForm.parentElement.querySelectorAll("h4")).find(x=>x.textContent.includes("Paramétrages métier associés"));
  if(linksHeading)linksHeading.hidden=true;
  const sectionHeading=suiteForm.parentElement.querySelector(".actions h3");
  if(sectionHeading&&view!=="devices")sectionHeading.textContent="Réglages avancés · "+(pageNames[view]||"Général");
  for(const name of ["suite_start","battery_low","clean_seconds"]){
   const control=suiteField(name),parent=control?.parentElement;
   if(parent)global.append(parent);
  }
  const screen=document.createElement("section");
  screen.className="tablet-screen-preview";
  screen.innerHTML='<div class="tablet-preview-head"><h3>Écran de la tablette</h3><span data-preview-status>Chargement…</span></div><div class="tablet-preview-frame" data-preview-content></div><p class="muted">Simulation basée sur la configuration enregistrée. Ce n’est pas une capture en direct. Les valeurs de température ne sont pas inventées.</p>';
  root.prepend(screen);
  let pageSelected="";
  function preview(){
   const state=getState(),target=find("[data-preview-content]");
   if(!state?.display){target.textContent="Configuration non disponible.";return;}
   const settings=state.display,advanced=settings.suite||{},pages=Array.isArray(advanced.pages)&&advanced.pages.length?advanced.pages:["A","B","C","Govee","Tasks"];
   if(!pages.includes(pageSelected))pageSelected=pages.includes(advanced.start)?advanced.start:pages.includes(settings.page)?settings.page:pages[0];
   const catalog=state.catalog||{},probes=Array.isArray(catalog.meater)?catalog.meater:[],rooms=Array.isArray(catalog.govee)?catalog.govee:[];
   let body="";
   if(["A","B","C"].includes(pageSelected)){
    const slots=settings.layout?.meater?.[pageSelected]||({A:[1,2,3,4],B:[5,6,7,8],C:[9,10,11,12]}[pageSelected]);
    body='<div class="tablet-preview-tiles">'+slots.map(slot=>{const p=probes.find(x=>x.slot===slot);return '<div class="tablet-preview-tile"><small>'+e(p?.label||"Sonde "+slot)+'</small><strong>— °C</strong><small>Valeur non reproduite</small></div>';}).join("")+'</div>';
   }else if(pageSelected==="Govee"){
    const selected=Array.isArray(settings.layout?.govee)?rooms.filter(x=>settings.layout.govee.includes(x.id)):rooms;
    body='<div class="tablet-preview-tiles">'+(selected.length?selected.map(room=>'<div class="tablet-preview-tile"><small>'+e(room.label||room.name||"Chambre froide")+'</small><strong>— °C</strong><small>Mesure non reproduite</small></div>').join(""):'<p>Aucune sonde Govee configurée.</p>')+'</div>';
   }else if(pageSelected==="Tasks"){
    const count=getSnapshot()?.tasks?.length||0;
    body='<div class="tablet-preview-simple"><strong>'+e(count)+' tâches affichables</strong><p>Validation avec PIN et photo</p></div>';
   }else body='<div class="tablet-preview-simple"><strong>'+e(pageNames[pageSelected]||pageSelected)+'</strong><p>Page activée. Les données métier ne sont pas reproduites.</p></div>';
   find("[data-preview-status]").textContent="Page signalée par l’appareil : "+(state.diagnostic?.page||"Non communiquée");
   target.innerHTML='<div class="tablet-preview-bar"><strong>Cours Chambertin · Cuisine</strong><span>'+e(state.device_name||"Tablette")+'</span></div><nav class="tablet-preview-nav">'+pages.map(id=>'<button type="button" class="'+(id===pageSelected?"active":"")+'" data-preview-page="'+e(id)+'">'+e(pageNames[id]||id)+'</button>').join("")+'</nav><div class="tablet-preview-body"><h4>'+e(pageNames[pageSelected]||pageSelected)+'</h4>'+body+'</div>';
  }
  screen.addEventListener("click",event=>{const button=event.target.closest("[data-preview-page]");if(button){pageSelected=button.dataset.previewPage;preview();}});
  const pagesMode=view!=="devices",general=view==="general",sensors=["A","B","C","Govee"].includes(view);
  for(const child of Array.from(root.children)){
   if(child===screen){child.hidden=pagesMode;continue;}
   if(child===form||child===suiteSection||child===deviceRow||child.tagName==="STYLE")continue;
   child.hidden=pagesMode;
   if(!pagesMode&&child.tagName==="H3"&&child.textContent.trim()==="Affichage et son")child.hidden=true;
  }
  form.hidden=!pagesMode||(!general&&!sensors);
  suiteSection.hidden=!pagesMode;
  if(pagesMode){
   for(const child of suiteChildren)child.hidden=child!==perPage&&child!==saveLine&&child!==find("[data-suite-status]");
   for(const detail of perPage.querySelectorAll("details[data-tablet-page]")){detail.hidden=general||detail.dataset.tabletPage!==view;detail.open=!detail.hidden;}
   global.hidden=!general;
   if(!general){
    const layoutTitle=formChildren.find(el=>el.tagName==="H4"&&el.textContent.includes("Sondes affichées"));
    let show=false;
    for(const child of formChildren){
     if(child===layoutTitle)show=true;
     child.hidden=!show&&child!==save.closest(".actions");
    }
   }else{
    const layoutTitle=formChildren.find(el=>el.tagName==="H4"&&el.textContent.includes("Sondes affichées"));
    let hide=false;
    for(const child of formChildren){
     if(child===layoutTitle)hide=true;
     if(hide&&child!==save.closest(".actions"))child.hidden=true;
    }
   }
  }
  const style=document.createElement("style");
  style.textContent='.tablet-admin-view [hidden]{display:none!important}.tablet-screen-preview{margin:0 0 22px;padding:15px;border:1px solid #d5e0e6;border-radius:12px;background:#f6fafb}.tablet-preview-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.tablet-preview-head h3{margin:0}.tablet-preview-head span{font-size:12px;color:#516174}.tablet-preview-frame{max-width:760px;aspect-ratio:16/10;overflow:auto;margin:12px auto;border:12px solid #263441;border-radius:18px;background:#eaf1f5}.tablet-preview-bar{background:#153b50;color:white;display:flex;justify-content:space-between;gap:10px;padding:10px 12px;font-size:12px}.tablet-preview-nav{display:flex;flex-wrap:wrap;gap:5px;padding:9px;background:#dce7ed}.tablet-preview-nav button{background:white;border:1px solid #b2c5d0;border-radius:6px;padding:6px 9px;font-size:12px;cursor:pointer}.tablet-preview-nav button.active{background:#145a70;color:white}.tablet-preview-body{padding:14px}.tablet-preview-body h4{margin:0 0 12px}.tablet-preview-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.tablet-preview-tile{background:white;border:1px solid #c9d8e0;border-radius:9px;padding:14px;display:grid;gap:7px}.tablet-preview-tile strong{font-size:23px}.tablet-preview-tile small{color:#596e79}.tablet-preview-simple{padding:20px;background:white;border-radius:9px}.tablet-page-group[hidden],.tablet-screen-preview[hidden]{display:none!important}.tablet-page-config label{display:block;margin:10px 0}.tablet-page-config input[type=checkbox]{width:auto;margin-right:6px}';
  root.append(style);
  return preview;
 }
 window.KitchenTabletView={configure};
})();
