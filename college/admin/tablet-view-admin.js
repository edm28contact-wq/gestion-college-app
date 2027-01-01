"use strict";
(function(){
 const pageNames={A:"MEATER A",B:"MEATER B",C:"MEATER C",Govee:"Chambres froides",Tasks:"Tâches",Menu:"Menus",Planning:"Planning",Reception:"Réceptions",PMS:"PMS",Stocks:"Stocks"};
 function configure(root,view,ctx){
  const {suitePages,suiteForm,suiteField,form,save,saveLine,perPage,pageGroups,find,e,getState,getSnapshot}=ctx;
  root.classList.add("tablet-admin-view");
  const deviceRow=find("[data-device-select]")?.closest(".actions");
  const suiteSubmit=find("[data-suite-save]"),displaySubmit=find("[data-tablet-save]");
  if(suiteSubmit&&view!=="devices")suiteSubmit.textContent=view==="general"?"Enregistrer les paramètres généraux":"Enregistrer la page "+(pageNames[view]||view);
  if(displaySubmit&&view!=="devices")displaySubmit.textContent=view==="general"?"Enregistrer les réglages de l’écran":"Enregistrer l’affichage des sondes";
  const steps=document.createElement("div");
  steps.className="tablet-page-steps";
  steps.textContent=view==="general"?"Choisissez le mode d’affichage, la page de départ et les alertes, puis enregistrez.":"1. Activez la page   2. Réglez ses options   3. Enregistrez";
  perPage.prepend(steps);
  const savedNotice=document.createElement("p");
  savedNotice.className="tablet-save-indicator";
  savedNotice.setAttribute("role","status");
  savedNotice.textContent="Chargement des réglages…";
  perPage.prepend(savedNotice);
  const suiteSection=suiteForm.parentElement,formChildren=Array.from(form.children),suiteChildren=Array.from(suiteForm.children);
  saveLine.classList.add("tablet-save-actions");
  const displaySave=displaySubmit?.closest(".actions");
  if(displaySave)displaySave.classList.add("tablet-save-actions");
  if(["A","B","C","Govee"].includes(view)){
    const guidance=document.createElement("p");
    guidance.className="tablet-field-guidance";
    guidance.textContent="1. Configurez les sondes et enregistrez l’affichage. 2. Activez cette page et enregistrez sa configuration plus bas. Les autres pages de sondes peuvent être concernées par la répartition.";
    form.prepend(guidance);
  }
  const global=document.createElement("section");
  global.className="tablet-page-group";
  global.setAttribute("aria-label","Réglages communs");
  global.innerHTML='<h3>Réglages généraux</h3><p class="muted">Navigation, page de départ, écran et alertes de toute la tablette.</p>';
  perPage.prepend(global);
  const activationRefresh=[];
  for(const [id] of suitePages){
   const row=suiteField("suite_"+id)?.closest(".actions");
   if(row){
    row.classList.add("tablet-page-activation");
    const toggle=suiteField("suite_"+id),label=toggle?.closest("label");
    if(label?.lastChild?.nodeType===Node.TEXT_NODE)label.lastChild.textContent=" Afficher cette page";
    const note=document.createElement("strong");
    note.className="tablet-page-activation-status";
    row.append(note);
    const refresh=()=>{
     row.classList.toggle("is-active",!!toggle.checked);
     note.textContent=toggle.checked?"Page activée · enregistrer pour appliquer":"Page masquée · enregistrer pour appliquer";
    };
    toggle.addEventListener("change",refresh);
    activationRefresh.push(refresh);
    pageGroups.get(id)?.prepend(row);
   }
   const desc=document.createElement("p");desc.className="muted";
   desc.textContent="Activez la page ci-dessous, choisissez son ordre d’affichage, puis enregistrez. Les autres pages ne sont pas modifiées.";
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
  const refreshVisual=window.KitchenTabletDnD?.mount(perPage,{view,suitePages,suiteForm,suiteField,form,field:ctx.field,getState,getDirty:ctx.getDirty})||(()=>{});
  const screen=document.createElement("section");
  screen.className="tablet-screen-preview";
  screen.innerHTML='<div class="tablet-preview-head"><h3>Écran de la tablette</h3><span data-preview-status>Chargement…</span></div><div class="tablet-preview-frame" data-preview-content></div><p class="muted">Simulation basée sur la configuration enregistrée. Ce n’est pas une capture en direct. Les valeurs de température ne sont pas inventées.</p>';
  root.prepend(screen);
  // Les premières informations et l’écran occupent le haut de la page.
  const statusRow=find("[data-tablet-online]")?.closest(".actions");
  if(statusRow)root.insertBefore(statusRow,screen);
  if(deviceRow)root.insertBefore(deviceRow,statusRow||screen);
  const fleet=document.createElement("section");
  fleet.className="tablet-fleet";
  fleet.setAttribute("aria-label","Liste des tablettes du collège");
  fleet.innerHTML='<div class="tablet-fleet-header"><div><h3>Tablettes du collège</h3><p class="muted">Sélectionnez un appareil pour consulter son écran et ses réglages.</p></div><strong data-fleet-total></strong></div><div class="tablet-fleet-grid" data-fleet-devices aria-live="polite"></div><p class="muted">Pour connecter une nouvelle tablette : cliquez sur « Ajouter une tablette », donnez-lui un nom, puis générez son code de jumelage dans la fiche de cet appareil.</p>';
  if(deviceRow)root.insertBefore(fleet,deviceRow);else root.insertBefore(fleet,statusRow||screen);
  fleet.addEventListener("click",event=>{
   const button=event.target.closest("[data-device-card]");
   if(button)ctx.onSelectDevice?.(Number(button.dataset.deviceCard));
  });
  function renderFleet(){
   const list=ctx.getDevices?.()||[],selected=ctx.getSelectedDevice?.();
   const container=find("[data-fleet-devices]"),working=ctx.getDirty?.().pending===true;
   if(!list.length){container.innerHTML='<p class="muted">Chargement des appareils…</p>';find("[data-fleet-total]").textContent="";return;}
   const now=Date.now();
   const onlineCount=list.filter(d=>Date.parse(d.session_expires_at||"")>now&&Date.parse(d.last_seen_at||"")>now-50000).length;
   find("[data-fleet-total]").textContent=list.length+" tablette"+(list.length>1?"s":"")+" · "+onlineCount+" en ligne";
   container.innerHTML=list.map(d=>{
    const paired=Date.parse(d.session_expires_at||"")>now,seen=Date.parse(d.last_seen_at||""),online=paired&&seen>now-50000;
    const status=!paired?"À jumeler":online?"En ligne":"Hors ligne";
    const state=!paired?"unpaired":online?"online":"offline";
    const current=d.id===selected;
    const last=Number.isFinite(seen)?new Date(seen).toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}):"Jamais";
    return '<button type="button" class="tablet-fleet-card'+(current?" selected":"")+'" data-device-card="'+d.id+'" aria-pressed="'+current+'"'+(working?' disabled':'')+' aria-label="Gérer '+e(d.device_name||"Tablette "+d.id)+'"><span class="tablet-fleet-card-head"><strong>'+e(d.device_name||"Tablette "+d.id)+'</strong><span class="tablet-fleet-state" data-state="'+state+'">'+status+'</span></span><span class="tablet-fleet-meta">Tablette n° '+d.id+' · Dernier contact : '+e(last)+'</span><span class="tablet-fleet-action">'+(current?"Appareil sélectionné":"Gérer cette tablette")+'</span></button>';
   }).join("");
  }
  const quick=document.createElement("div");
  quick.className="tablet-device-shortcuts";
  quick.innerHTML='<button type="button" class="btn primary" data-open-pages>Configurer les pages</button><button type="button" class="btn secondary" data-preview-refresh>Actualiser les informations</button>';
  const actions=document.createElement("section");
  actions.className="tablet-primary-actions";
  actions.setAttribute("aria-label","Actions principales de la tablette");
  const actionsTitle=document.createElement("h3");actionsTitle.textContent="Actions rapides";
  actions.append(actionsTitle);
  const actionGrid=document.createElement("div");actionGrid.className="tablet-primary-grid";actions.append(actionGrid);
  const createAction=(button,title,description,kind)=>{
   if(!button)return;
   const cell=document.createElement("div");cell.className="tablet-primary-action";cell.dataset.kind=kind;
   button.classList.add("tablet-large-action");
   button.setAttribute("aria-description",description);
   cell.append(button);
   const detail=document.createElement("p");detail.className="muted";detail.textContent=description;cell.append(detail);
   actionGrid.append(cell);
   return button;
  };
  const addControl=find("[data-device-add]"),pairControl=find("[data-tablet-pair]"),alarmControl=find("[data-tablet-alarm]");
  createAction(addControl,"Ajouter","Enregistrer un nouvel appareil avant son jumelage.","add");
  createAction(pairControl,"Connecter","Créer un code à saisir sur la tablette sélectionnée.","pair");
  const setup=quick.querySelector("[data-open-pages]");
  createAction(setup,"Pages","Choisir les pages, les sondes et leur affichage.","settings");
  createAction(alarmControl,"Sonnerie","Activer ou désactiver les alarmes de cet appareil.","alarm");
  root.insertBefore(actions,screen);
  const actionStatus=find("[data-tablet-status]"),pairCode=find("[data-tablet-code]");
  if(actionStatus)actions.append(actionStatus);
  if(pairCode)actions.append(pairCode);
  function refreshActions(){
   const state=getState(),paired=state?.paired;
   if(pairControl)pairControl.textContent=paired?"Changer le jumelage":"Connecter la tablette";
   if(alarmControl)alarmControl.textContent=state?.alarm_enabled?"Sonnerie activée · Désactiver":"Activer la sonnerie";
  }
  const overview=document.createElement("div");
  overview.className="tablet-device-overview";
  overview.innerHTML='<div><small>Connexion</small><strong data-device-connection>En attente</strong></div><div><small>Dernier contact</small><strong data-device-last-seen>—</strong></div><div><small>Batterie</small><strong data-device-battery>—</strong></div><div><small>Pages actives</small><strong data-device-page-count>—</strong></div>';
  root.insertBefore(overview,screen);
  root.insertBefore(quick,screen.nextSibling);
  setup.addEventListener("click",()=>ctx.onSettings?.());
  quick.querySelector("[data-preview-refresh]").addEventListener("click",()=>root.tabletRefresh?.());
  let pageSelected="";
  function preview(){
   refreshVisual();
   renderFleet();
   refreshActions();
   for(const refresh of activationRefresh)refresh();
   const state=getState(),target=find("[data-preview-content]");
   if(!state?.display){
    target.textContent="Configuration non disponible.";
    find("[data-preview-status]").textContent="Aucune configuration reçue";
    savedNotice.textContent="Réglages indisponibles pour cette tablette.";
    return;
   }
   const settings=state.display,advanced=settings.suite||{},pages=Array.isArray(advanced.pages)&&advanced.pages.length?advanced.pages:["A","B","C","Govee","Tasks"];
   const changes=ctx.getDirty?.()||{};
   const last=state.last_seen_at?new Date(state.last_seen_at):null;
   const online=!!state.paired&&last&&Number.isFinite(last.getTime())&&Date.now()-last.getTime()<50000;
   const changesPending=changes.display||changes.advanced;
   const received=state.diagnostic?.settings_revision===state.settings_revision;
   savedNotice.textContent=changesPending?"Modifications non enregistrées":changes.pending?"Enregistrement ou actualisation en cours…":!state.paired?"Configuration enregistrée · tablette non jumelée":!online?"Configuration enregistrée · tablette hors ligne":received?"Configuration reçue par la tablette":"Configuration enregistrée · réception en attente";
   savedNotice.dataset.state=changesPending?"unsaved":received&&online?"ok":"pending";
   find("[data-device-connection]").textContent=state.paired?(online?"En ligne":"Hors ligne"):"Non jumelée";
   find("[data-device-last-seen]").textContent=last&&Number.isFinite(last.getTime())?last.toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}):"Aucun";
   const battery=state.diagnostic?.battery;
   find("[data-device-battery]").textContent=Number.isInteger(battery)&&battery>=0&&battery<=100?battery+" %":"Non communiquée";
   find("[data-device-page-count]").textContent=String(pages.length);
   const portrait=settings.orientation==="portrait";
   target.style.aspectRatio=portrait?"3 / 4":"16 / 10";
   target.style.maxWidth=portrait?"470px":"760px";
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
  // Les commandes de maintenance restent accessibles sans encombrer l’écran principal.
  function groupDetails(title,nodes,expanded=false){
   const list=nodes.filter(Boolean);if(!list.length)return;
   const details=document.createElement("details");details.className="tablet-device-details";details.open=expanded;
   const label=document.createElement("summary");label.textContent=title;details.append(label);
   for(const node of list)details.append(node);
   root.append(details);
  }
  function sectionNodes(text){
   const heading=Array.from(root.children).find(el=>el.tagName==="H3"&&el.textContent.includes(text));
   if(!heading)return [];
   const result=[];let current=heading;
   while(current&&current.tagName!=="STYLE"&&(!result.length||current.tagName!=="H3")){
    const next=current.nextElementSibling;result.push(current);current=next;
   }
   return result;
  }
  groupDetails("Connexion et dissociation avancées", [find("[data-tablet-revoke]")?.closest(".actions")]);
  groupDetails("Connexion RFID et badges", [find("[data-rfid-panel]")]);
  groupDetails("État technique et diagnostic", [find("[data-tablet-diagnostic]")]);
  const reports=find("[data-export-period]")?.closest("section");
  groupDetails("Rapports et photos archivés", [reports]);
  const test=find("[data-alarm-test]")?.closest(".actions");
  groupDetails("Test de la sonnerie", [test,test?.nextElementSibling,test?.nextElementSibling?.nextElementSibling]);
  groupDetails("Maintenance et sécurité du kiosque", sectionNodes("Maintenance du kiosque"));
  groupDetails("Alimentation, veille et vacances", sectionNodes("Allumage et extinction de l’écran"));
  const pagesMode=view!=="devices",general=view==="general",sensors=["A","B","C","Govee"].includes(view);
  for(const child of Array.from(root.children)){
   if(child===screen||child===overview||child===quick||child===fleet||child===actions){child.hidden=pagesMode;continue;}
   if(child===form||child===suiteSection||child===deviceRow||child.tagName==="STYLE")continue;
   child.hidden=pagesMode||child.tagName==="HR";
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
  style.textContent='.tablet-admin-view [hidden]{display:none!important}.tablet-page-steps{font-weight:750;font-size:14px;color:#24536a;background:#edf5fa;border-radius:10px;padding:13px 15px;margin-bottom:12px;line-height:1.55}.tablet-primary-actions{margin:16px 0 18px}.tablet-primary-actions h3{margin:0 0 12px}.tablet-primary-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.tablet-primary-action{border:1px solid #d5e0e6;border-radius:13px;background:#fff;padding:12px;display:grid;gap:8px;align-content:start}.tablet-primary-action[data-kind=pair]{background:#f1f8fb;border-color:#aacdde}.tablet-primary-action p{font-size:12px;line-height:1.45;margin:0 5px 4px}.tablet-admin-view .tablet-primary-action button.tablet-large-action{width:100%;min-height:64px;white-space:normal;font-size:16px;font-weight:800;line-height:1.3;padding:14px 18px;border-radius:10px;display:flex;justify-content:center;align-items:center;text-align:center}.tablet-primary-action button:focus-visible{outline:3px solid #3c88a5;outline-offset:3px}.tablet-primary-action button:disabled{opacity:.5;cursor:not-allowed}.tablet-primary-actions [data-tablet-code]{background:#f1f6fa;padding:14px 18px;border-radius:10px;border:1px solid #c8dce7;margin-top:12px}.tablet-admin-view .tablet-page-activation{border:2px solid #d4dfe8;background:#f5f8fa;border-radius:12px;padding:15px;display:flex;align-items:center;gap:15px;flex-wrap:wrap;margin:12px 0}.tablet-admin-view .tablet-page-activation.is-active{background:#edf8f4;border-color:#8ec5a6}.tablet-admin-view .tablet-page-activation>label:first-child{font-size:17px;font-weight:800;display:flex;align-items:center;gap:10px;cursor:pointer;margin:0}.tablet-admin-view .tablet-page-activation input[type=checkbox]{width:26px;height:26px;accent-color:#16794d;cursor:pointer;margin:0}.tablet-admin-view .tablet-page-activation input[type=number]{min-height:43px;min-width:85px}.tablet-admin-view .tablet-page-activation-status{color:#486376;font-size:12px}.tablet-admin-view .tablet-page-activation.is-active .tablet-page-activation-status{color:#216e4c}.tablet-admin-view .tablet-save-actions button.btn.primary{min-height:56px;font-size:16px;padding:12px 22px}.tablet-admin-view button.btn:not(.tablet-large-action){min-height:42px}@media(max-width:680px){.tablet-primary-grid{grid-template-columns:minmax(0,1fr)}.tablet-admin-view .tablet-primary-action button.tablet-large-action{min-height:58px}.tablet-admin-view .tablet-page-activation{align-items:flex-start}}.tablet-fleet{margin:0 0 18px}.tablet-fleet-header{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:12px}.tablet-fleet-header h3{margin:0 0 3px}.tablet-fleet-header p{margin:0}.tablet-fleet-header strong{font-size:13px;color:#516778}.tablet-fleet-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}.tablet-fleet-card{display:flex;flex-direction:column;gap:10px;text-align:left;padding:15px 16px;border:1px solid #d6e0e7;border-radius:12px;background:#fff;color:#2c4253;cursor:pointer;min-height:120px}.tablet-fleet-card:hover{background:#f5fafc;border-color:#8bb4ca}.tablet-fleet-card:disabled{opacity:.65;cursor:progress}.tablet-fleet-card:focus-visible{outline:3px solid #3783a8;outline-offset:3px}.tablet-fleet-card.selected{background:#eff7fa;border-color:#4b98b7;box-shadow:inset 3px 0 #156985}.tablet-fleet-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap}.tablet-fleet-card-head strong{font-size:15px}.tablet-fleet-state{font-size:11px;font-weight:800;padding:4px 8px;border-radius:999px;background:#f4f3ef;color:#85601e}.tablet-fleet-state[data-state=online]{background:#e8f4ec;color:#247149}.tablet-fleet-state[data-state=offline]{background:#f1f3f5;color:#5e6d7a}.tablet-fleet-meta{font-size:12px;color:#647786}.tablet-fleet-action{font-size:12px;font-weight:800;color:#195a78}.tablet-device-overview.tablet-admin-view .tablet-save-actions{position:sticky;bottom:0;z-index:5;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px;background:#fff;border-top:1px solid #dce5eb;box-shadow:0 -4px 12px #2034480c}.tablet-admin-view .tablet-field-guidance{padding:12px 14px;background:#eff7fa;color:#23566e;border-left:3px solid #4d9cbb;border-radius:8px;font-size:13px}.tablet-admin-view .tablet-page-config>h4{display:none}.tablet-admin-view .tablet-page-config>.muted{margin:0 0 12px}.tablet-admin-view details.tablet-page-group:not([hidden])>summary{display:none}.tablet-admin-view details.tablet-page-group:not([hidden]){padding:0;border:0;background:transparent;margin:0}.tablet-save-indicator{border:1px solid #d5e0e6;border-radius:9px;padding:12px 14px;background:#f2f7fa;color:#34546a;font-size:13px;font-weight:750}.tablet-save-indicator[data-state=unsaved]{background:#fff5e8;color:#8f540a;border-color:#e4c695}.tablet-save-indicator[data-state=ok]{background:#edf8f3;color:#216b4b;border-color:#b9d9c8}.tablet-device-overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0}.tablet-device-overview>div{background:#f5f8fa;border:1px solid #dfe7ed;border-radius:10px;padding:13px}.tablet-device-overview small{display:block;color:#647786;font-size:12px}.tablet-device-overview strong{display:block;margin-top:5px;font-size:15px;color:#213b4d}.tablet-device-shortcuts{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 20px}.tablet-device-details{border:1px solid #dce5eb;border-radius:12px;margin:12px 0;padding:13px 15px;background:#fff}.tablet-device-details>summary{cursor:pointer;font-size:15px;font-weight:750;color:#253f53;list-style-position:inside}.tablet-device-details[open]>summary{padding-bottom:12px;border-bottom:1px solid #ebeff3;margin-bottom:12px}.tablet-device-details .grid{margin-top:12px}@media(max-width:680px){.tablet-device-overview{grid-template-columns:repeat(2,minmax(0,1fr))}}.tablet-screen-preview{margin:0 0 22px;padding:15px;border:1px solid #d5e0e6;border-radius:12px;background:#f6fafb}.tablet-preview-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.tablet-preview-head h3{margin:0}.tablet-preview-head span{font-size:12px;color:#516174}.tablet-preview-frame{max-width:760px;aspect-ratio:16/10;overflow:auto;margin:12px auto;border:12px solid #263441;border-radius:18px;background:#eaf1f5}.tablet-preview-bar{background:#153b50;color:white;display:flex;justify-content:space-between;gap:10px;padding:10px 12px;font-size:12px}.tablet-preview-nav{display:flex;flex-wrap:wrap;gap:5px;padding:9px;background:#dce7ed}.tablet-preview-nav button{background:white;border:1px solid #b2c5d0;border-radius:6px;padding:6px 9px;font-size:12px;cursor:pointer}.tablet-preview-nav button.active{background:#145a70;color:white}.tablet-preview-body{padding:14px}.tablet-preview-body h4{margin:0 0 12px}.tablet-preview-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.tablet-preview-tile{background:white;border:1px solid #c9d8e0;border-radius:9px;padding:14px;display:grid;gap:7px}.tablet-preview-tile strong{font-size:23px}.tablet-preview-tile small{color:#596e79}.tablet-preview-simple{padding:20px;background:white;border-radius:9px}.tablet-page-group[hidden],.tablet-screen-preview[hidden]{display:none!important}.tablet-page-config label{display:block;margin:10px 0}.tablet-page-config input[type=checkbox]{width:auto;margin-right:6px}';
  root.append(style);
  return preview;
 }
 window.KitchenTabletView={configure};
})();
