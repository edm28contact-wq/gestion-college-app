"use strict";
(function(){
 const API="https://zreegtzfpwrjgdhhunxx.supabase.co/functions/v1/kitchen-api";
 const node=id=>document.getElementById(id);
 const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=v=>v?new Date(v).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"—";
 const t=v=>Number(v).toLocaleString("fr-FR",{maximumFractionDigits:2});
 let snapshot=null,busy=false,kitchenTab="overview",selectedColdRoom="",coldHistory=[],coldHistoryTotal=0,coldHistoryOffset=0,coldHistoryError="";
 const kitchenPages={
  cuisine:[["overview","Vue d’ensemble"],["records","Relevés et alertes"],["paths","Parcours remises en température"],["cleaning","Tâches et photos"]],
  cuisineSettings:[["govee","Connexion Govee"],["meater","Connexion MEATER"],["pms","Plan sanitaire · HACCP"],["schedule","Programmation des relevés"],["equipment","Équipements et valeurs"],["staff","Équipe de cuisine"]],
  tablets:[["tablet","Appareils et connexion"]],
  tabletPages:[["general","Général"],["A","MEATER A"],["B","MEATER B"],["C","MEATER C"],["Govee","Govee"],["Tasks","Tâches"],["Menu","Menus"],["Planning","Planning"],["Reception","Réceptions"],["PMS","PMS"],["Stocks","Stocks"]],
   tabletProfiles:[["staff","Profils salariés"],["rfid","Badges RFID"],["future","RFID à venir"]]
 };
 const selectedTabs={cuisine:"overview",cuisineSettings:"govee",tablets:"tablet",tabletPages:"general",tabletProfiles:"staff"};
 let loadEpoch=0,tabletSelectedDevice=1;
 try{
  const saved=Number(sessionStorage.getItem("college_kitchen_selected_device"));
  if(Number.isInteger(saved)&&saved>=1&&saved<=99)tabletSelectedDevice=saved;
 }catch{}
 function rememberTabletSelection(id){
  tabletSelectedDevice=id;
  try{sessionStorage.setItem("college_kitchen_selected_device",String(id));}catch{}
 }
 const currentKitchenPage=()=>typeof page!=="undefined"&&Object.hasOwn(kitchenPages,page)&&canPage(page)&&goveeSession()?page:null;
 function chooseKitchenTab(section,tab){
  if(kitchenPages[section]?.some(([key])=>key===tab))selectedTabs[section]=tab;
 }
 function openKitchenTab(section,tab){
  if(!canPage(section))return;
  chooseKitchenTab(section,tab);
  show(section);
 }
 async function api(action,method="GET",body,params={}){
   const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
   const r=await fetch(API+"?"+new URLSearchParams({action,...params}),{method,headers:{"content-type":"application/json","x-admin-session":token},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
   const j=await r.json().catch(()=>({error:"Réponse du service invalide"}));if(!r.ok)throw Error(j.error||"Service indisponible");return j;
 }
 function mountTabletAdmin(root,view="devices"){
   if(!root||root.tabletMounted)return;
   root.tabletMounted=true;
   const suitePages=[["A","MEATER A"],["B","MEATER B"],["C","MEATER C"],["Govee","Chambres froides"],["Tasks","Tâches"],["Menu","Menus du jour"],["Planning","Planning cuisine"],["Reception","Réceptions"],["PMS","Contrôles PMS"],["Stocks","Stocks / codes-barres"]];
   const suiteDefaults={pages:["A","B","C","Govee","Tasks"],start:null,photo_seconds:3,task_group:false,task_pending_only:false,cold_alarm:false,cold_delay:120,battery_low:20,clean_seconds:0,menus:[],stock_app:null,stock_write:false,barcodes:[],receipt_photo:false,staff_absences:false,report_periods:[]};
   root.innerHTML=`
    <div class="actions" style="justify-content:space-between"><h3>État de la tablette</h3><span data-tablet-online class="pill warning">Connexion…</span></div>
    <div class="actions"><label>Tablette <select data-device-select><option value="1">Tablette principale</option></select></label><button type="button" class="btn secondary" data-device-add>Ajouter une tablette</button><button type="button" class="btn secondary" data-device-rename>Renommer</button></div>
    <div data-tablet-diagnostic class="grid" aria-live="polite"></div>
    <div class="actions">
      <button type="button" class="btn primary" data-tablet-alarm disabled>Sonnerie</button>
      <button type="button" class="btn secondary" data-tablet-refresh disabled>Actualiser sur la tablette</button>
      <button type="button" class="btn secondary" data-tablet-pair disabled>Générer un code de jumelage</button>
      <button type="button" class="btn secondary" data-tablet-revoke disabled>Dissocier</button>
    </div>
    <p data-tablet-status class="muted" role="status"></p><div data-tablet-code style="font-size:20px;font-weight:700;word-break:break-word"></div>
    <hr style="border:0;border-top:1px solid #dce4ea;margin:20px 0">
    <section data-rfid-panel style="margin:18px 0">
      <h3>Lecteur RFID et accès aux profils</h3>
      <p class="muted">Les salariés sont informés que le badge enregistre un passage. Aucun badge aujourd’hui ne signifie pas absent. Conservation : 30 jours. Le PIN reste obligatoire pour les validations.</p>
      <p class="muted">Étiquettes NTAG216 alimentaires : le lecteur 2.5 lit les liens NFC existants, ouvre la fiche du produit dans Stocks et attend la quantité ainsi que le PIN Cuisine. Un scan ne modifie jamais le stock. Sélectionnez le catalogue « Sortie QR NFC - alimentaire » et autorisez les sorties dans les réglages ci-dessous.</p>
      <p data-rfid-status role="status">Chargement…</p>
      <div class="actions"><button type="button" class="btn secondary" data-rfid="refresh">Actualiser</button><button type="button" class="btn primary" data-rfid="pair">Générer une clé du lecteur</button><button type="button" class="btn secondary" data-rfid="revoke">Révoquer le lecteur</button></div>
      <p data-rfid-key style="overflow-wrap:anywhere;user-select:all"></p>
      <div class="actions"><select data-rfid-staff aria-label="Salarié à associer"></select><button type="button" class="btn primary" data-rfid="assign" disabled>Associer le dernier badge</button><button type="button" class="btn secondary" data-rfid="remove">Retirer les badges du salarié</button></div>
      <div data-rfid-roster></div><details><summary>Historique des passages (100 derniers)</summary><div data-rfid-events></div></details>
    </section>
    <hr style="border:0;border-top:1px solid #dce4ea;margin:20px 0">
    <h3>Affichage et son</h3>
    <form data-tablet-form>
      <div class="grid">
        <div><label>Navigation</label><select name="mode"><option value="swipe">Glissement manuel</option><option value="cycle">Défilement automatique</option><option value="fixed">Écran fixe</option></select></div>
        <div><label>Écran de départ / écran fixe</label><select name="page"><option value="A">MEATER A</option><option value="B">MEATER B</option><option value="C">MEATER C (si associée)</option><option value="Govee">Govee</option></select></div>
        <div><label>Durée entre les pages (secondes)</label><input name="cycle_seconds" type="number" min="10" max="120" step="1" required></div>
        <div><label>Orientation</label><select name="orientation"><option value="auto">Automatique</option><option value="landscape">Paysage</option><option value="portrait">Portrait</option></select></div>
        <div><label>Luminosité (0 = réglage système, 20–100 %)</label><input name="brightness" type="number" min="0" max="100" step="1" required></div>
        <div><label>Volume de la sonnerie (0 = réglage Android, 10–100 %)</label><input name="volume" type="number" min="0" max="100" step="1" required></div>
      </div>
      <div class="actions" style="margin-top:12px">
        <label><input name="show_empty" type="checkbox" style="width:auto"> Afficher les stations MEATER sans sonde associée</label>
        <label><input name="history" type="checkbox" style="width:auto"> Autoriser l’historique sur la tablette</label>
        <label><input name="tasks_enabled" type="checkbox" style="width:auto"> Afficher la page Tâches (PIN et photo obligatoires)</label>
      </div>
      <hr style="border:0;border-top:1px solid #dce4ea;margin:18px 0">
      <h4>Sondes affichées et taille des tuiles</h4>
      <label><input name="layout_custom" type="checkbox" style="width:auto"> Personnaliser les sondes par page</label>
      <div data-layout-editor hidden style="margin-top:10px">
        <p class="muted">Attribuez chaque sonde MEATER à une page (6 maximum) ou masquez-la. Les tuiles s’adaptent au nombre de sondes. Cette sélection ne supprime ni mesure, ni historique, ni association physique.</p>
        <div class="actions"><button type="button" class="btn secondary" data-layout-preset="4">4 MEATER par page</button><button type="button" class="btn secondary" data-layout-preset="6">6 MEATER par page</button></div>
        <div data-layout-counts class="actions" style="margin:12px 0"></div>
        <div class="grid" data-layout-meater></div>
        <h4 style="margin-top:18px">Page Govee</h4>
        <label><input name="govee_all" type="checkbox" style="width:auto"> Toutes les chambres froides (automatique)</label>
        <div data-layout-govee class="grid" style="margin-top:8px"></div>
        <p class="muted">Décochez « Toutes les chambres froides » pour choisir jusqu’à six tuiles. Aucune sélection masque cette page. La sonnerie continue à surveiller les MEATER, même masquées.</p>
      </div>
      <p data-layout-status class="muted" role="status"></p>
      <div class="actions" style="margin-top:14px"><button type="submit" class="btn primary" data-tablet-save disabled>Enregistrer et appliquer</button><button type="button" class="btn secondary" data-tablet-reset>Recharger les réglages</button></div>
    </form>
    <section style="margin-top:24px;padding:18px;border:1px solid #dce4ea;border-radius:12px">
      <div class="actions" style="justify-content:space-between"><h3>Programmation avancée de la borne</h3><span data-suite-compat class="pill warning">Version 2.3 requise</span></div>
      <form data-suite-form>
        <h4>Pages et ordre de navigation</h4>
        <p class="muted">Les pages sont activées et classées par numéro. Les stations sans sondes peuvent être masquées par les réglages ci-dessus. La page Tâches doit aussi être autorisée dans les réglages d’affichage.</p>
        <div class="grid">${suitePages.map(([id,label],i)=>'<div class="actions" style="align-items:center"><label><input type="checkbox" name="suite_'+id+'" style="width:auto"> '+label+'</label><label>Ordre <input type="number" name="order_'+id+'" min="1" max="10" value="'+(i+1)+'" style="width:65px"></label></div>').join("")}</div>
        <div class="grid"><div><label>Page de départ avancée</label><select name="suite_start"><option value="">Réglage d’affichage principal</option>${suitePages.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join("")}</select></div>
        <div><label>Compte à rebours photo (3–10 secondes)</label><input name="photo_seconds" type="number" min="3" max="10" required></div>
        <div><label><input name="task_group" type="checkbox" style="width:auto"> Regrouper les tâches par catégorie</label><label><input name="task_pending_only" type="checkbox" style="width:auto"> Afficher les tâches à faire par défaut</label></div>
        <div><label><input name="cold_alarm" type="checkbox" style="width:auto"> Sonnerie indépendante des chambres froides</label><label>Durée d’écart avant sonnerie (60–900 s)</label><input name="cold_delay" type="number" min="60" max="900" required></div>
        <div><label>Alerte batterie basse (5–50 %)</label><input name="battery_low" type="number" min="5" max="50" required></div>
        <div><label>Mode nettoyage de l’écran</label><select name="clean_seconds"><option value="0">Désactivé</option><option value="15">15 secondes</option><option value="30">30 secondes</option><option value="45">45 secondes</option><option value="60">60 secondes</option></select></div></div>
        <h4>Stocks, preuves et planning</h4>
        <div class="grid"><div><label>Application de stock existante</label><select name="stock_app"><option value="">Aucune</option></select><p class="muted" data-stock-info></p><label><input name="stock_write" type="checkbox" style="width:auto"> Autoriser les sorties de stock avec PIN Cuisine</label></div>
        <div><label><input name="receipt_photo" type="checkbox" style="width:auto"> Photo obligatoire à chaque réception sur la tablette</label><label><input name="staff_absences" type="checkbox" style="width:auto"> Prendre en compte les absences saisies (planning et mode horaires du personnel)</label></div></div>
        <label>Correspondances codes-barres (une ligne CODE=référence produit) – jusqu'à 500</label><textarea name="barcodes" rows="4" placeholder="1234567890123=CODE-PRODUIT"></textarea><p class="muted" data-stock-codes></p>
        <h4>Rapports automatiques sur les périodes terminées</h4><div class="actions"><label><input type="checkbox" name="report_day" style="width:auto"> Quotidien</label><label><input type="checkbox" name="report_week" style="width:auto"> Hebdomadaire</label><label><input type="checkbox" name="report_month" style="width:auto"> Mensuel</label></div>
        <h4>Menus et consignes datés</h4><p class="muted">Saisissez les menus réellement prévus. La tablette présente la date du jour et les menus à venir. Aucun seuil sanitaire n’est modifié.</p>
        <div data-suite-menus></div><button type="button" class="btn secondary" data-suite-add-menu>Ajouter une date</button>
        <p data-suite-status class="muted" role="status"></p>
        <div class="actions"><button type="submit" class="btn primary" data-suite-save disabled>Enregistrer la programmation avancée</button><button type="button" class="btn secondary" data-suite-reset>Recharger</button></div>
      </form>
      <h4>Paramétrages métier associés</h4>
      <div class="actions"><button type="button" class="btn secondary" data-suite-link="cleaning">Tâches, attribution et photos</button><button type="button" class="btn secondary" data-suite-link="pms">Réceptions et plan sanitaire</button><button type="button" class="btn secondary" data-suite-link="staff">Équipe et horaires</button><button type="button" class="btn secondary" data-suite-link="equipment">Équipements et seuils</button><button type="button" class="btn secondary" data-suite-link="schedule">Fréquence des relevés</button><button type="button" class="btn secondary" data-suite-link="paths">Parcours MEATER</button></div>
    </section>
    <section class="card" style="margin-top:18px"><h3>Rapports PDF archivés</h3><div class="actions"><button type="button" class="btn secondary" data-export-period="day">Générer le dernier jour</button><button type="button" class="btn secondary" data-export-period="week">Dernière semaine</button><button type="button" class="btn secondary" data-export-period="month">Dernier mois</button><button type="button" class="btn secondary" data-reports-reload>Actualiser rapports et photos</button></div><p data-reports-status class="muted"></p><div data-report-list></div><h3>Photos de réception et de contrôle</h3><div data-photo-list></div></section>
    <div class="actions" style="margin-top:12px"><button type="button" class="btn secondary" data-alarm-test disabled>Tester la sonnerie (3 s)</button><span data-alarm-test-status class="muted" role="status"></span></div>
    <p class="muted">Enregistrez le volume avant le test. Un essai manuel peut sonner même si la sonnerie de production est désactivée.</p>
    <p class="muted">Les réglages à distance nécessitent la version 1.5 ou ultérieure. La maintenance à distance nécessite la version 1.8. Le mot de passe local reste protégé. La cible technique MEATER reste fixée à 65 °C.</p>
    <hr style="border:0;border-top:1px solid #dce4ea;margin:20px 0">
    <h3>Maintenance du kiosque</h3>
    <div class="actions"><button type="button" class="btn secondary" data-command="maintenance30" disabled>Maintenance 30 min</button><button type="button" class="btn secondary" data-command="maintenance" disabled>Maintenance jusqu’à réactivation</button><button type="button" class="btn primary" data-command="lock" disabled>Réactiver le kiosque</button></div>
    <p class="muted">Vérifiez que la tablette est en ligne. La réactivation est aussi recherchée en arrière-plan pendant la maintenance, sous réserve de connexion Wi-Fi ; le retour peut prendre plusieurs minutes si Android est en veille.</p>
    <div class="actions"><label>Historique <select data-history-page><option value="A">MEATER A</option><option value="B">MEATER B</option><option value="C">MEATER C</option><option value="Govee">Govee</option></select></label><label>Période <select data-history-period><option value="day">Jour</option><option value="week">Semaine</option><option value="month">Mois</option></select></label><button type="button" class="btn secondary" data-command="history" disabled>Afficher sur la tablette</button></div>
    <p data-command-status class="muted" role="status"></p>
    <hr style="border:0;border-top:1px solid #dce4ea;margin:20px 0">
    <h3>Allumage et extinction de l’écran</h3>
    <p class="muted">La tablette reste alimentée. Une fois son écran éteint, les commandes en ligne et la sonnerie locale peuvent ne plus fonctionner jusqu’au réveil. Le réveil programmé est conservé sur la tablette. Testez-le d’abord sur place (version 1.6).</p>
    <form data-tablet-power>
      <div class="grid">
        <div><label>Mode de fonctionnement</label><select name="power_mode"><option value="on">Écran toujours allumé</option><option value="schedule">Programmation hebdomadaire personnalisée</option><option value="staff">Personnel de cantine + vacances scolaires</option><option value="standby">Éteindre temporairement l’écran</option></select></div>
        <div><label>Extinction temporaire (minutes)</label><select name="minutes"><option value="15">15 minutes (test)</option><option value="30">30 minutes</option><option value="60" selected>1 heure</option><option value="120">2 heures</option></select></div>
      </div>
      <div data-power-manual style="margin-top:12px">
        <h4>Horaires personnalisés · Europe/Paris</h4>
        ${["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"].map((day,i)=>'<div class="actions" style="align-items:center;margin:8px 0"><label style="min-width:120px"><input type="checkbox" name="enabled_'+i+'" style="width:auto"> '+day+'</label><label>Allumage <input type="time" name="start_'+i+'" value="07:30"></label><label>Extinction <input type="time" name="end_'+i+'" value="16:30"></label></div>').join("")}
      </div>
      <div data-power-staff style="margin-top:12px"></div>
      <div class="actions" style="margin-top:14px"><button type="submit" class="btn primary" data-power-save disabled>Appliquer la programmation</button><button type="button" class="btn secondary" data-power-wake disabled>Allumer / rester allumée</button><button type="button" class="btn secondary" data-power-sleep disabled>Éteindre maintenant</button></div><div class="actions" style="margin-top:8px"><button type="button" class="btn secondary" data-power-test disabled>Test extinction + réveil (2 min)</button><button type="button" class="btn secondary" data-power-wake-test disabled>Tester écran allumé</button></div><p class="muted">Le test temporaire conserve les horaires enregistrés, mais laisse l’écran allumé après le réveil. Réactivez ensuite le mode hebdomadaire ou personnel.</p>
      <p data-power-status class="muted" role="status"></p>
    </form>
    <p class="muted">Le mode personnel utilise les horaires hebdomadaires des salariés rattachés à l’équipe de cuisine, du premier début au dernier départ chaque jour. Les vacances sont exclues, sauf les journées de travail déclarées et validées lorsque la page Planning est activée. Activez le réglage Absences pour déduire les absences individuelles. Si les horaires manquent, l’écran reste allumé.</p>
    <h4>Vacances scolaires · Zone C</h4>
    <p class="muted">Dates officielles jusqu’à juillet 2028. Modifiez une ligne si le collège a un calendrier particulier. Format : début inclus, date de reprise exclue (AAAA-MM-JJ, AAAA-MM-JJ). La modification affecte uniquement la tablette, pas les salaires.</p>
    <textarea data-vacations rows="7" style="width:100%;font-family:monospace" aria-label="Dates de vacances scolaires"></textarea>
    <div class="actions"><button type="button" class="btn primary" data-vacation-save disabled>Enregistrer les vacances</button><button type="button" class="btn secondary" data-vacation-reset disabled>Rétablir les dates officielles</button></div>
    <h4>Jours travaillés pendant les vacances</h4>
    <p class="muted">Les agents déclarent leurs horaires depuis la page Planning avant la période, sans PIN. L’identité est déclarative : vérifiez-la avant validation. Les déclarations validées déterminent les réveils en mode personnel, indépendamment de la paie.</p>
    <button class="btn secondary" type="button" data-holiday-reload>Actualiser les déclarations</button>
    <p class="muted" data-holiday-status role="status"></p><div data-holiday-list></div>`;
   const find=selector=>root.querySelector(selector);
   const alarm=find("[data-tablet-alarm]"),pair=find("[data-tablet-pair]"),revoke=find("[data-tablet-revoke]"),refresh=find("[data-tablet-refresh]"),
     status=find("[data-tablet-status]"),code=find("[data-tablet-code]"),online=find("[data-tablet-online]"),diag=find("[data-tablet-diagnostic]"),
     form=find("[data-tablet-form]"),save=find("[data-tablet-save]");
   const alarmTest=find("[data-alarm-test]"),powerTest=find("[data-power-test]"),powerWakeTest=find("[data-power-wake-test]");
   const powerForm=find("[data-tablet-power]"),powerField=name=>powerForm.elements.namedItem(name),powerSave=find("[data-power-save]"),powerWake=find("[data-power-wake]"),powerSleep=find("[data-power-sleep]");
   const days=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
   const minuteText=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
   const minuteValue=s=>/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;
   const owner=goveeSession();let state=null,pending=false,dirty=false,editRevision=0,feedback="",powerDirty=false,powerRevision=0,vacationDirty=false;
   const valid=()=>root.isConnected&&owner===goveeSession();
   const field=name=>form.elements.namedItem(name);
   const suiteForm=find("[data-suite-form]"),suiteField=name=>suiteForm.elements.namedItem(name),suiteSave=find("[data-suite-save]"),suiteMenus=find("[data-suite-menus]");
   let suiteDirty=false,suiteRevision=0,deviceId=tabletSelectedDevice,devices=[],stockApps=[],stockProducts=[],stockLoad=0;
   // Les reglages sont deplaces dans le meme formulaire : aucun nouveau format de donnees.
   const perPage=document.createElement("section");
   perPage.className="tablet-page-config";
   perPage.innerHTML='<h4>Configuration de cette rubrique</h4><p class="muted">Les réglages sont regroupés par écran. Cliquez sur Enregistrer après modification, puis vérifiez leur application sur la tablette.</p>';
   const pageGroups=new Map();
   for(const [id,label] of suitePages){
    const details=document.createElement("details");
    details.className="tablet-page-group";details.dataset.tabletPage=id;
    details.innerHTML='<summary>'+e(label)+'</summary><div class="tablet-page-fields"></div>';
    perPage.append(details);
    pageGroups.set(id,details.querySelector(".tablet-page-fields"));
   }
   const groupField=(pageId,name)=>{
    const control=suiteField(name);if(!control)return;
    const label=control.closest("label");
    if(label){pageGroups.get(pageId).append(label);return;}
    const fieldBox=document.createElement("div");
    const sibling=control.previousElementSibling;
    if(sibling?.tagName==="LABEL")fieldBox.append(sibling);
    fieldBox.append(control);
    pageGroups.get(pageId).append(fieldBox);
   };
   for(const name of ["cold_alarm","cold_delay"])groupField("Govee",name);
   for(const name of ["photo_seconds","task_group","task_pending_only"])groupField("Tasks",name);
   groupField("Planning","staff_absences");
   groupField("Reception","receipt_photo");
   for(const name of ["report_day","report_week","report_month"])groupField("PMS",name);
   for(const name of ["stock_app","stock_write","barcodes"])groupField("Stocks",name);
   pageGroups.get("Menu").append(find("[data-suite-menus]"),find("[data-suite-add-menu]"));
   for(const id of ["A","B","C"]){
    const note=document.createElement("p");note.className="muted";
    note.textContent="Le choix et la taille des sondes de cette page se reglent dans « Sondes affichees et taille des tuiles » du formulaire Affichage et son.";
    pageGroups.get(id).append(note);
   }
   const saveLine=suiteSave.closest(".actions");
   suiteForm.insertBefore(perPage,saveLine);
   if(view!=="devices"&&view!=="general"&&perPage.querySelector(`[data-tablet-page="${view}"]`))perPage.querySelector(`[data-tablet-page="${view}"]`).open=true;
   const pageStyle=document.createElement("style");
   pageStyle.textContent=".tablet-page-config{margin:20px 0}.tablet-page-group{border:1px solid #d5e0e6;border-radius:10px;padding:12px 15px;margin:9px 0;background:#f9fbfc}.tablet-page-group summary{cursor:pointer;font-size:15px;font-weight:750;color:#253b4c}.tablet-page-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:15px 0 4px}.tablet-page-fields label{min-width:0}.tablet-page-fields textarea{width:100%}";
   root.append(pageStyle);
   const drawTabletPreview=window.KitchenTabletView.configure(root,view,{suitePages,suiteForm,suiteField,form,save,saveLine,perPage,pageGroups,find,e,getState:()=>state,getSnapshot:()=>snapshot,getDirty:()=>({display:dirty,advanced:suiteDirty,pending}),field,getDevices:()=>devices,getSelectedDevice:()=>deviceId,onSelectDevice:id=>selectTablet(id),onSettings:()=>show("tabletPages")});
   const deviceSelect=find("[data-device-select]");
   let rfidCandidate=null,rfidBusy=false,rfidRead=0;
   async function loadRFID(){
     const id=deviceId,request=++rfidRead;
     try{
       const d=await api("rfid-admin","GET",undefined,{device:String(id)});
       if(!valid()||id!==deviceId||request!==rfidRead)return;
       const r=d.reader,online=r?.active&&Date.now()-Date.parse(r.last_seen_at)<90000;
       rfidCandidate=r?.candidate_event||null;
       find("[data-rfid-status]").textContent=(r?.active?(online?"Lecteur connecté":"Lecteur configuré · hors ligne"):"Lecteur non jumelé")+(rfidCandidate?" · Badge détecté : choisissez le salarié puis associez.":"");
       const sel=find("[data-rfid-staff]"),previous=sel.value;
       sel.innerHTML='<option value="">Choisir un salarié</option>'+d.staff.map(v=>'<option value="'+e(v.id)+'">'+e(v.name)+'</option>').join("");
       sel.value=previous;find('[data-rfid="assign"]').disabled=!rfidCandidate;
       find("[data-rfid-roster]").innerHTML=d.staff.map(v=>'<p><strong>'+e(v.name)+'</strong> · '+(v.seen_today?"Badge vu aujourd’hui":"Aucun badge aujourd’hui")+' · '+v.badges+' badge(s)'+(v.last_seen?' · '+e(when(v.last_seen)):'')+'</p>').join("");
       find("[data-rfid-events]").innerHTML=d.events.map(v=>'<p>'+e(when(v.observed_at))+' · '+e(v.name)+'</p>').join("")||"Aucun passage enregistré.";
     }catch(err){if(valid()&&id===deviceId&&request===rfidRead)find("[data-rfid-status]").textContent=err.message;}
   }
   find("[data-rfid-panel]").addEventListener("click",async ev=>{
     const op=ev.target?.dataset?.rfid;if(!op||rfidBusy)return;
     if(op==="refresh"){await loadRFID();return;}
     const id=deviceId,staff_id=find("[data-rfid-staff]").value;
     if((op==="assign"||op==="remove")&&!staff_id){alert("Choisissez un salarié.");return;}
     if(op==="assign"&&!rfidCandidate)return;
     if(op==="pair"&&!confirm("Créer une clé ? L’ancienne clé du lecteur sera immédiatement révoquée."))return;
     if(op==="revoke"&&!confirm("Révoquer le lecteur RFID ?"))return;
     if(op==="remove"&&!confirm("Retirer tous les badges de ce salarié ?"))return;
     rfidBusy=true;
     try{
       const d=await api("rfid-admin","POST",{operation:op,staff_id,event_id:rfidCandidate},{device:String(id)});
       if(!valid()||deviceId!==id)return;
       find("[data-rfid-key]").textContent=d.key?"Clé à saisir dans le configurateur USB (affichée une seule fois) : "+d.key:"";
       await loadRFID();
     }catch(err){if(valid()&&deviceId===id)find("[data-rfid-status]").textContent=err.message;}finally{rfidBusy=false;}
   });

   let holidayLoad=0;
   async function loadHoliday(){
     const n=++holidayLoad,id=deviceId;const box=find("[data-holiday-list]"),msg=find("[data-holiday-status]");
     try{
       const data=await api("tablet-holiday-admin","GET",undefined,{device:String(id)});if(n!==holidayLoad||!valid()||id!==deviceId)return;
       const next=data.next,all=data.declarations||[],staff=data.staff||[];
       msg.textContent=next?"Prochaine période : "+next[0]+" – reprise "+next[1]:"Aucune période à déclarer dans les 100 prochains jours.";
       const missing=next?staff.filter(a=>!all.some(r=>r.staff_id===a.id&&r.period_start===next[0]&&r.period_end===next[1])):[];
       box.innerHTML=(missing.length?'<p><strong>Déclarations manquantes : '+missing.length+'</strong> · '+missing.map(a=>e(a.name)).join(", ")+'</p>':next?'<p>Tous les agents ont renseigné cette période.</p>':'')+all.map(r=>{
          const label={pending:"À valider",approved:"Validée",rejected:"Refusée"}[r.status]||r.status;
          const attrs=' data-hstaff="'+e(r.staff_id)+'" data-hstart="'+e(r.period_start)+'" data-hend="'+e(r.period_end)+'" data-hrevision="'+r.revision+'"';
          const rows=(r.work_days||[]).map(d=>e(d.day+" : "+minuteText(d.start)+" – "+minuteText(d.end))).join("<br>");
          const change=Array.isArray(r.change_days)?'<p><strong>Demande de modification (horaires originaux maintenus)</strong></p><p>'+(r.change_days.map(d=>e(d.day+" : "+minuteText(d.start)+" – "+minuteText(d.end))).join("<br>")||"Aucun jour demandé")+'</p>':"";
          return '<div class="card"><strong>'+e(r.staff_name||r.staff_id)+' · '+e(label)+'</strong><p>'+e(r.period_start+" – "+r.period_end)+'</p><p>'+(rows||"Aucun jour travaillé")+'</p>'+change+'<div class="actions">'+(r.status==="pending"?'<button type="button" class="btn primary" data-hreview="approved"'+attrs+'>Valider</button><button type="button" class="btn secondary" data-hreview="rejected"'+attrs+'>Refuser</button>':'')+(Array.isArray(r.change_days)?'<button type="button" class="btn primary" data-hreview="approve-change"'+attrs+'>Valider la modification</button><button type="button" class="btn secondary" data-hreview="reject-change"'+attrs+'>Refuser la modification</button>':'')+'</div></div>';
       }).join("");
     }catch(err){if(n===holidayLoad&&valid())msg.textContent=err.message;}
   }
   function refreshDevices(){deviceSelect.innerHTML=(devices.length?devices:[{id:1,device_name:"Tablette principale"}]).map(d=>'<option value="'+d.id+'">'+e(d.device_name||"Tablette "+d.id)+'</option>').join("");deviceSelect.value=String(deviceId);}
   async function loadStock(appId,original){
     const n=++stockLoad;stockProducts=[];find("[data-stock-info]").textContent="Chargement du catalogue…";
     try{const data=await api("tablet-stock-admin","GET",undefined,appId?{app:appId}:{});if(n!==stockLoad||!valid())return;stockApps=data.apps||[];stockProducts=data.products||[];
       suiteField("stock_app").innerHTML='<option value="">Aucune</option>'+stockApps.map(a=>'<option value="'+e(a.id)+'">'+e(a.name)+'</option>').join("");suiteField("stock_app").value=appId||"";
       find("[data-stock-info]").textContent=appId?stockProducts.length+" produits autorisés · quantités en unités de stock":"Sélectionnez une application.";
       find("[data-stock-codes]").textContent=stockProducts.length?"Références disponibles : "+stockProducts.map(p=>p.code+" — "+p.name).join(" · "):"";
       if(original&&!suiteDirty)suiteField("barcodes").value=original.map(b=>b.code+"="+(stockProducts.find(p=>p.id===b.product_id)?.code||b.product_id)).join("\n");
     }catch(err){if(n===stockLoad&&valid())find("[data-stock-info]").textContent=err.message;}
   }
   function downloadBytes(base64,type,name){const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
   async function reloadArchives(){try{
      const [r,p]=await Promise.all([api("tablet-reports"),api("tablet-pms-photos")]);if(!valid())return;
      find("[data-report-list]").innerHTML=(r.reports||[]).map(v=>'<div class="actions"><span>'+e(v.period+" : "+v.start_date+" – "+v.end_date)+'</span><button type="button" class="btn secondary" data-report="'+e(v.period)+'" data-date="'+e(v.start_date)+'">PDF</button></div>').join("")||"<p>Aucun rapport archivé.</p>";
      find("[data-photo-list]").innerHTML=(p.photos||[]).map(v=>'<div class="actions"><span>'+e(v.code+" · "+when(v.observed_at)+" · "+v.actor_name+" · "+v.result)+'</span><button type="button" class="btn secondary" data-pms-photo="'+e(v.id)+'">Voir / télécharger la photo</button></div>').join("")||"<p>Aucune preuve photo de contrôle.</p>";
      find("[data-reports-status]").textContent="Archives actualisées.";
    }catch(err){if(valid())find("[data-reports-status]").textContent=err.message;}
   }

   function menuRow(m={}){
     const el=document.createElement("div");el.className="grid";el.style.cssText="margin:10px 0;padding:10px;border:1px solid #dce4ea;border-radius:8px;align-items:end";
     el.setAttribute("data-menu-row","");
     el.innerHTML='<div><label>Date</label><input type="date" data-menu-day value="'+e(m.day||"")+'"></div><div><label>Menu</label><textarea rows="2" maxlength="600" data-menu-text>'+e(m.menu||"")+'</textarea></div><div><label>Consignes</label><textarea rows="2" maxlength="600" data-menu-notes>'+e(m.notes||"")+'</textarea></div><div><button type="button" class="btn secondary" data-menu-delete>Retirer</button></div>';
     suiteMenus.appendChild(el);
   }
   function setSuite(){
     if(!state?.display)return;const d={...suiteDefaults,...(state.display.suite||{})};
     const order=d.pages.concat(suitePages.map(x=>x[0]).filter(id=>!d.pages.includes(id)));
     for(const [id] of suitePages){suiteField("suite_"+id).checked=d.pages.includes(id);suiteField("order_"+id).value=order.indexOf(id)+1;}
     suiteField("suite_start").value=d.start||"";
     for(const key of ["photo_seconds","cold_delay","battery_low","clean_seconds"])suiteField(key).value=d[key];
     for(const key of ["task_group","task_pending_only","cold_alarm","stock_write","receipt_photo","staff_absences"])suiteField(key).checked=d[key];
     for(const p of ["day","week","month"])suiteField("report_"+p).checked=d.report_periods.includes(p);
     if((suiteField("stock_app").value||null)!==d.stock_app||!stockApps.length)void loadStock(d.stock_app,d.barcodes);else suiteField("barcodes").value=d.barcodes.map(b=>b.code+"="+(stockProducts.find(p=>p.id===b.product_id)?.code||b.product_id)).join("\n");
     suiteMenus.innerHTML="";for(const m of d.menus)menuRow(m);
     suiteRevision=state.settings_revision;suiteDirty=false;
   }
   function readSuite(){
     const chosen=suitePages.filter(([id])=>suiteField("suite_"+id).checked).map(([id])=>({id,n:suiteField("order_"+id).valueAsNumber}));
     if(!chosen.some(x=>["A","B","C","Govee"].includes(x.id)))throw Error("Gardez au moins une page de températures.");
     if(chosen.some(x=>!Number.isInteger(x.n)||x.n<1||x.n>10)||new Set(chosen.map(x=>x.n)).size!==chosen.length)throw Error("Chaque page active doit avoir un numéro d’ordre distinct.");
     const pages=chosen.sort((a,b)=>a.n-b.n).map(x=>x.id),start=suiteField("suite_start").value||null;
     if(start&&!pages.includes(start))throw Error("La page de départ doit être active.");
     const menus=Array.from(suiteMenus.querySelectorAll("[data-menu-row]")).map(row=>({day:row.querySelector("[data-menu-day]").value,menu:row.querySelector("[data-menu-text]").value.trim(),notes:row.querySelector("[data-menu-notes]").value.trim()})).filter(m=>m.day||m.menu||m.notes);
     if(menus.some(m=>!m.day||!m.menu)||new Set(menus.map(m=>m.day)).size!==menus.length)throw Error("Chaque menu requiert une date unique et un contenu.");
     const stock_app=suiteField("stock_app").value||null;const barcodes=suiteField("barcodes").value.split(/\n/).map(x=>x.trim()).filter(Boolean).map(line=>{const kv=line.split("=");if(kv.length!==2)throw Error("Format code-barres : CODE=référence produit");const ref=kv[1].trim(),match=stockProducts.filter(p=>p.code.toUpperCase()===ref.toUpperCase()||p.id===ref);if(match.length!==1)throw Error("Référence de stock inconnue ou ambiguë : "+ref);return {code:kv[0].trim(),product_id:match[0].id};});
     if(pages.includes("Stocks")&&!stock_app)throw Error("Choisissez une application de stock active.");
     const out={pages,start,menus,stock_app,barcodes,report_periods:["day","week","month"].filter(p=>suiteField("report_"+p).checked)};
     for(const key of ["photo_seconds","cold_delay","battery_low"])out[key]=suiteField(key).valueAsNumber;
     out.clean_seconds=Number(suiteField("clean_seconds").value);
     for(const key of ["task_group","task_pending_only","cold_alarm","stock_write","receipt_photo","staff_absences"])out[key]=suiteField(key).checked;
     return out;
   }
   const readConfig=()=>({mode:field("mode").value,page:field("page").value,cycle_seconds:field("cycle_seconds").valueAsNumber,
    orientation:field("orientation").value,brightness:field("brightness").valueAsNumber,volume:field("volume").valueAsNumber,
    show_empty:field("show_empty").checked,history:field("history").checked,tasks_enabled:field("tasks_enabled").checked,layout:readLayout()});
   const slotLabel=n=>["A","B","C"][Math.floor((n-1)/4)]+((n-1)%4+1);
   function readLayout(){
    if(!field("layout_custom").checked)return null;
    const meater={A:[],B:[],C:[]};
    for(let n=1;n<=12;n++){
      const target=field("slot_"+n)?.value;
      if(["A","B","C"].includes(target))meater[target].push(n);
    }
    const govee=field("govee_all").checked?null:Array.from(form.querySelectorAll('input[name="govee_room"]:checked')).map(x=>x.value);
    return {meater,govee};
   }
   function initLayout(d){
    const layout=d.layout||null,catalog=state?.catalog,probes=Array.isArray(catalog?.meater)?catalog.meater:[],rooms=Array.isArray(catalog?.govee)?catalog.govee:[];
    field("layout_custom").checked=!!layout;
    const defaults={A:[],B:[],C:[]};
    if(probes.length)for(const p of probes){if(Number.isInteger(p.slot)&&p.slot>=1&&p.slot<=12)defaults[["A","B","C"][Math.floor((p.slot-1)/4)]].push(p.slot);}
    else if(!catalog)defaults.A=[1,2,3,4];
    const assignments=layout?.meater||defaults;
    find("[data-layout-meater]").innerHTML=Array.from({length:12},(_,i)=>{
      const n=i+1,probe=probes.find(p=>p.slot===n),current=["A","B","C"].find(k=>assignments[k].includes(n))||"";
      const label=probe?.label||("MEATER "+slotLabel(n)+" · Non associée");
      return '<div><label for="tablet-slot-'+view+'-'+n+'">'+e(label)+'</label><select id="tablet-slot-'+view+'-'+n+'" name="slot_'+n+'">'+[["","Masquée"],["A","Page A"],["B","Page B"],["C","Page C"]].map(([value,label])=>'<option value="'+value+'"'+(value===current?' selected':'')+'>'+label+'</option>').join("")+'</select></div>';
    }).join("");
    field("govee_all").checked=!layout||layout.govee===null;
    const chosen=layout?.govee||rooms.map(x=>x.id);
    const known=rooms.concat(chosen.filter(id=>!rooms.some(r=>r.id===id)).map(id=>({id,label:"Chambre indisponible ou archivée"})));
    find("[data-layout-govee]").innerHTML=known.map(r=>'<label><input name="govee_room" type="checkbox" style="width:auto" value="'+e(r.id)+'"'+(chosen.includes(r.id)?' checked':'')+'> '+e(r.label)+'</label>').join("")||'<p class="muted">Aucune chambre configurée.</p>';
   }
   function updateLayout(){
    const custom=field("layout_custom").checked,layout=readLayout();
    find("[data-layout-editor]").hidden=!custom;
    find("[data-layout-govee]").hidden=field("govee_all").checked;
    if(layout){
      const counts=["A","B","C"].map(k=>[k,layout.meater[k].length]);
      find("[data-layout-counts]").innerHTML=counts.map(([k,n])=>'<span class="pill '+(n>6?'warning':'ok')+'">MEATER '+k+' : '+n+' / 6</span>').join("")+'<span class="pill">Govee : '+(layout.govee===null?'automatique':layout.govee.length+' / 6')+'</span>';
      const error=counts.some(([,n])=>n>6)||layout.govee?.length>6;
      find("[data-layout-status]").textContent=error?"Maximum 6 sondes par page. Répartissez les sondes sur plusieurs pages.":["1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(state?.diagnostic?.version)?"La taille est calculée selon le nombre de tuiles.":"La personnalisation nécessite l’application 1.7.";
    }else find("[data-layout-status]").textContent="Affichage automatique : 4 MEATER par station et toutes les chambres Govee.";
   }
   function presetLayout(size){
    const known=state?.catalog?.meater||[],slots=[...new Set(known.map(p=>p.slot).filter(n=>Number.isInteger(n)&&n>=1&&n<=12))].sort((a,b)=>a-b);
    if(!slots.length){feedback="Aucune sonde MEATER associée ; sélectionnez les emplacements manuellement.";render();return;}
    field("layout_custom").checked=true;
    for(let n=1;n<=12;n++){const i=slots.indexOf(n);field("slot_"+n).value=i<0?"":["A","B","C"][Math.floor(i/size)];}
    dirty=true;render();
   }
   function setForm(){
    if(!state?.display)return;const d=state.display;
    for(const k of ["mode","page","cycle_seconds","orientation","brightness","volume"])field(k).value=d[k];
    for(const k of ["show_empty","history"])field(k).checked=d[k];
    field("tasks_enabled").checked=d.tasks_enabled!==false;
    initLayout(d);
    editRevision=state.settings_revision;dirty=false;
   }
   function setPowerForm(){
    if(!state?.power)return;
    const p=state.power;
    powerField("power_mode").value=p.mode==="standby"&&p.until<=Date.now()?"on":p.mode;
    for(let i=0;i<7;i++){
      const slot=p.manual_schedule.find(x=>x.day===i);
      powerField("enabled_"+i).checked=!!slot;
      powerField("start_"+i).value=minuteText(slot?.start??450);
      powerField("end_"+i).value=minuteText(slot?.end??990);
    }
    powerRevision=p.revision;powerDirty=false;
    if(!vacationDirty)find("[data-vacations]").value=(p.vacations||[]).map(r=>r.join(", ")).join("\n");
   }
   function powerPayload(mode){
    const schedule=[];
    for(let day=0;day<7;day++)if(powerField("enabled_"+day).checked){
      const start=minuteValue(powerField("start_"+day).value),end=minuteValue(powerField("end_"+day).value);
      if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)throw Error("Vérifiez les horaires du "+days[day]);
      schedule.push({day,start,end});
    }
    if(mode==="schedule"&&!schedule.length)throw Error("Sélectionnez au moins un jour d’allumage.");
    return {operation:"power",mode,schedule,minutes:Number(powerField("minutes").value),revision:powerRevision};
   }
   function sendPower(mode){
    try{
      const payload=powerPayload(mode);
      if(mode==="standby"&&!confirm("Éteindre réellement l’écran ? Le réveil distant n’est pas garanti. Le bouton physique et le réveil programmé restent disponibles."))return;
      void run(payload);
    }catch(err){feedback=err.message;render();}
   }
   function render(){
    const d=state?.diagnostic,age=state?.last_seen_at?Date.now()-Date.parse(state.last_seen_at):Infinity;
    const connected=state?.paired&&age<50000,version=d?.version||"Non communiquée (ancienne version)";
    online.className="pill "+(connected?"ok":"warning");online.textContent=state?.paired?(connected?"En ligne":"Hors ligne / attente"):"Non associée";
    alarm.textContent=state?.alarm_enabled?"Désactiver la sonnerie":"Activer la sonnerie";
    alarm.disabled=pending||!state;pair.disabled=pending||!state;revoke.disabled=pending||!state||(!state.paired&&!state.pair_expires_at);
    refresh.disabled=pending||!state?.paired||!["1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version);save.disabled=pending||!state?.display||!dirty;
    const modes={locked:"Verrouillé",maintenance:"Maintenance",unmanaged:"Non géré",unknown:"Non confirmé"};
    const health={live:"Connecté",unavailable:"Indisponible",waiting:"En attente"};
    const refreshText=state?.refresh_revision>0?(d?.refresh_ack===state.refresh_revision?(d.refresh_result==="ok"?"Terminée":"Terminée avec erreur"):"En attente de la tablette"):"Aucune demande";
    const applyText=["1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version)?(d.settings_revision===state.settings_revision?"Réglages reçus":"En attente d’application"):"Mise à jour 1.5 nécessaire";
    const lines=[["Dernier contact",state?.last_seen_at?when(state.last_seen_at):"—"],["Version",version],["Écran",d?.page||"—"],["Kiosque",modes[d?.kiosk]||"—"],
     ["Connexion MEATER",health[d?.meater]||"—"],["Connexion Govee",health[d?.govee]||"—"],["Réglages",applyText],["Actualisation",refreshText]];
    if(["2.2","2.3"].includes(d?.version)){
      const battery=Number.isInteger(d.battery)&&d.battery>=0?d.battery+" %":"Non disponible";
      lines.push(["Batterie",battery+(d.battery>=0&&d.battery<=(state.display?.suite?.battery_low??20)?" · batterie faible":"")],["Alimentation",({yes:"Branchée / alimentée",no:"Sur batterie",unknown:"Non confirmée"})[d.plugged]||"—"],["Alertes froid temporisées",String(d.cold_alerts??0)],["Photo en attente",d.photo_pending?"Oui":"Non"]);
    }
    const compat=find("[data-suite-compat]");compat.className="pill "+(d?.version==="2.3"?"ok":"warning");compat.textContent=d?.version==="2.3"?"Compatible 2.3":"Installer la version 2.3";
    deviceSelect.disabled=pending;find("[data-device-add]").disabled=pending;find("[data-device-rename]").disabled=pending||!state;
    suiteSave.disabled=pending||!state||!suiteDirty;
    find("[data-suite-add-menu]").disabled=suiteMenus.children.length>=31;
    find("[data-suite-status]").textContent=state?(d?.version==="2.3"&&d.settings_revision===state.settings_revision?"Programmation reçue par la tablette.":"Enregistrable dès maintenant ; application après réception par la version 2.3.")+" "+(feedback||""):"Chargement…";
    diag.innerHTML=lines.map(([k,v])=>'<div style="padding:8px 0"><div class="muted">'+e(k)+'</div><strong>'+e(v)+'</strong></div>').join("");
    if(state)status.textContent=(state.alarm_enabled?"Sonnerie autorisée":"Sonnerie désactivée")+" · "+(state.paired?"Associée jusqu’au "+when(state.session_expires_at):"Aucune tablette associée")+(feedback?" · "+feedback:"");
    updateLayout();
    drawTabletPreview();
    if(state&&(!state.pair_expires_at||Date.parse(state.pair_expires_at)<=Date.now()))code.textContent="";
    const p=state?.power,mode=powerField("power_mode").value;
    find("[data-power-manual]").hidden=mode!=="schedule";
    const staffPreview=p?.staff_schedule||[];
    find("[data-power-staff]").hidden=mode!=="staff";
    find("[data-power-staff]").innerHTML=!["1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version)?'<p class="muted">Installez la version 1.8 avant d’activer le calendrier avec vacances.</p>':staffPreview.length?'<strong>Horaires issus des fiches salariés</strong><ul>'+staffPreview.map(s=>'<li>'+e(days[s.day])+': '+e(minuteText(s.start))+' – '+e(minuteText(s.end))+'</li>').join("")+'</ul>':'<p class="muted">Aucun horaire exploitable : écran allumé par sécurité.</p>';
    powerSave.disabled=pending||!p||!powerDirty||(mode==="staff"&&!["1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version));powerWake.disabled=powerSleep.disabled=pending||!p||powerDirty;
    const testReady=connected&&age<25000&&["1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version);
    const commandReady=testReady&&["1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version);
    const command=state?.remote_command,waiting=command&&Date.parse(command.until)>Date.now()&&d?.command_ack!==state.remote_revision;
    root.querySelectorAll("[data-command]").forEach(b=>{const kind=b.dataset.command;b.disabled=pending||(!commandReady&&!(kind==="lock"&&state?.paired&&["1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version)&&d?.kiosk==="maintenance"))||waiting||(kind==="history"?!state?.display?.history:kind==="lock"?d?.kiosk!=="maintenance":d?.kiosk!=="locked");});
    find("[data-command-status]").textContent=command?(d?.command_ack===state.remote_revision?({ok:"Commande reçue",error:"Commande refusée",expired:"Commande expirée"}[d.command_result]||"État inconnu"):waiting?"Commande en attente":"Commande non confirmée"):"";
    find("[data-vacation-save]").disabled=pending||!state||!vacationDirty;
    find("[data-vacation-reset]").disabled=pending||!state;
    powerTest.disabled=pending||!p||powerDirty||!testReady||d?.power_state!=="on"||d?.kiosk!=="locked";
    powerWakeTest.disabled=pending||!p||powerDirty||!testReady;
    const testActive=state?.alarm_test_revision>0&&Date.parse(state.alarm_test_until||"")>Date.now()&&d?.alarm_test_ack!==state.alarm_test_revision;
    alarmTest.disabled=pending||!testReady||dirty||testActive||d?.settings_revision!==state?.settings_revision;
    const results={ok:"Test sonore lancé",error:"Lecture sonore impossible",expired:"Test expiré",busy:"Sonnerie déjà en cours"};
    find("[data-alarm-test-status]").textContent=state?.alarm_test_revision>0&&state.alarm_test_until?(d?.alarm_test_ack===state.alarm_test_revision?(results[d.alarm_test_result]||"Test reçu"):testActive?"En attente de la tablette":"Test expiré ou non confirmé"):"";
    const ack=["1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version)&&d.power_revision===p?.revision;
    const physical=d?.power_state==="blocked"?"Extinction refusée ou erreur Android":d?.power_state==="off"?"Dernier écran éteint":d?.power_state==="on"?"Dernier écran allumé":"État non confirmé";
    find("[data-power-status]").textContent=!p?"Chargement…":(!["1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3"].includes(d?.version)?"Mise à jour 1.6 nécessaire. ":ack?"Programmation reçue. ":"En attente de réception. ")+(connected?physical:"Tablette hors ligne : état actuel non confirmé.")+(p.mode==="standby"&&p.until>Date.now()?" · Réveil demandé à "+when(p.until):"");
   }
   async function run(body){
    if(pending||!valid())return;pending=true;if(body)feedback="";render();
    try{
     const requestedId=deviceId;
     let next,recoveredSelection=false;
     try{next=await api("tablet-admin",body?"POST":"GET",body,{device:String(requestedId)});}
     catch(err){
      if(body||requestedId===1||!/Tablette introuvable/.test(String(err.message)))throw err;
      deviceId=1;rememberTabletSelection(1);recoveredSelection=true;
      next=await api("tablet-admin","GET",undefined,{device:"1"});
     }
     if(!valid()||(body?.operation!=="create-device"&&requestedId!==deviceId&&!recoveredSelection))return;
     if(body?.operation==="create-device"||body?.operation==="rename-device"){deviceId=next.id;rememberTabletSelection(deviceId);next=await api("tablet-admin","GET",undefined,{device:String(deviceId)});}
     if(!valid())return;
     if(next.devices){devices=next.devices;refreshDevices();}state=next;
     if(!dirty||body?.operation==="display")setForm();
     if(!suiteDirty||body?.operation==="suite")setSuite();
     if(!powerDirty||["power","power-test"].includes(body?.operation))setPowerForm();
     if(body?.operation==="vacations"){vacationDirty=false;setPowerForm();feedback="Calendrier de la tablette enregistré";}
     if(next.code)code.textContent="Code à saisir : "+next.code.match(/.{1,4}/g).join("-")+" · Valable 10 minutes.";
     if(body?.operation==="display")feedback="Réglages transmis ; attente de confirmation";
     if(body?.operation==="suite")feedback="Programmation avancée enregistrée";
     if(body?.operation==="refresh")feedback="Actualisation demandée";
     if(body?.operation==="power")feedback="Programmation enregistrée ; attente de la tablette";
     if(body?.operation==="power-test")feedback="Test demandé : extinction puis réveil après 2 minutes";
     if(body?.operation==="test-alarm")feedback="Test sonore demandé";
     if(body?.operation==="revoke")code.textContent="";
    }catch(err){if(valid())feedback=err.message;}
    finally{pending=false;if(valid())render();}
   }
   powerForm.addEventListener("input",event=>{if(event.target.name!=="minutes")powerDirty=true;render();});
   powerForm.addEventListener("submit",event=>{event.preventDefault();sendPower(powerField("power_mode").value);});
   powerWake.addEventListener("click",()=>sendPower("on"));
   powerSleep.addEventListener("click",()=>sendPower("standby"));
   powerWakeTest.addEventListener("click",()=>sendPower("on"));
   powerTest.addEventListener("click",()=>{
     if(!confirm("L’écran va s’éteindre puis tenter de se rallumer après 2 minutes. Gardez le bouton Marche/Arrêt accessible. L’écran restera ensuite allumé."))return;
     try{void run({...powerPayload("standby"),operation:"power-test",minutes:2});}catch(err){feedback=err.message;render();}
   });
   root.querySelectorAll("[data-command]").forEach(b=>b.addEventListener("click",()=>{
     const command=b.dataset.command;if(command.startsWith("maintenance")&&!confirm(command==="maintenance30"?"Autoriser une sortie du kiosque pendant 30 minutes ?":"Autoriser une sortie du kiosque jusqu’à réactivation ?"))return;
     void run({operation:"command",revision:state.remote_revision,command,page:find("[data-history-page]").value,period:find("[data-history-period]").value});
   }));
   find("[data-vacations]").addEventListener("input",()=>{vacationDirty=true;render();});
   find("[data-vacation-save]").addEventListener("click",()=>{
     const ranges=find("[data-vacations]").value.split(/\n/).map(x=>x.trim()).filter(Boolean).map(x=>x.split(",").map(y=>y.trim()));
     if(!ranges.length&&!confirm("Aucune période de vacances : confirmer ce calendrier personnalisé ?"))return;
     void run({operation:"vacations",revision:state.power.revision,ranges});
   });
   find("[data-vacation-reset]").addEventListener("click",()=>{if(confirm("Rétablir le calendrier officiel de la zone C ?"))void run({operation:"vacations",revision:state.power.revision,ranges:null});});
   alarmTest.addEventListener("click",()=>{
     if(confirm("Déclencher un essai sonore de 3 secondes sur la tablette ?"))void run({operation:"test-alarm",revision:state.alarm_test_revision});
   });
   function selectTablet(id){
    if(!Number.isInteger(id)||!devices.some(d=>d.id===id)||pending)return false;
    if(id===deviceId)return true;
    if((dirty||suiteDirty||powerDirty||vacationDirty)&&!confirm("Les réglages de cette tablette ne sont pas enregistrés. Les abandonner pour changer d'appareil ?"))return false;
    deviceId=id;rememberTabletSelection(id);
    rfidCandidate=null;rfidRead++;
    find("[data-rfid-key]").textContent="";
    state=null;feedback="";dirty=suiteDirty=powerDirty=vacationDirty=false;
    code.textContent="";
    deviceSelect.value=String(id);
    render();
    void run();
    if(view==="devices"){void loadRFID();void loadHoliday();}
    return true;
   }
   deviceSelect.addEventListener("change",()=>{if(!selectTablet(Number(deviceSelect.value)))deviceSelect.value=String(deviceId);});
   find("[data-device-add]").addEventListener("click",()=>{if(dirty||suiteDirty||powerDirty||vacationDirty){alert("Enregistrez d’abord les réglages.");return;}const name=prompt("Nom de la nouvelle tablette");if(name&&name.trim())void run({operation:"create-device",name:name.trim()});});
   find("[data-device-rename]").addEventListener("click",()=>{const name=prompt("Nom de la tablette",state?.device_name||"");if(name&&name.trim())void run({operation:"rename-device",name:name.trim()});});
   suiteField("stock_app").addEventListener("change",()=>{suiteField("barcodes").value="";void loadStock(suiteField("stock_app").value);});
   root.querySelectorAll("[data-export-period]").forEach(b=>b.addEventListener("click",async()=>{b.disabled=true;try{await api("tablet-admin","POST",{operation:"generate-report",period:b.dataset.exportPeriod},{device:String(deviceId)});await reloadArchives();}catch(err){find("[data-reports-status]").textContent=err.message;}finally{b.disabled=false;}}));
   find("[data-reports-reload]").addEventListener("click",reloadArchives);
   find("[data-report-list]").addEventListener("click",async ev=>{const b=ev.target.closest("[data-report]");if(!b)return;try{const r=await api("tablet-report-pdf","GET",undefined,{period:b.dataset.report,day:b.dataset.date});downloadBytes(r.pdf_base64,"application/pdf","Cantine-"+b.dataset.report+"-"+b.dataset.date+".pdf");}catch(err){find("[data-reports-status]").textContent=err.message;}});
   find("[data-photo-list]").addEventListener("click",async ev=>{const b=ev.target.closest("[data-pms-photo]");if(!b)return;try{const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";const r=await fetch(API+"?"+new URLSearchParams({action:"pms-photo",id:b.dataset.pmsPhoto}),{headers:{"x-admin-session":token}});if(!r.ok||!r.headers.get("content-type")?.startsWith("image/jpeg"))throw Error("Photo indisponible");const u=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=u;a.download="Reception-"+b.dataset.pmsPhoto+".jpg";a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}catch(err){find("[data-reports-status]").textContent=err.message;}});
   find("[data-holiday-reload]").addEventListener("click",loadHoliday);
   find("[data-holiday-list]").addEventListener("click",async ev=>{
     const b=ev.target.closest("[data-hreview]");if(!b)return;
     if(!confirm(["approved","approve-change"].includes(b.dataset.hreview)?"Valider cette déclaration et son impact sur les réveils ?":"Refuser / annuler cette déclaration ?"))return;
     b.disabled=true;try{await api("tablet-holiday-admin","POST",{staff_id:b.dataset.hstaff,period_start:b.dataset.hstart,period_end:b.dataset.hend,revision:Number(b.dataset.hrevision),status:b.dataset.hreview},{device:String(deviceId)});await loadHoliday();}catch(err){find("[data-holiday-status]").textContent=err.message;}finally{b.disabled=false;}
   });
   if(view==="devices"){void loadHoliday();void reloadArchives();}
   suiteForm.addEventListener("input",()=>{suiteDirty=true;render();});
   suiteMenus.addEventListener("click",event=>{const b=event.target.closest("[data-menu-delete]");if(b){b.closest("[data-menu-row]").remove();suiteDirty=true;render();}});
   find("[data-suite-add-menu]").addEventListener("click",()=>{if(suiteMenus.children.length<31){menuRow();suiteDirty=true;render();}});
   find("[data-suite-reset]").addEventListener("click",()=>{suiteDirty=false;feedback="";void run();});
   suiteForm.addEventListener("submit",event=>{event.preventDefault();try{void run({operation:"suite",revision:suiteRevision,suite:readSuite()});}catch(err){feedback=err.message;render();}});
   root.querySelectorAll("[data-suite-link]").forEach(b=>b.addEventListener("click",()=>{const tab=b.dataset.suiteLink;openKitchenTab(["cleaning","paths"].includes(tab)?"cuisine":"cuisineSettings",tab);}));
   form.addEventListener("input",()=>{dirty=true;render();});
   form.querySelectorAll("[data-layout-preset]").forEach(b=>b.addEventListener("click",()=>presetLayout(Number(b.dataset.layoutPreset))));
   form.addEventListener("submit",event=>{event.preventDefault();const display=readConfig();
     if((display.brightness!==0&&display.brightness<20)||(display.volume!==0&&display.volume<10)){feedback="Valeur de luminosité ou de volume invalide";render();return;}
     if(display.layout){
      const l=display.layout,counts=Object.values(l.meater).map(a=>a.length);
      if(counts.some(n=>n>6)||l.govee?.length>6){feedback="Maximum 6 sondes par page";render();return;}
      if(counts.every(n=>n===0)&&l.govee?.length===0){feedback="Gardez au moins une page visible.";render();return;}
      if(display.mode==="fixed"&&(display.page==="Govee"?l.govee?.length===0:!l.meater[display.page].length)){feedback="La page fixe doit contenir au moins une sonde.";render();return;}
     }
     void run({operation:"display",display,revision:editRevision});});
   find("[data-tablet-reset]").addEventListener("click",()=>{dirty=false;feedback="";void run();});
   alarm.addEventListener("click",()=>void run({operation:"alarm",enabled:!state.alarm_enabled}));
   pair.addEventListener("click",()=>{if(!state.paired||confirm("Créer un nouveau code ? L’association actuelle sera remplacée seulement lorsque le code sera saisi."))void run({operation:"pair"});});
   refresh.addEventListener("click",()=>void run({operation:"refresh",revision:state.refresh_revision}));
   revoke.addEventListener("click",()=>{if(confirm("Dissocier la tablette et révoquer son accès ?"))void run({operation:"revoke"});});
   root.tabletHasUnsaved=()=>dirty||suiteDirty||powerDirty||vacationDirty;
   root.tabletDiscard=()=>{dirty=suiteDirty=powerDirty=vacationDirty=false;feedback="Modifications abandonnées.";void run();};
   root.tabletActivate=()=>{
     if(deviceId!==tabletSelectedDevice){
       if(pending)return;
       if((dirty||suiteDirty||powerDirty||vacationDirty)&&!confirm("Modifications non enregistrées sur l'autre tablette. Les abandonner ?"))return;
       deviceId=tabletSelectedDevice;
       rfidCandidate=null;rfidRead++;
       state=null;dirty=suiteDirty=powerDirty=vacationDirty=false;
       code.textContent="";
       feedback="Tablette sélectionnée actualisée.";
     }
     void run();
   };
   root.tabletRefresh=()=>{void run();if(view==="devices")void loadRFID();};
   const tick=()=>{if(!valid())return;if((page==="tablets"||page==="tabletPages")&&!document.hidden&&root.offsetParent!==null)void run();setTimeout(tick,10000);};
   void run();if(view==="devices")void loadRFID();setTimeout(tick,10000);
 }
 const staff=id=>snapshot?.staff.find(x=>x.id===id)?.name||"Agent";
 let goveeDiscovery=null,goveeOwner="",goveeLoading=false,goveeVersion=0,goveeMessage="",goveeMessageBad=false;
 const goveeSession=()=>localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
 function resetGoveeDiscovery(){
  goveeVersion++;goveeOwner=goveeSession();goveeDiscovery=null;goveeLoading=false;goveeMessage="";goveeMessageBad=false;
 }
 function ensureGoveeOwner(){if(goveeOwner!==goveeSession())resetGoveeDiscovery()}
 function goveeFeedback(message,bad=false){
  goveeMessage=message;goveeMessageBad=bad;
  const target=node("kitchenGoveeActionStatus");if(target){target.textContent=message;target.style.color=bad?"#a32929":"#176b3a"}
 }
 function goveeRoomOptions(s,device){
  const linked=(s.connected||[]).filter(d=>d.kind==="cold_room"&&d.provider==="govee");
  return (s.rooms||[]).filter(r=>!r.archived_at&&!r.deleted_at&&!linked.some(d=>d.device_identifier!==device&&d.room_id===r.id));
 }
 function goveeCards(s,discovery){
  const linked=(s.connected||[]).filter(d=>d.kind==="cold_room"&&d.provider==="govee");
  const found=Array.isArray(discovery?.discovered)?discovery.discovered:Array.isArray(discovery?.devices)?discovery.devices:[];
  const measured=new Map((discovery?.devices||[]).map(d=>[d.device,d]));
  const devices=new Map(found.filter(d=>d.temperature_capability).map(d=>[d.device,d]));
  for(const sensor of linked)if(!devices.has(sensor.device_identifier))devices.set(sensor.device_identifier,{device:sensor.device_identifier,sku:sensor.model,label:sensor.label,temperature_capability:true,registered_only:true});
  const active=(s.rooms||[]).filter(r=>!r.archived_at&&!r.deleted_at);
  const occupied=active.filter(r=>linked.some(d=>d.room_id===r.id)).length;
  const summary='<p><strong>'+devices.size+' capteur(s) de température · '+occupied+' / '+active.length+' chambres associées</strong></p><p class="muted">Identifiez chaque appareil grâce à sa référence complète dans Govee Home. Les températures du test sont indicatives et ne déterminent pas automatiquement l’emplacement.</p>';
  if(!devices.size)return summary+'<p class="muted">'+(discovery?'Aucun capteur compatible trouvé.':'Cliquez sur Rechercher et tester les sondes.')+'</p>';
  return summary+[...devices.values()].map(d=>{
   const current=linked.find(x=>x.device_identifier===d.device),room=active.find(r=>r.id===current?.room_id),reading=measured.get(d.device);
   const allowed=goveeRoomOptions(s,d.device);
   const options='<option value="">Choisir une chambre froide</option>'+allowed.map(r=>'<option value="'+e(r.id)+'" '+(current?.room_id===r.id?"selected":"")+'>'+e(r.label)+'</option>').join("");
   const unit=current?.raw_unit||reading?.raw_unit||(d.sku==="H5179"?"F":"");
   const raw=reading?.raw_temperature,converted=reading?.temperature_c;
   const readingText=typeof converted==="number"&&Number.isFinite(converted)?t(converted)+" °C":typeof raw==="number"&&Number.isFinite(raw)?"Valeur brute : "+t(raw):"Aucune température testée";
   const state=reading?.online===true?"En ligne":reading?.online===false?"Hors ligne":reading?.status==="erreur_api"?"Erreur de lecture":"État non confirmé";
   const info=reading?'Test : '+readingText+' · '+state+(reading.error?' · '+reading.error:''):current?.last_checked_at?'Dernière lecture : '+(current.last_temperature_c==null?"indisponible":t(current.last_temperature_c)+" °C")+' · '+when(current.last_checked_at):"Lecture non encore effectuée";
   const outOfRange=room&&reading?.online===true&&typeof converted==="number"&&(converted>Number(room.max_c)||(room.min_c!==null&&room.min_c!==undefined&&converted<Number(room.min_c)));
   const assignment=current?'<form class="grid" data-govee-room="'+e(current.id)+'"><div><label>Chambre froide</label><select name="room_id" required>'+options+'</select></div><div><button class="btn primary" type="submit" '+(allowed.length?"":"disabled")+'>Modifier l’association</button></div></form><button class="btn secondary" type="button" data-govee-sync="'+e(current.id)+'">Enregistrer un relevé maintenant</button>':
    '<form class="grid" data-govee-associate="'+e(d.device)+'" data-sku="'+e(d.sku)+'"><div><label>Chambre froide libre</label><select required name="room_id">'+options+'</select></div><div><label>Unité brute Govee</label><select required name="raw_unit"><option value="">Confirmer l’unité</option><option value="F" '+(unit==="F"?"selected":"")+'>Fahrenheit (°F → °C)</option><option value="C" '+(unit==="C"?"selected":"")+'>Celsius (°C)</option></select></div><div><button class="btn primary" type="submit" '+(allowed.length?"":"disabled")+'>Associer à la chambre</button></div></form>';
   return '<section class="card" style="border:1px solid #dce4ea;margin:10px 0"><div class="actions" style="justify-content:space-between"><strong>'+e(d.label)+' · '+e(d.sku)+'</strong><span class="pill '+(room?"ok":"warning")+'">'+(room?e(room.label):current?"Chambre inactive":"Non associé")+'</span></div><p class="muted">Identifiant : <strong>'+e(d.device)+'</strong></p><p>'+e(info)+'</p>'+(d.registered_only&&discovery?'<p class="status err">Sonde enregistrée mais non retrouvée dans la liste Govee actuelle.</p>':'')+(outOfRange?'<p class="status err">Température hors seuil pour la chambre associée. Vérifiez l’emplacement physique et la température réelle.</p>':'')+(s.me?.scope==="admin"?assignment:'')+(!current&&!allowed.length?'<p class="muted">Toutes les chambres actives ont déjà un capteur.</p>':'')+'</section>';
  }).join("");
 }
 function renderGoveeDiscovery(){
  ensureGoveeOwner();
  const output=node("kitchenGoveeDiscovered");if(!output||!snapshot)return;
  output.innerHTML=goveeCards(snapshot,goveeDiscovery);
  const button=node("kitchenGoveeDiscover");if(button)button.disabled=goveeLoading||!snapshot.account?.govee_key_configured;
  const status=node("kitchenGoveeActionStatus");if(status){status.textContent=goveeMessage;status.style.color=goveeMessageBad?"#a32929":"#176b3a"}
 }
 async function goveeAction(name,data,form){
  if(busy||goveeLoading||snapshot?.me?.scope!=="admin")return;
  ensureGoveeOwner();const owner=goveeOwner;
  const room=(snapshot.rooms||[]).find(r=>r.id===data.room_id);
  if(name!=="govee-sync"){
   if(!room||room.archived_at||room.deleted_at)return goveeFeedback("Choisissez une chambre froide active.",true);
   const registered=(snapshot.connected||[]).find(d=>d.id===data.id);
   if(registered?.room_id===room.id)return goveeFeedback("Cette sonde est déjà associée à cette chambre.");
   if(!confirm("Associer cette sonde à « "+room.label+" » ? Vérifiez son emplacement physique. Les anciens relevés resteront dans leur historique."))return;
  }
  const buttons=form?[...form.querySelectorAll("button")]:[];
  busy=true;buttons.forEach(b=>b.disabled=true);goveeFeedback("Enregistrement en cours…");
  try{
   const result=await api(name,"POST",data);
   if(owner!==goveeSession())return;
   if(name==="govee-sync"){
    if(!result.reading)throw Error("Aucun relevé confirmé par le serveur.");
    goveeFeedback("Relevé enregistré : "+t(result.reading.temperature_c)+" °C.");
   }else{
    const id=result.sensor?.id||result.id;
    if(!id)throw Error("Association non confirmée par le serveur.");
    goveeFeedback("Association enregistrée pour "+room.label+". La collecte automatique suit la programmation de cette chambre.");
   }
   await load();
  }catch(err){if(owner===goveeSession())goveeFeedback(err.message,true)}
  finally{busy=false;buttons.forEach(b=>b.disabled=false)}
 }
 async function fetchColdRoomChart(roomId,period,date){
  const qs=new URLSearchParams({action:"cold-room-chart",room_id:roomId,period,date});
  const response=await fetch(API+"?"+qs,{headers:{"x-admin-session":goveeSession()},cache:"no-store"});
  const payload=await response.json().catch(()=>({error:"Réponse historique illisible."}));
  if(!response.ok)throw Error(payload.error||"Impossible de charger le graphique.");
  if(!payload?.room||!Array.isArray(payload.points))throw Error("Historique des températures invalide.");
  return payload;
 }
 async function fetchColdHistoryPage(offset=0,limit=50,roomId=selectedColdRoom){
  const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
  const qs=new URLSearchParams({action:"cold-history",offset:String(offset),limit:String(limit)});
  if(roomId)qs.set("room_id",roomId);
  const r=await fetch(API+"?"+qs,{headers:{"x-admin-session":token},cache:"no-store"});
  const data=await r.json().catch(()=>({error:"Réponse invalide"}));
  if(!r.ok)throw Error(data.error||"Impossible de charger l'historique");
  return data;
 }
 async function refreshColdHistory(offset=0,keepTab=true){
  const current=selectedColdRoom,epoch=loadEpoch,owner=goveeSession();
  const valid=()=>current===selectedColdRoom&&epoch===loadEpoch&&owner===goveeSession()&&currentKitchenPage()==="cuisine";
  try{
   const result=await fetchColdHistoryPage(offset,50,current);
   if(!valid())return;
   coldHistory=result.readings;coldHistoryTotal=result.total;coldHistoryOffset=offset;coldHistoryError="";
   if(snapshot&&keepTab)render();
  }catch(err){if(!valid())return;coldHistoryError=err.message;if(snapshot&&keepTab)render();}
 }
 async function exportColdReadings(format){
  const busyButtons=document.querySelectorAll("[data-admin-cold-export]");
  busyButtons.forEach(b=>b.disabled=true);
  try{
   const exportRoom=selectedColdRoom,label=exportRoom?snapshot.rooms.find(r=>r.id===exportRoom)?.label||"Chambre":"Toutes les chambres";
   const count=await window.CuisineReports[format]({
    fetchPage:(offset,limit)=>fetchColdHistoryPage(offset,limit,exportRoom),
    rooms:snapshot.rooms,staff:snapshot.staff,roomLabel:label,
    notify:(done,total)=>notify("Export en cours : "+done+" / "+total+" relevés")
   });
   notify("Export "+format.toUpperCase()+" effectué : "+count+" relevé(s).");
  }catch(err){notify("Échec de l’export : "+err.message,true)}
  finally{busyButtons.forEach(b=>b.disabled=false)}
 }

 function sensorSyncSummary(result){
  const g=result?.govee||{},m=result?.meater||{};
  const gText=g.error?"Govee : "+g.error:"Govee : "+g.received+"/"+g.total+" relevés reçus et enregistrés"+(g.skipped?" · "+g.skipped+" déjà interrogé(s) depuis moins d’une minute":"")+(g.failed?" · "+g.failed+" échec(s)":"");
  const mText=m.error?"MEATER : "+m.error:"MEATER : "+m.fresh+"/"+m.total+" mesures récentes"+(m.skipped?" · interrogation récente, données disponibles réutilisées":"")+(m.total>m.fresh?" · "+(m.total-m.fresh)+" sans nouvelle mesure":"");
  const gDetails=(g.devices||[]).map(d=>d.label+" : "+(d.status==="received"?t(d.temperature_c)+" °C · reçue le "+when(d.measured_at)+(d.alert?" · hors seuil":" · dans la plage"):d.status==="skipped"?"Déjà interrogée, délai minimal d’une minute":d.error||"Lecture non confirmée"));
  const mDetails=(m.devices||[]).filter(d=>!d.fresh).map(d=>d.label+" : dernière mesure "+when(d.measured_at));
  return [
   {text:gText,tone:g.error||g.failed?"error":g.skipped||!g.total?"warning":"ok",details:gDetails},
   {text:mText,tone:m.error?"error":m.total>m.fresh||m.skipped||!m.total?"warning":"ok",details:mDetails}
  ];
 }
 function showSensorSyncReport(report){
  const dest=node("kitchenSensorReport");if(!dest)return;
  dest.replaceChildren();
  for(const item of report){
   const section=document.createElement("div");section.style.marginTop="10px";
   const title=document.createElement("strong");
   title.className="pill "+(item.tone==="ok"?"ok":"warning");
   if(item.tone==="error")title.classList.add("err");
   title.textContent=item.text;section.append(title);
   for(const detail of item.details){const line=document.createElement("div");line.className="muted";line.textContent=detail;section.append(line);}
   dest.append(section);
  }
  const hint=document.createElement("p");hint.className="muted";hint.textContent="Une interrogation récupère la dernière température disponible dans le Cloud. La valeur peut rester identique. Les alertes de température sont indépendantes de la connexion.";dest.append(hint);
 }
 async function refreshAllSensors(){
  if(busy||currentKitchenPage()!=="cuisine"||snapshot?.me.scope!=="admin")return;
  const owner=goveeSession(),button=node("kitchenRecordSensors");busy=true;
  if(button)button.disabled=true;
  node("kitchenSensorReport")?.replaceChildren();
  notify("Interrogation de toutes les sondes Govee et MEATER…");
  try{
   const result=await api("sync-all-sensors","POST",{});
   if(owner!==goveeSession()||currentKitchenPage()!=="cuisine")return;
   const summary=sensorSyncSummary(result);
   await load();
   if(owner===goveeSession()&&currentKitchenPage()==="cuisine"){notify("");showSensorSyncReport(summary);}
  }catch(err){if(owner===goveeSession()&&currentKitchenPage()==="cuisine")notify("Collecte impossible : "+err.message,true);}
  finally{busy=false;if(owner===goveeSession()&&currentKitchenPage()==="cuisine"){const current=node("kitchenRecordSensors");if(current)current.disabled=false;}}
 }
 function notify(text,bad=false){const el=node("kitchenAdminMessage");if(el){el.textContent=text;el.style.color=bad?"#a32929":"#176b3a"}}
 async function action(name,data){
  if(busy)return;busy=true;try{const res=await api(name,"POST",data);await load();notify("Enregistré.");return res}
  catch(err){notify(err.message,true)}finally{busy=false}
 }
 const attr=(o,k)=>e(o[k]);
 function renderCollectionSchedules(s){
  const rooms=s.rooms.filter(r=>!r.archived_at&&!r.deleted_at);
  return '<div class="card"><h2>Programmation des relevés</h2>'+
   '<p class="muted">Chaque chambre a sa propre programmation. Les relevés automatiques se font sur le serveur, même lorsque le site est fermé. En mode intervalle, ils sont effectués jour et nuit. Les heures fixes suivent l’heure de Paris. La saisie manuelle reste disponible.</p>'+
   '<p id="kitchenScheduleStatus" class="status" role="status" aria-live="polite"></p>'+
   (rooms.length?rooms.map(r=>{
    const sensor=(s.connected||[]).find(d=>d.room_id===r.id&&d.kind==="cold_room"&&d.provider==="govee");
    const overview=(s.cold_overview||[]).find(d=>d.room_id===r.id);
    const enabled=r.auto_collection_enabled!==false,mode=r.auto_collection_mode==="times"?"times":"interval";
    const interval=r.auto_collection_interval_minutes??10,times=(r.auto_collection_times||[]).join(", ");
    const status=!enabled?"Programmation suspendue":!sensor?"En attente d’un capteur":"Programmation active";
    const last=overview?.last_reading;
    const next=enabled&&sensor&&overview?.next_slot_at?when(overview.next_slot_at):"—";
    return '<section class="card" style="border:1px solid #dce4ea;margin:12px 0"><div class="actions" style="justify-content:space-between"><h3 style="margin:0">'+e(r.label)+'</h3><span class="pill '+(enabled&&sensor?"ok":"warning")+'">'+status+'</span></div>'+
     '<p class="muted">'+(sensor?'Capteur : '+e(sensor.model)+' · '+(last?'Dernier relevé : '+t(last.temperature_c)+' °C · '+when(last.measured_at):"Aucun relevé automatique reçu"):"Aucun capteur associé. Vous pouvez préparer les réglages avant de le connecter.")+'</p>'+
     '<p><strong>Prochain créneau :</strong> '+e(next)+(enabled&&sensor?' <span class="muted">(heure de Paris)</span>':'')+'</p>'+
     '<form data-room-schedule="'+attr(r,"id")+'" class="grid">'+
     '<div><label>Collecte automatique</label><select name="enabled"><option value="yes" '+(enabled?"selected":"")+'>Activée</option><option value="no" '+(!enabled?"selected":"")+'>Suspendue</option></select></div>'+
     '<div><label>Mode de programmation</label><select name="mode"><option value="interval" '+(mode==="interval"?"selected":"")+'>Intervalle régulier (24 h/24)</option><option value="times" '+(mode==="times"?"selected":"")+'>Heures fixes chaque jour</option></select></div>'+
     '<div><label>Intervalle entre deux relevés (minutes)</label><input name="interval_minutes" type="number" min="5" max="1440" step="1" required value="'+e(interval)+'"><p class="muted">De 5 à 1 440 minutes, selon le mode choisi.</p></div>'+
     '<div><label>Heures fixes (HH:MM)</label><input name="times" type="text" maxlength="190" value="'+e(times)+'" placeholder="08:00, 12:00, 18:00"><p class="muted">Séparez les heures par une virgule. Maximum 24 horaires par jour.</p></div>'+
     '<div><button class="btn primary" type="submit">Enregistrer la programmation</button></div></form></section>';
   }).join(""):'<p>Aucune chambre froide active.</p>')+'</div>';
 }
 async function saveCollectionSchedule(form,values){
  if(busy)return;
  const status=node("kitchenScheduleStatus"),button=form.querySelector('button[type="submit"]');
  const notifySchedule=(message,bad=false)=>{const el=node("kitchenScheduleStatus")||status;if(el){el.textContent=message;el.style.color=bad?"#a32929":"#176b3a";}};
  const interval=Number(values.interval_minutes),times=String(values.times||"").split(/[,;\s]+/).map(v=>v.trim()).filter(Boolean);
  if(!Number.isInteger(interval)||interval<5||interval>1440||times.length>24||times.some(v=>!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v))||(values.mode==="times"&&!times.length)){
   notifySchedule("Vérifiez la fréquence (5 à 1 440 min) et les horaires HH:MM, séparés par des virgules.",true);return;
  }
  const roomName=snapshot?.rooms.find(r=>r.id===form.dataset.roomSchedule)?.label||"Chambre froide";
  busy=true;if(button)button.disabled=true;notifySchedule("Enregistrement de la programmation…");
  try{
   await api("save-room-collection-schedule","POST",{id:form.dataset.roomSchedule,enabled:values.enabled==="yes",mode:values.mode,interval_minutes:interval,times});
   await load();notifySchedule("Programmation enregistrée — "+roomName+".");
  }catch(err){notifySchedule(err.message,true)}finally{busy=false;if(button)button.disabled=false}
 }
function cleaningSections(tasks,optional,unscheduled=[]){
 const categories=[
  ["preparation","Préparation et hygiène",["Plans de travail","Bacs à légumes","Lave-mains"]],
  ["plonge","Plonge et vaisselle",["Lave-vaisselle","Bacs à vaisselle","Supports à couverts","Chauffe-assiettes","Nettoyage de la plonge","Nettoyage du lave-vaisselle"]],
  ["cuisson","Cuisson et remise en température",["Fours de remise en température","Bain-marie","Micro-ondes","Hottes et grilles","Friteuse / huile","Friteuse","Nettoyage des fours"]],
  ["froid","Froid et rangement",["Meubles réfrigérés","Armoires","Congélateur"]],
  ["service","Distribution et salle de restaurant",["Chariots de service","Tables","Caisse","Salle de restaurant","Table des condiments","Chaises","Cafetières","Point d’eau du self","Nettoyage de la ligne de self"]],
  ["locaux","Sols, locaux et déchets",["Poubelles","Sol","Sols de cuisine et siphons","Carrelages"]],
  ["sanitaires","Sanitaires et vestiaires",["Sanitaires","Vestiaires"]]
 ];
 const normalize=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[’‘]/g,"'").trim().replace(/\s+/g," ").toLowerCase();
 const byLabel=new Map(),groups=categories.map(([key,title,labels])=>{
  const group={key,title,tasks:[],optional:[],unscheduled:[]};
  for(const label of labels)byLabel.set(normalize(label),group);
  return group;
 });
 const other={key:"other",title:"Autres tâches",tasks:[],optional:[],unscheduled:[]};
 for(const task of tasks)(byLabel.get(normalize(task.label))||other).tasks.push(task);
 for(const task of optional)(byLabel.get(normalize(task.label))||other).optional.push(task);
 for(const task of unscheduled)(byLabel.get(normalize(task.label))||other).unscheduled.push(task);
 return [...groups,other].filter(g=>g.tasks.length||g.optional.length||g.unscheduled.length);
}

function isRetiredCleaningTask(t){
 return ["Nettoyage de la ligne de self","Nettoyage de la plonge","Nettoyage des fours","Nettoyage du lave-vaisselle"].includes(t.label)&&
 (t.starts_on==="2026-11-19"||(t.active===false&&t.description==="Remplacée par les lignes détaillées du protocole 7."));
}
 function cleaningAdminRows(settings,report,day,today){
  const checks=new Map((report.checks||[]).map(c=>[c.task_id,c]));
  const records=new Map((settings||[]).map(t=>[t.id,t]));
  for(const t of report.tasks||[])if(!records.has(t.id))records.set(t.id,t);
  for(const c of report.checks||[])if(!records.has(c.task_id))records.set(c.task_id,{id:c.task_id,label:"Tâche historique",active:false,scheduled:false});
  return [...records.values()].map(task=>{
   const check=checks.get(task.id)||null;
   const active=task.active!==false&&(!task.starts_on||task.starts_on<=day)&&(!task.ends_on||task.ends_on>=day);
   const scheduled=active&&task.scheduled===true;
   const optional=active&&task.recurrence==="on_demand"&&!scheduled;
   const state=check?(check.photo_bytes>0?"photo":"legacy"):scheduled?(day<today?"pending_past":day>today?"future":"pending"):optional?"optional":active?"not_due":"inactive";
   return {...task,check,active,scheduled,optional,state,retired:isRetiredCleaningTask(task)};
  });
 }
 function cleaningAdminFilter(rows,filter){
  return rows.filter(r=>(!filter.agent||(r.assigned_staff||[]).includes(filter.agent)||r.check?.performed_by===filter.agent)&&(!filter.recurrence||r.recurrence===filter.recurrence)&&(!filter.state||(filter.state==="done"?["photo","legacy"].includes(r.state):filter.state==="todo"?["pending","pending_past","future"].includes(r.state):r.state===filter.state)));
 }
 const cleaningStateLabels={photo:"Validée · Photo",legacy:"Validée · Sans photo ancienne",pending:"À réaliser",pending_past:"Non validée",future:"Prévue",optional:"Selon utilisation",not_due:"Non prévue ce jour",inactive:"Désactivée / hors période"};
 function cleaningMatrix(rows,employees,day,today,editable){
  const tasks=rows.filter(t=>t.active&&!t.retired).sort((a,b)=>a.label.localeCompare(b.label,"fr"));
  const staffList=(employees||[]).filter(a=>a.active||tasks.some(t=>(t.assigned_staff||[]).includes(a.id)));
  const box=(task,label,checked,available=true,presetKey='',presetValue='')=>'<input type="checkbox" aria-label="'+e(task.label+" - "+label)+'" data-matrix-edit="'+e(task.id)+'" data-matrix-key="'+e(presetKey)+'" data-matrix-value="'+e(presetValue)+'"'+(checked?' checked':'')+(editable&&day>=today&&available?'':' disabled')+'>';
  return '<div class="card"><style>.trt-matrix{border-collapse:collapse;min-width:720px;width:100%;font-size:13px}.trt-matrix th,.trt-matrix td{padding:9px;border:1px solid #dce4e9;text-align:center}.trt-matrix th:first-child{text-align:left;min-width:180px}.trt-matrix thead th{background:#f2f5f7}.trt-matrix input{width:18px;height:18px;cursor:pointer}.trt-matrix input:disabled{cursor:default}</style><h3>Tableau de répartition des tâches</h3><p class="muted">Une ligne par tâche, avec son salarié et sa périodicité. Cliquez sur une case pour ouvrir la fiche et enregistrer le changement. Plusieurs salariés peuvent être cochés pour une même tâche. Une seule photo de validation est requise par tâche et par jour.</p>'+
   '<div style="overflow-x:auto"><table class="trt-matrix"><thead><tr><th>Tâche</th><th>Commune</th>'+staffList.map(a=>'<th>'+e(a.name)+'</th>').join("")+'<th>Quotidienne</th><th>Hebdomadaire</th><th>À chaque vacances</th><th>Autre</th></tr></thead><tbody>'+
   tasks.map(t=>'<tr><th scope="row">'+e(t.label)+'</th><td>'+box(t,"Commune",!(t.assigned_staff||[]).length,true,"assigned_staff","shared")+'</td>'+staffList.map(a=>'<td>'+box(t,a.name,(t.assigned_staff||[]).includes(a.id),true,"assigned_staff",a.id)+'</td>').join("")+
     '<td>'+box(t,"Quotidienne",t.recurrence==="daily",true,"recurrence","daily")+'</td><td>'+box(t,"Hebdomadaire",t.recurrence==="weekly",true,"recurrence","weekly")+'</td><td>'+box(t,"À chaque vacances",t.recurrence==="vacation",true,"recurrence","vacation")+'</td><td>'+e(t.recurrence==="monthly"?"Mensuelle":t.recurrence==="once"?"Ponctuelle":t.recurrence==="on_demand"?"Selon utilisation":"—")+'</td></tr>').join("")+
   '</tbody></table></div><p class="muted">Les tâches « À chaque vacances » sont programmées le dernier jour ouvré avant le début des vacances. Saisissez les dates ci-dessous pour activer cette périodicité.</p></div>';
 }
 function cleaningAdminMarkup(rows,{day,today,filter,canManage,staffName,scheduleLabel}){
  const operational=rows.filter(r=>!r.retired),due=operational.filter(r=>r.scheduled),validated=due.filter(r=>r.check).length,photos=rows.filter(r=>r.state==="photo").length,active=operational.filter(r=>r.active||r.check),percent=due.length?Math.round(validated/due.length*100):0;
  const filtered=cleaningAdminFilter(operational,filter),visible=filtered.filter(r=>r.active||r.check),inactive=filtered.filter(r=>!r.active&&!r.check);
  const archived=cleaningAdminFilter(rows.filter(r=>r.retired&&(r.scheduled||r.check)),filter);
  const line=r=>'<div class="ka-task-row"><div class="ka-task-main"><strong>'+e(r.label)+'</strong><small>'+e(scheduleLabel(r))+'</small><small>Responsable : '+e((r.assigned_staff||[]).length?r.assigned_staff.map(staffName).join(", "):"Commune")+'</small></div><div class="ka-task-status"><span class="ka-task-pill '+(r.check?"ka-done":r.state==="pending_past"?"ka-missed":"")+'">'+e(cleaningStateLabels[r.state])+'</span>'+(r.check?'<small>Par '+e(staffName(r.check.performed_by))+' · '+e(when(r.check.performed_at))+'</small>':'')+'</div><div class="ka-task-buttons">'+(canManage&&r.state==="photo"?'<button type="button" class="btn secondary" data-admin-task-photo="'+e(r.check.id)+'">Voir la photo</button>':'')+(canManage&&!r.retired&&day>=today?'<button type="button" class="btn secondary" data-edit-admin-task="'+e(r.id)+'">Modifier</button>':'')+'</div></div>';
  const frequencyLabels={daily:"Quotidienne",weekly:"Hebdomadaire",monthly:"Mensuelle",once:"Ponctuelle",on_demand:"Selon utilisation",vacation:"À chaque vacances"};
  const groups=filter.sort==="agent"||filter.sort==="recurrence"
    ?Array.from(visible.reduce((map,r)=>{
      const key=filter.sort==="agent"?(r.assigned_staff||[]).slice().sort().join(","):String(r.recurrence||"");
      if(!map.has(key))map.set(key,{key,title:filter.sort==="agent"?(key?key.split(",").map(staffName).join(", "):"Tâches communes"):(frequencyLabels[key]||"Autre périodicité"),tasks:[]});
      map.get(key).tasks.push(r);return map;
    },new Map()).values()).sort((a,b)=>a.title.localeCompare(b.title,"fr"))
    :cleaningSections(visible,[],[]);
  return '<div class="ka-task-summary"><div><small>Planning actif / historique</small><strong>'+active.length+'</strong></div><div><small>Validées / prévues</small><strong>'+validated+' / '+due.length+'</strong></div><div><small>Photos archivées</small><strong>'+photos+'</strong></div><div><small>Avancement obligatoire</small><strong>'+(due.length?percent+' %':'—')+'</strong></div></div>'+
   '<p class="muted">'+filtered.length+' tâche(s) correspondant aux filtres. Les tâches selon utilisation et non prévues ne comptent pas dans les obligations du jour.</p>'+
   groups.map(g=>{const due=g.tasks.filter(r=>r.scheduled),done=due.filter(r=>r.check).length;return '<section class="ka-task-group"><header><h3>'+e(g.title)+'</h3><span>'+done+' / '+due.length+' prévues validées</span></header>'+g.tasks.map(line).join("")+'</section>';}).join("")+
   (inactive.length?'<details class="ka-task-group"><summary>'+inactive.length+' tâche(s) désactivée(s) ou hors période</summary>'+inactive.map(line).join("")+'</details>':'')+
   (archived.length?'<details class="ka-task-group"><summary>Ancien planning archivé · '+archived.length+' tâche(s)</summary><p class="muted" style="padding:0 14px">Historique conservé avec les photos, sans possibilité de modification.</p>'+archived.map(line).join("")+'</details>':'')+
   (!filtered.length&&!archived.length?'<p class="muted">Aucune tâche ne correspond à cette sélection.</p>':'');
 }
 let cleaningDate="",cleaningFilter={agent:"",state:"",recurrence:"",sort:"category"},cleaningLoaded=null,cleaningEpoch=0,cleaningVacations=[];
 const cleaningSession=()=>localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
 const cleaningToday=()=>window.KitchenUI.today();
 function cleaningNextDay(day){return new Date(Date.parse(day+"T12:00:00Z")+86400000).toISOString().slice(0,10);}
 async function cleaningGet(action,params,initial=cleaningSession()){
  if(!initial||cleaningSession()!==initial)throw Error("Session modifiée. Reconnectez-vous.");
  const response=await fetch(API+"?"+new URLSearchParams({action,...params}),{headers:{"x-admin-session":initial},cache:"no-store"});
  if(!response.ok){const j=await response.json().catch(()=>({}));throw Error(j.error||"Service indisponible");}
  if(cleaningSession()!==initial)throw Error("Session modifiée. Reconnectez-vous.");
  return response;
 }
 function cleaningFeedback(message,bad=false){const el=node("kitchenTaskFeedback");if(el){el.textContent=message;el.style.color=bad?"#a32929":"#176b3a";}else notify(message,bad);}
 function renderCleaningAdmin(){
  const target=node("kitchenTaskList"),date=node("kitchenTasksReportDate")?.value;
  if(!target||!cleaningLoaded||cleaningLoaded.day!==date||cleaningLoaded.session!==cleaningSession())return;
  target.innerHTML=cleaningMatrix(cleaningLoaded.rows,snapshot.staff,date,cleaningToday(),snapshot.me.scope==="admin")+cleaningAdminMarkup(cleaningLoaded.rows,{day:date,today:cleaningToday(),filter:cleaningFilter,canManage:snapshot.me.scope==="admin",staffName:staff,scheduleLabel:window.KitchenUI.scheduleLabel});
 }
 async function refreshCleaningAdmin(){
  const target=node("kitchenTaskList"),date=node("kitchenTasksReportDate")?.value;
  if(!target)return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"")||!Number.isFinite(Date.parse(date+"T12:00:00Z"))){target.textContent="Choisissez une date valide.";return;}
  const epoch=++cleaningEpoch,session=cleaningSession(),owner=snapshot,manage=owner.me.scope==="admin";cleaningDate=date;cleaningLoaded=null;target.textContent="Chargement du planning et des preuves…";
  try{
   const [report,settings,vacationData]=await Promise.all([cleaningGet("task-report",{date},session).then(r=>r.json()),manage?cleaningGet("task-settings",{date},session).then(r=>r.json()).then(r=>r.tasks):Promise.resolve([]),manage?cleaningGet("task-vacations",{},session).then(r=>r.json()):Promise.resolve({periods:[]})]);
   if(epoch!==cleaningEpoch||target!==node("kitchenTaskList")||snapshot!==owner||session!==cleaningSession())return;
   if(!Array.isArray(report.tasks)||!Array.isArray(report.checks)||!Array.isArray(settings)||report.date!==date)throw Error("Réponse de planning invalide.");
   cleaningVacations=vacationData.periods||[];
  const dates=node("kitchenVacationDates");if(dates)dates.value=cleaningVacations.map(p=>p.start_date+","+p.end_date).join("\n");
  cleaningLoaded={day:date,session,settings,report,rows:cleaningAdminRows(settings,report,date,cleaningToday())};renderCleaningAdmin();
  }catch(err){if(epoch===cleaningEpoch&&target===node("kitchenTaskList"))target.textContent="Impossible de charger le planning : "+err.message;}
 }
 function cleaningPanel(s,day){
  const nextPlan=s.task_plan_next,hasExpandedPlan=(nextPlan?.tasks.length||0)>(s.task_plan?.tasks.length||0);
  const date=cleaningDate||(hasExpandedPlan?nextPlan.date:day),manage=s.me.scope==="admin";
  const option=(value,label,selected)=>'<option value="'+e(value)+'"'+(value===selected?' selected':'')+'>'+e(label)+'</option>';
  return '<div class="card"><h2>Tâches de nettoyage</h2><p class="muted">Planning par rubrique, suivi des validations et preuves photographiques.</p>'+
   '<div class="ka-task-toolbar"><label>Date du suivi<input id="kitchenTasksReportDate" type="date" value="'+e(date)+'"></label><label>Salarié (responsable ou ayant validé)<select id="kitchenTaskAgent">'+option("","Tous les salariés",cleaningFilter.agent)+s.staff.map(a=>option(a.id,a.name,cleaningFilter.agent)).join("")+'</select></label><label>Périodicité<select id="kitchenTaskRecurrence">'+[["","Toutes les périodicités"],["daily","Quotidienne"],["weekly","Hebdomadaire"],["monthly","Mensuelle"],["once","Ponctuelle"],["on_demand","Selon utilisation"],["vacation","À chaque vacances"]].map(([k,v])=>option(k,v,cleaningFilter.recurrence)).join("")+'</select></label><label>Classer par<select id="kitchenTaskSort">'+[["category","Catégorie"],["agent","Salarié"],["recurrence","Périodicité"]].map(([k,v])=>option(k,v,cleaningFilter.sort)).join("")+'</select></label><label>État<select id="kitchenTaskState">'+[["","Tous les états"],["todo","À réaliser / prévues"],["done","Validées"],["photo","Avec photo"],["legacy","Anciennes sans photo"],["optional","Selon utilisation"],["not_due","Non prévues"],["inactive","Désactivées"]].map(([k,v])=>option(k,v,cleaningFilter.state)).join("")+'</select></label></div>'+
   '<div class="actions"><button type="button" class="btn secondary" data-cleaning-date="today">Aujourd’hui</button><button type="button" class="btn secondary" data-cleaning-date="tomorrow">Demain</button><button type="button" class="btn secondary" id="kitchenTasksRefresh">Actualiser</button><button class="btn primary" type="button" id="kitchenTasksPdf">Exporter le PDF du nettoyage</button>'+(manage?'<button class="btn secondary" type="button" id="kitchenTasksPhotos">Consulter les photos</button><button class="btn primary" type="button" data-add-admin-task>Ajouter une tâche</button>':'')+'</div>'+
   (s.task_plan_next?.tasks.length?'<div class="ka-task-note">Nouveau planning de '+s.task_plan_next.tasks.length+' tâches à partir du '+e(s.task_plan_next.date.split("-").reverse().join("/"))+'. <button type="button" class="btn secondary" data-cleaning-date="tomorrow">Voir le nouveau planning</button></div>':'')+
   (manage?'<details class="card" style="margin:12px 0"><summary><strong>Calendrier des vacances scolaires du collège</strong></summary><p class="muted">Une période par ligne : premier jour sans cours, dernier jour des vacances (inclus), séparés par une virgule. Les tâches « À chaque vacances » seront prévues le dernier jour ouvré avant le premier jour sans cours (lundi à vendredi). Vérifiez les journées de travail effectives lors de la réunion TRT.</p><textarea id="kitchenVacationDates" rows="5" spellcheck="false" placeholder="AAAA-MM-JJ,AAAA-MM-JJ" style="width:100%;margin:12px 0"></textarea><div class="actions"><button type="button" class="btn primary" id="kitchenVacationSave">Enregistrer les vacances</button></div><p class="muted">Ce calendrier est propre aux tâches de cuisine et ne modifie pas les horaires de veille de la tablette.</p></details>':'')+
    '<p id="kitchenTaskFeedback" class="status" role="status"></p><div id="kitchenTaskList" aria-live="polite">Chargement du planning…</div></div>';
 }
 function render(){
 const section=currentKitchenPage();
 if(!snapshot||!section)return;
 const settings=section!=="cuisine",tabs=kitchenPages[section].filter(([key])=>key!=="tablet"||snapshot.me.scope==="admin");
 kitchenTab=selectedTabs[section];if(!tabs.some(([key])=>key===kitchenTab))kitchenTab=tabs[0][0];
 const s={...snapshot,tasks:(snapshot.tasks||[]).filter(t=>!isRetiredCleaningTask(t))},latestCold=new Map();
 for(const r of s.cold)if(!latestCold.has(r.room_id))latestCold.set(r.room_id,r);
 const alerts=[...latestCold.values()].filter(r=>r.is_alert).length+s.reheats.filter(r=>r.status==="alerte").length;
 const followedByGood=r=>s.cold.some(next=>next.room_id===r.room_id&&!next.is_alert&&new Date(next.measured_at)>new Date(r.measured_at));
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const done=new Set(s.checks.filter(x=>x.performed_on===day).map(x=>x.task_id));
 const roomname=id=>s.rooms.find(x=>x.id===id)?.label||"Chambre";
 const rows=(list,columns)=>'<div class="table"><table><thead><tr>'+columns.map(c=>'<th>'+c[0]+'</th>').join("")+'</tr></thead><tbody>'+list.map(x=>'<tr>'+columns.map(c=>'<td>'+c[1](x)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
 node("content").innerHTML='<div class="grid"><div class="card"><div class="muted">Chambres froides</div><div class="kpi">'+s.rooms.length+'</div></div><div class="card"><div class="muted">Cycles en cours</div><div class="kpi">'+s.reheats.filter(x=>x.status==="en_cours").length+'</div></div><div class="card"><div class="muted">Anomalies actuellement signalées</div><div class="kpi">'+alerts+'</div></div><div class="card"><div class="muted">Tâches du jour</div><div class="kpi">'+s.tasks.filter(x=>done.has(x.id)).length+'/'+s.tasks.length+'</div></div></div>'+
 '<div class="card"><h2>Gestion Cuisine</h2><p class="muted">Suivi HACCP : relevés manuels, remises en température, tâches et actions correctives. Les mesures enregistrées ne sont pas modifiables.</p><div class="actions"><a class="btn primary" href="../../cuisine/" target="_blank" rel="noopener">Ouvrir l’espace Cuisine</a><button class="btn primary" id="kitchenReload">Actualiser les températures</button><button class="btn secondary" id="kitchenRecordSensors">Enregistrer un relevé Govee</button><button class="btn secondary" id="kitchenCsv">Exporter CSV</button></div><p id="kitchenAdminMessage" class="status" role="status"></p><div id="kitchenSensorReport" aria-live="polite"></div></div>'+
 '<div class="card"><h2>Agents de cuisine</h2><p class="muted">Comptes rattachés aux salariés existants. Définissez un PIN individuel de 6 à 8 chiffres pour activer l’accès.</p>'+s.staff.map(x=>'<div class="data-row"><div><strong>'+e(x.name)+'</strong><div class="muted">Salarié : '+(x.personnel_id?"rattaché":"non rattaché")+' · '+(x.active?"Actif":"Inactif")+'</div></div><form data-kitchen-pin="'+attr(x,"id")+'"><label>Définir / renouveler le PIN</label><input name="pin" required type="password" inputmode="numeric" pattern="[0-9]{6,8}" minlength="6" maxlength="8" autocomplete="new-password"><button class="btn primary" type="submit">Enregistrer le PIN</button></form><button class="btn secondary" type="button" data-kitchen-active="'+attr(x,"id")+'" data-next="'+(!x.active)+'">'+(x.active?"Désactiver":"Activer")+'</button></div>').join("")+'</div>'+
 '<div class="card"><h2>Chambres froides — noms et seuils</h2><p class="muted">Le renommage ne change pas les mesures déjà enregistrées.</p>'+
 s.rooms.filter(x=>!x.deleted_at&&!x.archived_at).map(x=>'<form data-room-edit="'+attr(x,"id")+'" class="grid"><div><label>Chambre '+x.room_number+' · '+e(x.room_type)+'</label><input name="label" required maxlength="80" value="'+attr(x,"label")+'"></div><div><label>Minimum °C (facultatif)</label><input type="number" step="0.1" name="min_c" value="'+(x.min_c===null?"":e(x.min_c))+'"></div><div><label>Maximum °C</label><input type="number" step="0.1" name="max_c" required value="'+e(x.max_c)+'"></div><div><button type="submit" class="btn primary">Renommer / enregistrer</button></div><div><button type="button" class="btn secondary" data-archive-room="'+attr(x,"id")+'">Archiver cette chambre</button></div></form>').join("")+
 '<h3>Chambres archivées et suppressions sécurisées</h3><p class="muted">Une chambre peut être supprimée moins de 24 heures après création OU après une année complète d’archivage. Un code temporaire envoyé à l’adresse autorisée est obligatoire. Les anciens relevés restent conservés.</p>'+
 s.rooms.filter(x=>!x.deleted_at).map(x=>{const created=new Date(x.created_at).getTime(),archived=x.archived_at?new Date(x.archived_at):null,eligible=Date.now()-created<86400000||!!(archived&&Date.now()>=new Date(archived.setUTCFullYear(archived.getUTCFullYear()+1)).getTime());return '<div class="data-row"><div><strong>'+e(x.label)+'</strong><div class="muted">Créée le '+when(x.created_at)+(x.archived_at?' · Archivée le '+when(x.archived_at):' · Active')+'</div></div><button type="button" class="btn secondary" data-delete-room="'+attr(x,"id")+'" '+(eligible?'':'disabled title="Délai minimal non atteint"')+'>'+(eligible?'Demander la suppression':'Suppression indisponible')+'</button></div>'}).join("")+
 '<h3>Référencer une nouvelle chambre</h3><form id="kitchenAddRoom" class="grid"><div><label>Type</label><select name="room_type"><option value="positive">Positive</option><option value="negative">Négative</option></select></div><div><label>Numéro</label><input required name="room_number" type="number" min="1" max="99"></div><div><label>Désignation</label><input required name="label" maxlength="80"></div><div><label>Minimum °C (facultatif)</label><input name="min_c" type="number" step="0.1" min="-50" max="40"></div><div><label>Maximum °C</label><input required name="max_c" type="number" step="0.1" min="-50" max="40"></div><div><button class="btn primary" type="submit">Ajouter cette chambre</button></div></form></div>'+
 '<div class="card"><h2>Fours</h2><p class="muted">Ajoutez autant de fours que nécessaire (numéros 1 à 99) et modifiez leurs noms.</p>'+
 (s.ovens||[]).map(x=>'<form data-oven-edit="'+attr(x,"id")+'" class="grid"><div><label>Four n° '+x.oven_number+'</label><input name="label" required maxlength="80" value="'+attr(x,"label")+'"></div><div><button type="submit" class="btn primary">Renommer ce four</button></div></form>').join("")+
 '<form id="kitchenAddOven" class="grid"><div><label>Numéro du nouveau four</label><input type="number" name="oven_number" min="1" max="99" required></div><div><label>Désignation</label><input name="label" required maxlength="80" placeholder="Ex. Four vapeur"></div><div><button class="btn primary" type="submit">Ajouter un four</button></div></form></div>'+
 '<div class="card"><h2>Types de plats</h2><p class="muted">Désignations proposées dans la remise en température.</p>'+
 (s.dishes||[]).map(x=>'<form data-dish-edit="'+attr(x,"id")+'" class="grid"><div><label>Type de plat</label><input name="label" required maxlength="80" value="'+attr(x,"label")+'"></div><div><button type="submit" class="btn primary">Renommer ce type</button></div></form>').join("")+
 '<form id="kitchenAddDish" class="grid"><div><label>Nouveau type de plat</label><input name="label" required maxlength="80" placeholder="Ex. Poisson"></div><div><button class="btn primary" type="submit">Ajouter un type de plat</button></div></form></div>'+
 '<div class="card"><h2>Valeurs par défaut</h2><p class="muted">Les équipements et catégories sont présélectionnés dans Cuisine. Les températures ci-dessous restent des cibles, jamais des mesures enregistrées automatiquement.</p>'+
 '<form id="kitchenSaveDefaults" class="grid">'+
 '<div><label>Chambre froide par défaut</label><select name="default_cold_room_id" required>'+s.rooms.filter(x=>!x.archived_at&&!x.deleted_at).map(x=>'<option value="'+attr(x,"id")+'" '+(s.defaults?.default_cold_room_id===x.id?"selected":"")+'>'+e(x.label)+'</option>').join("")+'</select></div>'+
 '<div><label>Four par défaut</label><select name="default_oven_id" required>'+(s.ovens||[]).map(x=>'<option value="'+attr(x,"id")+'" '+(s.defaults?.default_oven_id===x.id?"selected":"")+'>'+e(x.label)+'</option>').join("")+'</select></div>'+
 '<div><label>Type de plat par défaut</label><select name="default_dish_type_id" required>'+(s.dishes||[]).map(x=>'<option value="'+attr(x,"id")+'" '+(s.defaults?.default_dish_type_id===x.id?"selected":"")+'>'+e(x.label)+'</option>').join("")+'</select></div>'+
 '<div><label>Cible au départ (°C)</label><input name="target_start_c" type="number" step="0.1" min="-10" max="20" required value="'+e(s.defaults?.target_start_c??2)+'"></div>'+
 '<div><label>Cible minimale en fin (°C)</label><input name="target_end_c" type="number" step="0.1" min="63" max="120" required value="'+e(s.defaults?.target_end_c??63)+'"></div>'+
 '<div><label>Rappel (minutes)</label><input name="reminder_minutes" type="number" min="1" max="60" required value="'+e(s.defaults?.reminder_minutes??55)+'"></div>'+
 '<div><button class="btn primary" type="submit">Enregistrer les valeurs par défaut</button></div></form></div>'+
 '<div class="card"><h2>Thermomètres connectés</h2><p class="muted">Govee : connexion via l’API officielle (capteurs Wi-Fi compatibles uniquement). Les sondes Testo 104-IR / 104-IR BT sont référencées pour une intégration ultérieure. Les relevés manuels restent disponibles.</p>'+
 '<div class="card" style="background:#f0f6f4;border:2px solid #8fbeb3"><h3 style="font-size:19px">Connexion Govee — une seule clé pour tous vos thermomètres</h3><p class="muted">Saisissez la clé API de votre compte Govee Home ici, une seule fois. Elle est conservée chiffrée et n’est jamais montrée dans le navigateur après l’enregistrement.</p><form id="kitchenGoveeKey"><label for="kitchenGoveeApiKey">Votre unique clé API Govee</label><div class="grid"><div><input id="kitchenGoveeApiKey" type="password" name="api_key" required minlength="10" maxlength="240" autocomplete="new-password" placeholder="Collez votre clé API Govee ici"></div><div><button class="btn primary" type="submit" id="kitchenGoveeSaveAndTest">Enregistrer la clé et tester mes appareils</button></div></div></form><p id="kitchenGoveeKeyStatus" role="status" style="font-weight:700">'+(s.account?.govee_key_configured?'Clé enregistrée · prête pour le test des appareils.':'Aucune clé enregistrée · connexion non activée.')+'</p><div class="actions"><button type="button" id="kitchenGoveeQuickTest" class="btn secondary" '+(s.account?.govee_key_configured?'':'disabled')+'>Tester la connexion et récupérer les données</button></div><div id="kitchenGoveeTestResult" aria-live="polite"></div></div>'+
 '<div class="actions"><button id="kitchenGoveeDiscover" class="btn primary" type="button">Rechercher et tester les sondes</button></div><p id="kitchenGoveeActionStatus" role="status" aria-live="polite"></p><div id="kitchenGoveeDiscovered" aria-live="polite"></div>'+ 
 '<div class="card" style="background:#f5f7fa;border:1px solid #dce3eb"><h3>H5192 — thermomètre alimentaire à deux sondes</h3><p class="muted">Le H5192 n’expose pas actuellement les deux températures à cœur via la clé de l’API publique Govee. Un connecteur distinct utilisant une passerelle Home Assistant communautaire est à étudier. La saisie manuelle reste obligatoire tant que la connexion des sondes n’a pas été validée sur votre matériel.</p></div>'+
 '<h3>Pour plus tard : sondes de plats Testo</h3><p class="muted">Le testo 104-IR classique n’est pas une sonde API. Le 104-IR BT transmet à Testo Smart, mais aucune connexion automatique à ce site n’est activée. Il faut continuer à mesurer et saisir manuellement la température à cœur.</p>'+
 '<form id="kitchenProbeRegister" class="grid"><div><label>Désignation de la sonde</label><input name="label" required minlength="2" maxlength="80" placeholder="Ex. Sonde cuisine 1"></div><div><label>Modèle Testo</label><select name="model"><option value="testo 104-IR">testo 104-IR (manuel)</option><option value="testo 104-IR BT">testo 104-IR BT (application Testo Smart)</option></select></div><div><button class="btn secondary" type="submit">Référencer la sonde pour plus tard</button></div></form>'+
 ((s.connected||[]).filter(d=>d.kind==="food_probe").map(d=>'<div class="data-row"><strong>'+e(d.label)+'</strong><span class="muted">'+e(d.model)+' · Connexion au site non disponible</span></div>').join(""))+
 '</div>'+
 renderCollectionSchedules(s)+
 '<div class="card"><h2>Derniers relevés des chambres</h2><p class="muted">Choisissez une chambre. Le tableau affiche 50 lignes par page, mais les exports récupèrent l’intégralité de l’historique filtré.</p>'+
 '<div class="grid"><div><label for="adminColdRoomSelector">Chambre froide à consulter</label><select id="adminColdRoomSelector"><option value="">Toutes les chambres</option>'+s.rooms.map(r=>'<option value="'+attr(r,"id")+'" '+(selectedColdRoom===r.id?"selected":"")+'>'+e(r.label)+'</option>').join("")+'</select></div><div><label>Exporter les résultats</label><div class="actions"><button type="button" class="btn secondary" data-admin-cold-export="csv">Exporter CSV</button><button type="button" class="btn secondary" data-admin-cold-export="pdf">Exporter PDF</button></div></div></div>'+
 (coldHistoryError?'<p class="status err">'+e(coldHistoryError)+'</p>':'')+
 '<div class="muted">'+coldHistoryTotal+' relevé(s) trouvé(s) · page '+(Math.floor(coldHistoryOffset/50)+1)+'</div>'+
 rows(coldHistory,[["Date / heure",x=>when(x.measured_at)],["Chambre",x=>e(roomname(x.room_id))],["Température",x=>t(x.temperature_c)+" °C"],["Source",x=>x.source==="govee_cloud"?"Capteur Govee":e(staff(x.taken_by))],["Résultat",x=>'<span class="pill '+(x.is_alert?"warning":"ok")+'">'+(x.is_alert?(followedByGood(x)?"Ancien écart · recontrôlé":"Hors seuil"):"Dans la plage")+'</span>'],["",x=>'<button class="btn secondary" data-corrective="chambre_froide" data-id="'+attr(x,"id")+'">Action corrective</button>']])+
 '<div class="actions"><button class="btn secondary" type="button" data-admin-cold-page="previous" '+(coldHistoryOffset===0?'disabled':'')+'>Précédent</button><button class="btn secondary" type="button" data-admin-cold-page="next" '+(coldHistoryOffset+50>=coldHistoryTotal?'disabled':'')+'>Suivant</button></div></div>'+
 '<div class="card"><h2>Remises en température · parcours chambre → four</h2>'+rows(s.reheats.slice(0,40),[["Départ",x=>when(x.started_at)],["Parcours",x=>e(x.cold_room_label_snapshot||s.rooms.find(r=>r.id===x.cold_room_id)?.label||"Chambre non renseignée")+" → "+e(x.oven_label_snapshot||s.ovens?.find(r=>r.id===x.oven_id)?.label||("Four "+x.oven_number))],["Type de plat",x=>e(x.dish_type_label_snapshot||s.dishes?.find(d=>d.id===x.dish_type_id)?.label||"Non renseigné")],["Évolution",x=>t(x.start_temperature_c)+" → "+(x.end_temperature_c==null?"—":t(x.end_temperature_c))+" °C"+(x.end_temperature_c==null?"":" (+"+t(Number(x.end_temperature_c)-Number(x.start_temperature_c))+" °C)")],["Rappel",x=>when(x.due_at)],["Évaluation",x=>x.status==="alerte"?"Température hors cible":x.status==="en_cours"?"En cours":"Température cible atteinte"],["Contrôle horaire",x=>x.ended_at?(new Date(x.ended_at)>new Date(x.due_at)?"Relevé après le rappel":"Relevé avant le rappel"):"Contrôle en cours"],["",x=>x.status==="alerte"?'<button class="btn secondary" data-corrective="remise_en_temperature" data-id="'+attr(x,"id")+'">Action corrective</button>':""]])+'</div>'+
 cleaningPanel(s,day)+
 '<div class="card"><h2>Journal des relevés invalidés</h2><p class="muted">Historique d’audit uniquement : ces valeurs ne comptent plus dans les résultats HACCP ni dans les exports standards.</p>'+rows((s.invalidated||[]),[["Mesure d’origine",x=>when(x.measured_at)],["Chambre",x=>e(roomname(x.room_id))],["Valeur initiale",x=>t(x.temperature_c)+" °C"],["Correction",x=>when(x.invalidated_at)],["Motif",x=>e(x.invalidation_reason)],["Par",x=>e(x.invalidated_by)]])+'</div>'+
 '<div class="card"><h2>Actions correctives enregistrées</h2>'+rows(s.notes.slice(0,30),[["Date",x=>when(x.created_at)],["Type",x=>e(x.entity_type)],["Observation",x=>e(x.note)],["Auteur",x=>e(x.created_by)]])+'</div>';
 
 const content=node("content"),all=Array.from(content.children);
 if(!node("kitchen-organized-styles")){
   const css=document.createElement("style");css.id="kitchen-organized-styles";
   css.textContent="#kitchen-tabs{display:flex;gap:8px;flex-wrap:wrap;padding:13px 0 18px}#kitchen-tabs button{border:1px solid #d3dce3;border-radius:9px;padding:11px 15px;font-weight:750;background:#f1f4f6;color:#334657;cursor:pointer}#kitchen-tabs button.active{background:#243447;color:white;border-color:#243447}#content .kitchen-panel[hidden]{display:none!important}#content .kitchen-panel .grid{grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}#content .kitchen-panel form{margin:10px 0 14px}#content .kitchen-panel form label{display:block;font-size:12px;font-weight:700;margin-bottom:7px}#content .kitchen-panel .card{padding:18px}#content .kitchen-panel h2{margin:0 0 9px}#content .kitchen-panel h3{margin:17px 0 9px}#content .kitchen-panel .data-row{padding:11px 0;border-bottom:1px solid #e7edf0}#content .kitchen-panel .data-row:last-child{border:0}#content .kitchen-panel .btn{margin-top:4px}#content .kitchen-section-intro{padding:18px 20px;border:1px solid #dbe4ea;border-radius:12px;background:#f5f8fa;margin-bottom:14px}#content .kitchen-section-intro h2{margin:0 0 5px}#content .kitchen-section-intro p{margin:0;color:#5d6d79;font-size:13px}#content .kitchen-overview-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}#content .kitchen-overview-grid>div{padding:17px;background:#fff;border:1px solid #dce4e9;border-radius:12px}#content .kitchen-overview-grid strong{display:block;font-size:27px;margin:5px 0;color:#243447}#content .kitchen-overview-grid small{color:#607182}#content #kitchen-tabs{position:relative}";
   document.head.append(css);
 }
 const groups={overview:[],govee:[],meater:[],tablet:[],pms:[],schedule:[],records:[],paths:[],equipment:[],cleaning:[],staff:[]};
 let sharedHeader=null;
 for(const el of all){
   if(el.id==="kitchen-tabs")continue;
   const heading=el.querySelector?.("h2")?.textContent||"";
   if(heading.startsWith("Gestion Cuisine"))sharedHeader=el;
   else if(heading.startsWith("Agents de cuisine"))groups.staff.push(el);
   else if(heading.startsWith("Tâches de nettoyage"))groups.cleaning.push(el);
   else if(heading.startsWith("Thermomètres connectés"))groups.govee.push(el);
   else if(heading.startsWith("Programmation des relevés"))groups.schedule.push(el);
   else if(heading.startsWith("Chambres froides")||heading.startsWith("Fours")||heading.startsWith("Types de plats")||heading.startsWith("Valeurs par défaut"))groups.equipment.push(el);
   else if(heading.startsWith("Derniers relevés")||heading.startsWith("Remises en température")||heading.startsWith("Journal des relevés invalidés")||heading.startsWith("Actions correctives"))groups.records.push(el);
   else groups.overview.push(el);
 }
 const header=document.createElement("div");header.id="kitchen-tabs";header.setAttribute("role","tablist");header.setAttribute("aria-label",settings?"Rubriques Paramètres cuisine":"Rubriques Gestion Cuisine");
 for(const [key,label] of tabs){
   const b=document.createElement("button");b.type="button";b.dataset.kitchenTab=key;b.textContent=label;b.setAttribute("role","tab");b.addEventListener("click",()=>{
     const previous=section==="tabletPages"?node("tabletAdminPanel-"+kitchenTab):null;
     if(key!==kitchenTab&&previous?.tabletHasUnsaved?.()){
       if(!confirm("Cette page comporte des modifications non enregistrées. Les abandonner pour changer de page ?"))return;
       previous.tabletDiscard?.();
     }
     chooseKitchenTab(section,key);kitchenTab=key;selectTab();
   });header.append(b);
 }
 if(section==="tabletPages")header.addEventListener("keydown",event=>{
   if(!["ArrowUp","ArrowDown","Home","End"].includes(event.key))return;
   const buttons=Array.from(header.querySelectorAll("button[data-kitchen-tab]"));
   const current=buttons.indexOf(document.activeElement);
   if(current<0)return;
   event.preventDefault();
   const next=event.key==="Home"?0:event.key==="End"?buttons.length-1:(current+(event.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
   buttons[next].click();
   if(buttons[next].getAttribute("aria-selected")==="true")buttons[next].focus();
 });
 // Ne conserver dans le DOM que les rubriques de la page active.
 content.replaceChildren(sharedHeader,header);
 if(settings){
  sharedHeader.querySelector("h2").textContent=section==="tablets"?"Gestion des tablettes":section==="tabletPages"?"Réglages des pages":section==="tabletProfiles"?"Gestion des profils":"Paramètres cuisine";
  sharedHeader.querySelector("p").textContent=section==="tablets"?"Jumelage, diagnostic, alimentation et maintenance des tablettes.":section==="tabletPages"?"Configurez l’affichage et les fonctions de chaque page de la tablette.":section==="tabletProfiles"?"Comptes des salariés, PIN d’identification, badges RFID et prochaines fonctions.":"Configuration des sondes, de la collecte, du plan sanitaire, des équipements et des accès.";
  node("kitchenReload").textContent="Actualiser les paramètres";node("kitchenRecordSensors").remove();
  node("kitchenCsv").remove();
 }
 const shortcuts=sharedHeader.querySelector(".actions"),jump=document.createElement("button");
 jump.type="button";jump.className="btn secondary";jump.textContent=settings?"Relevés et alertes":"Paramètres cuisine";
 jump.addEventListener("click",()=>settings?openKitchenTab("cuisine","records"):show("cuisineSettings"));
 shortcuts.append(jump);
 const intros={overview:["Tableau de bord","Vue rapide sur les contrôles et les tâches du jour."],govee:["Connexion des thermomètres Govee","Une seule clé API pour l’ensemble des capteurs compatibles. Testez les appareils puis associez chaque sonde à sa chambre froide."],meater:["MEATER Pro XL · 3 stations","Paramétrage des douze sondes, connexion Cloud et qualification HACCP."],tablet:["Gestion de la tablette","Jumelage, surveillance, actualisation et configuration de l’affichage à distance."],rfid:["Badges RFID du personnel","Associez les badges d’identification aux profils salariés, avec un lecteur par tablette."],future:["Évolutions RFID prévues","Suivez les fonctions futures sans les confondre avec les lecteurs déjà opérationnels."],pms:["Plan de maîtrise sanitaire","Procédures, responsabilités, contrôles et registre des écarts."],schedule:["Programmation des relevés automatiques","Personnalisez la fréquence ou les heures de collecte de chaque chambre froide."],records:["Historique et anomalies","Températures réellement enregistrées, résultats des remises en température et actions correctives."],paths:["Parcours remises en température","Suivi technique automatique des sondes et historique des mesures, indépendamment du registre HACCP."],equipment:["Configuration des équipements","Nommez vos chambres, fours, plats et définissez les valeurs utilisées par défaut."],cleaning:["Nettoyage et preuves photographiques","Consultez et modifiez les tâches programmées, vérifiez les validations et ouvrez les photos par date."],staff:["Équipe de cuisine","Gérez les accès personnels des agents Cuisine."]};
 const panels={};
 for(const [key] of tabs){
   const wrapper=document.createElement("section");wrapper.className="kitchen-panel";wrapper.dataset.panel=key;wrapper.setAttribute("role","tabpanel");wrapper.id="kitchen-panel-"+key;
   const intro=document.createElement("div");intro.className="kitchen-section-intro";const h=document.createElement("h2");h.textContent=section==="tabletPages"?(key==="general"?"Réglages généraux":({A:"Page MEATER A",B:"Page MEATER B",C:"Page MEATER C",Govee:"Page Govee",Tasks:"Page Tâches",Menu:"Page Menus",Planning:"Page Planning",Reception:"Page Réceptions",PMS:"Page PMS",Stocks:"Page Stocks"}[key])):intros[key][0];const p=document.createElement("p");p.textContent=section==="tabletPages"?"Paramètres de cette page de la tablette. Enregistrez chaque bloc après modification.":intros[key][1];intro.append(h,p);wrapper.append(intro);
   if(key==="meater"){if(s.me.scope==="admin"){const shortcut=document.createElement("button");shortcut.type="button";shortcut.className="btn secondary";shortcut.textContent="Gérer la tablette températures";shortcut.addEventListener("click",()=>show("tablets"));wrapper.append(shortcut);}const root=document.createElement("div");root.id="meaterAdminPanel";wrapper.append(root);}
   if(key==="tablet"||section==="tabletPages"){const tablet=document.createElement("div");tablet.id="tabletAdminPanel-"+key;tablet.className="card";wrapper.append(tablet);}
    if(section==="tabletProfiles"&&key==="rfid"){const holder=document.createElement("div");holder.id="tabletProfilesRFID";wrapper.append(holder);}
    if(section==="tabletProfiles"&&key==="future"){
      const plan=document.createElement("div");plan.className="card";
      plan.innerHTML='<h3>Évolutions RFID prévues</h3><div class="grid"><div><h4>Identification NFC des salariés</h4><p>Intégration future au lecteur NFC de la tablette, avec contrôle d’accès et journal des présentations.</p><p class="muted">Non activé : la gestion des badges existants est dans l’onglet « Badges RFID ».</p></div><div><h4>Badges des élèves</h4><p>Préparation des cartes NFC/UHF, encodage, vérification, remplacement et contrôle de passage à la cantine.</p><p class="muted">En préparation : aucun encodeur ni portique UHF n’est actuellement connecté.</p></div></div><p class="muted">L’activation de ces futures fonctions nécessitera un matériel compatible et des tests réels. Aucun badge ni droit d’accès n’est créé ici.</p>';
      wrapper.append(plan);
    }
   if(key==="paths"){const root=document.createElement("div");root.id="meaterPathsAdmin";wrapper.append(root);}
   if(key==="pms"){const root=document.createElement("div");root.id="pmsAdminPanel";wrapper.append(root);}
   if(key==="overview"){
     const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
     const done=new Set(s.checks.filter(x=>x.performed_on===day).map(x=>x.task_id));
     const active=s.reheats.filter(x=>x.status==="en_cours");
     const todayCold=s.cold.filter(x=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(x.measured_at))===day);
     const summary=document.createElement("div");summary.className="kitchen-overview-grid";summary.innerHTML=
       '<div><small>Chambres relevées aujourd’hui</small><strong>'+new Set(todayCold.map(x=>x.room_id)).size+' / '+s.rooms.length+'</strong></div>'+
       '<div><small>Réchauffages en cours</small><strong>'+active.length+'</strong></div>'+
       '<div><small>Nettoyage terminé aujourd’hui</small><strong>'+s.tasks.filter(x=>done.has(x.id)).length+' / '+s.tasks.length+'</strong></div>'+
       '<div><small>Alertes (historique chargé)</small><strong>'+alerts+'</strong></div>';
     const monitor=document.createElement("div");monitor.id="adminKitchenLiveCold";monitor.className="kt-admin-cold";wrapper.prepend(monitor);
     const meaterMonitor=document.createElement("div");meaterMonitor.id="adminKitchenMeaterOverview";wrapper.append(meaterMonitor);
 const daily=document.createElement("div");daily.className="card";daily.innerHTML='<h2>Tâches du jour</h2><div class="kt-day-list">'+(s.tasks.map(x=>'<div class="kt-day-row"><div><strong>'+e(x.label)+'</strong><div class="muted">'+(x.assigned_to?e(staff(x.assigned_to)):"Commune")+' · '+e(window.KitchenUI.scheduleLabel(x))+'</div></div><div class="kt-task-actions"><span>'+(done.has(x.id)?"Réalisée":"À réaliser")+'</span>'+(s.me.scope==="admin"?'<button class="btn secondary" type="button" data-edit-admin-task="'+e(x.id)+'">Modifier</button>':'')+'</div></div>').join("")||'<p class="muted">Aucune tâche prévue aujourd’hui.</p>')+'</div><button type="button" class="btn secondary" data-kitchen-task-go>Gérer les tâches</button>';wrapper.append(daily,summary);
     const tip=document.createElement("div");tip.className="card";tip.style.marginTop="16px";tip.innerHTML='<h3>Utilisation quotidienne</h3><p>Les agents travaillent dans l’espace Cuisine. Ici, vous consultez les températures, les relevés, les anomalies et les validations du nettoyage. Les réglages des sondes et équipements se trouvent dans Paramètres cuisine.</p>';wrapper.append(tip);
   }
   for(const el of (groups[key]||[]))wrapper.append(el);
   content.append(wrapper);panels[key]=wrapper;
 }
 if(section==="tablets")header.hidden=true;
 if(section==="tabletPages"){
   const tabletLayout=document.createElement("div");
   tabletLayout.className="tablet-page-layout";
   content.insertBefore(tabletLayout,header);
   tabletLayout.append(header);
   for(const [key] of tabs)tabletLayout.append(panels[key]);
   const categoryLabels={general:"Configuration générale",A:"Sondes et températures",Tasks:"Fonctions du personnel",PMS:"Contrôles et inventaire"};
   for(const [key] of tabs){
     const label=categoryLabels[key];
     if(!label)continue;
     const title=document.createElement("div");
     title.className="tablet-nav-category";
     title.textContent=label;
     const button=header.querySelector('[data-kitchen-tab="'+key+'"]');
     header.insertBefore(title,button);
   }
   const tabletCss=document.createElement("style");
   tabletCss.textContent='#content .tablet-page-layout{display:grid;grid-template-columns:208px minmax(0,1fr);gap:22px;align-items:start}#content .tablet-page-layout #kitchen-tabs{position:sticky;top:14px;display:flex;flex-direction:column;flex-wrap:nowrap;gap:4px;padding:12px;border:1px solid #dce5eb;border-radius:14px;background:#f8fafc;max-height:calc(100vh - 40px);overflow-y:auto}#content .tablet-page-layout #kitchen-tabs button{width:100%;text-align:left;background:transparent;border:1px solid transparent;border-radius:9px;padding:10px 12px;color:#345064;font-size:13px;font-weight:650}#content .tablet-page-layout #kitchen-tabs button:hover{background:#e8eff3}#content .tablet-page-layout #kitchen-tabs button.active{background:#e0eff5;color:#174e68;border-color:#a9cddd;box-shadow:inset 3px 0 #156985}#content .tablet-nav-category{font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:#718391;margin:14px 10px 5px}#content .tablet-page-layout .kitchen-panel{min-width:0}#content .tablet-page-layout .kitchen-panel .card{padding:20px}@media(max-width:850px){#content .tablet-page-layout{grid-template-columns:minmax(0,1fr);gap:10px}#content .tablet-page-layout #kitchen-tabs{position:static;display:flex;flex-direction:row;flex-wrap:wrap;max-height:none;gap:5px;padding:8px}#content .tablet-page-layout #kitchen-tabs button{width:auto;padding:9px 11px}#content .tablet-nav-category{display:none}}';
   content.append(tabletCss);
 }
 function selectTab(){
   for(const [key]of tabs)panels[key].hidden=key!==kitchenTab;
   header.querySelectorAll("button").forEach(b=>{const active=b.dataset.kitchenTab===kitchenTab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));b.setAttribute("aria-controls","kitchen-panel-"+b.dataset.kitchenTab);b.tabIndex=active?0:-1});
   if(kitchenTab==="govee"){
    renderGoveeDiscovery();
    if(snapshot.me.scope==="admin"&&snapshot.account?.govee_key_configured&&!goveeDiscovery&&!goveeLoading)void testGoveeConnection();
   }
   if(kitchenTab==="overview"){
    const cold=node("adminKitchenLiveCold"),root=node("adminKitchenMeaterOverview");
    if(cold){if(!cold.kitchenRefresh)window.KitchenUI.mountLiveCold(cold,api);else void cold.kitchenRefresh();}
    if(root){if(!root.kitchenRefresh)window.KitchenMeater.mountDashboard(root,api,{diagnostic:true,live:true});else void root.kitchenRefresh();}
   }
   if(kitchenTab==="paths")window.KitchenMeaterPaths.mount(node("meaterPathsAdmin"),api);
   if(kitchenTab==="cleaning")refreshCleaningAdmin();
   if(kitchenTab==="meater")window.KitchenMeater.mountAdmin(node("meaterAdminPanel"),api,snapshot.me.scope==="admin");
   if(section==="tablets"||section==="tabletPages"){const tablet=node("tabletAdminPanel-"+kitchenTab);if(tablet?.tabletActivate)tablet.tabletActivate();else mountTabletAdmin(tablet,section==="tabletPages"?kitchenTab:"devices");}
   if(section==="tabletProfiles"&&kitchenTab==="rfid"){
     const profileRoot=node("tabletProfilesRFID");
     if(profileRoot?.profileRFIDRefresh)profileRoot.profileRFIDRefresh();
     else if(profileRoot)window.KitchenProfilesRFID.mount(profileRoot,{api,getDevice:()=>tabletSelectedDevice,setDevice:rememberTabletSelection,onOpenTablets:()=>show("tablets")});
    }
    if(kitchenTab==="pms")window.KitchenPMS.mount(node("pmsAdminPanel"),{api,get:async(action,params={})=>{const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";const r=await fetch(API+"?"+new URLSearchParams({action,...params}),{headers:{"x-admin-session":token},cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"Service indisponible");return j;},role:snapshot.me.scope,canWrite:snapshot.me.scope==="admin"});
 }
 selectTab();
 const refresh=node("kitchenReload"),record=node("kitchenRecordSensors");
 const collect=!settings&&s.me.scope==="admin";
 if(record){record.hidden=!collect;record.disabled=busy;record.addEventListener("click",refreshAllSensors);}
 refresh.addEventListener("click",settings?load:async()=>{
  if(busy)return;
  if(kitchenTab!=="overview"){chooseKitchenTab("cuisine","overview");kitchenTab="overview";selectTab();return;}
  refresh.disabled=true;
  try{await Promise.all([node("adminKitchenLiveCold")?.kitchenRefresh?.(),node("adminKitchenMeaterOverview")?.kitchenRefresh?.()]);}
  finally{if(refresh.isConnected)refresh.disabled=false;}
 });
 node("kitchenCsv")?.addEventListener("click",downloadCsv);
 }
 function downloadCsv(){if(!snapshot)return;const lines=[["Type","Date et heure","Équipement","Début °C","Fin °C","Statut","Agent"]];
 for(const x of snapshot.cold)lines.push(["Chambre froide",x.measured_at,snapshot.rooms.find(r=>r.id===x.room_id)?.label||"",x.temperature_c,"",x.is_alert?"Alerte":"Conforme",x.source==="govee_cloud"?"Capteur Govee":staff(x.taken_by)]);
 for(const x of snapshot.reheats)lines.push(["Remise en température",x.started_at,(x.cold_room_label_snapshot||"Chambre non renseignée")+" → "+(x.oven_label_snapshot||("Four "+x.oven_number))+" · "+(x.dish_type_label_snapshot||"Plat non renseigné"),x.start_temperature_c,x.end_temperature_c??"",x.status,staff(x.started_by)]);
 const csv="\ufeff"+lines.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\r\n");
 const link=document.createElement("a"),u=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));link.href=u;link.download="cuisine-haccp-"+new Date().toISOString().slice(0,10)+".csv";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),1500);}
 async function load(){
  const section=currentKitchenPage();if(!section)return;
  const epoch=++loadEpoch,owner=goveeSession(),valid=()=>epoch===loadEpoch&&owner===goveeSession()&&currentKitchenPage()===section;
  try{
   const next=await api("list");if(!valid())return;
   snapshot=next;
   if(section==="cuisine")await refreshColdHistory(coldHistoryOffset,false);
   if(valid())render();
  }catch(err){if(valid())node("content").innerHTML='<div class="card"><b>Impossible de charger '+(section==="cuisineSettings"?"les paramètres cuisine":"Gestion Cuisine")+'.</b><p class="status err">'+e(err.message)+'</p></div>';}
 }

 document.addEventListener("change",evt=>{
  if(evt.target?.id==="adminColdRoomSelector"){
   selectedColdRoom=evt.target.value;coldHistoryOffset=0;coldHistory=[];
   refreshColdHistory(0);
  }
 });
 document.addEventListener("click",evt=>{
  const button=evt.target.closest?.("[data-kitchen-cold-profile]");
  if(!button||!currentKitchenPage()||!snapshot)return;
  const room=snapshot.rooms.find(r=>r.id===button.dataset.kitchenColdProfile&&!r.deleted_at);
  if(!room)return;
  if(typeof window.KitchenColdRoomChart?.open!=="function"){
   notify("La fiche de chambre froide est momentanément indisponible.",true);return;
  }
  window.KitchenColdRoomChart.open({room,fetchChart:fetchColdRoomChart});
 });
 document.addEventListener("click",evt=>{
  const ex=evt.target.closest?.("[data-admin-cold-export]");
  if(ex){exportColdReadings(ex.dataset.adminColdExport);return}
  const pageBtn=evt.target.closest?.("[data-admin-cold-page]");
  if(pageBtn)refreshColdHistory(Math.max(0,coldHistoryOffset+(pageBtn.dataset.adminColdPage==="next"?50:-50)));
 });
 document.addEventListener("submit",evt=>{
 const form=evt.target;if(!(form instanceof HTMLFormElement)||!["kitchenAddRoom","kitchenAddOven","kitchenAddDish","kitchenSaveDefaults","kitchenGoveeKey","kitchenProbeRegister"].includes(form.id)&&!form.matches("[data-kitchen-pin],[data-room-edit],[data-oven-edit],[data-dish-edit],[data-govee-associate],[data-govee-room],[data-room-schedule]"))return;evt.preventDefault();
 const f=new FormData(form),values=Object.fromEntries(f.entries());
 if(form.matches("[data-room-schedule]")){saveCollectionSchedule(form,values);return;}
 if(form.matches("[data-govee-associate]")){void goveeAction("govee-add-sensor",{device:form.dataset.goveeAssociate,sku:form.dataset.sku,room_id:values.room_id,raw_unit:values.raw_unit},form);return;}
 if(form.matches("[data-govee-room]")){void goveeAction("govee-reassign-sensor",{id:form.dataset.goveeRoom,room_id:values.room_id},form);return;}
 if(form.matches("[data-kitchen-pin]"))action("set-staff-pin",{staff_id:form.dataset.kitchenPin,pin:values.pin});
 if(form.id==="kitchenAddRoom")action("add-room",{room_type:values.room_type,room_number:Number(values.room_number),label:values.label,min_c:values.min_c===""?null:Number(values.min_c),max_c:Number(values.max_c)});
 if(form.matches("[data-room-edit]"))action("update-room",{id:form.dataset.roomEdit,label:values.label,min_c:values.min_c===""?null:Number(values.min_c),max_c:Number(values.max_c)});
 if(form.id==="kitchenAddOven")action("add-oven",{oven_number:Number(values.oven_number),label:values.label});
 if(form.matches("[data-oven-edit]"))action("update-oven",{id:form.dataset.ovenEdit,label:values.label});
 if(form.id==="kitchenAddDish")action("add-dish-type",{label:values.label});
 if(form.matches("[data-dish-edit]"))action("update-dish-type",{id:form.dataset.dishEdit,label:values.label});
 if(form.id==="kitchenSaveDefaults")action("save-defaults",{default_cold_room_id:values.default_cold_room_id,default_oven_id:values.default_oven_id,default_dish_type_id:values.default_dish_type_id,target_start_c:Number(values.target_start_c),target_end_c:Number(values.target_end_c),reminder_minutes:Number(values.reminder_minutes)});
 
 if(form.id==="kitchenGoveeKey"){saveGoveeKeyAndTest(String(values.api_key||""));return;}
 if(form.id==="kitchenProbeRegister")action("probe-register",{label:values.label,model:values.model});
 });

 function showGoveeTestResult(result){
  const dest=node("kitchenGoveeTestResult");if(!dest)return;
  const devices=Array.isArray(result.devices)?result.devices:[];
  const received=devices.filter(d=>d.raw_temperature!==null).length;
  dest.innerHTML='<div class="card"><h3>Résultat du test Govee</h3><p class="muted">Clé acceptée · '+result.account_devices+' appareil(s) sur le compte · '+result.matching_devices+' appareil(s) sélectionné(s) pour le test · '+received+' mesure(s) disponibles.</p>'+
   (devices.length?devices.map(d=>'<div class="data-row"><div><strong>'+e(d.label)+' · '+e(d.sku)+'</strong><div class="muted">'+e(d.device)+'</div><div class="muted">'+e(d.status==='donnees_recues'?"Température reçue":d.status==="non_expose"?"Non exposé par cette API":d.status==="hors_ligne"?"Hors ligne":d.status==="sans_mesure"?"Aucune mesure disponible":d.status==="statut_non_confirme"?"Mesure disponible, état du capteur inconnu":"Erreur API")+'</div>'+(d.error?'<div class="muted">'+e(d.error)+'</div>':'')+'</div><div>'+ (d.temperature_c!==null&&d.temperature_c!==undefined?'<strong>'+t(d.temperature_c)+' °C</strong><div class="muted">Reçu : '+t(d.raw_temperature)+' °'+e(d.raw_unit||'?')+'</div>':d.raw_temperature===null?'<strong>—</strong>':'<strong>Valeur brute : '+t(d.raw_temperature)+' · unité inconnue</strong>')+'</div></div>').join(""):'<p>Aucun modèle H5179/H5192 accessible dans la réponse Govee. Cela ne signifie pas que vos appareils ne fonctionnent pas dans Govee Home.</p>')+
   '<p class="muted">H5179 configuré en °F : conversion automatique en °C avant affichage et enregistrement. Ce test ne crée aucun relevé HACCP. Le H5192 peut ne pas être accessible par l’API publique.</p></div>';
 }
 async function testGoveeConnection(){
  ensureGoveeOwner();if(goveeLoading||busy||snapshot?.me?.scope!=="admin")return;
  const owner=goveeOwner,version=++goveeVersion;
  goveeLoading=true;
  const current=()=>owner===goveeSession()&&version===goveeVersion;
  const button=node("kitchenGoveeQuickTest"),status=node("kitchenGoveeKeyStatus");
  if(button)button.disabled=true;
  goveeFeedback("Recherche des sondes et lecture des températures…");
  if(status)status.textContent="Test en cours : recherche des appareils et lecture des températures…";
  renderGoveeDiscovery();
  try{
   const result=await api("govee-test");
   if(!current())return;
   if(!Array.isArray(result.devices))throw Error("Liste Govee invalide.");
   goveeDiscovery=result;
   showGoveeTestResult(result);
   if(node("kitchenGoveeKeyStatus"))node("kitchenGoveeKeyStatus").textContent="Clé valide. Test terminé : "+result.checked_devices+" appareil(s) analysé(s).";
   goveeFeedback("Recherche terminée. Choisissez la chambre réelle de chaque sonde.");
  }catch(error){
   if(!current())return;
   goveeDiscovery={devices:[],discovered:[]};
   if(node("kitchenGoveeKeyStatus"))node("kitchenGoveeKeyStatus").textContent="Échec du test : "+error.message;
   goveeFeedback("Recherche impossible : "+error.message,true);
   const box=node("kitchenGoveeTestResult");if(box)box.textContent="Aucune donnée Govee confirmée pour le moment.";
  }finally{if(current()){goveeLoading=false;if(node("kitchenGoveeQuickTest"))node("kitchenGoveeQuickTest").disabled=false;renderGoveeDiscovery()}}
 }
 async function saveGoveeKeyAndTest(key){
  const button=node("kitchenGoveeSaveAndTest"),status=node("kitchenGoveeKeyStatus");
  if(button)button.disabled=true;
  if(status)status.textContent="Validation de la clé API Govee en cours…";
  try{
   await api("govee-save-key","POST",{api_key:key});
   resetGoveeDiscovery();if(snapshot?.account)snapshot.account.govee_key_configured=true;
   const field=node("kitchenGoveeApiKey");if(field)field.value="";
   if(status)status.textContent="Clé enregistrée et vérifiée. Lecture des capteurs…";
   await testGoveeConnection();
  }catch(error){
   if(status)status.textContent="Impossible d’enregistrer ou de vérifier la clé : "+error.message;
  }finally{if(button)button.disabled=false}
 }
 document.addEventListener("click",evt=>{
  if(evt.target.closest?.("#kitchenGoveeQuickTest"))testGoveeConnection();
 });
 document.addEventListener("click",evt=>{
 if(evt.target.closest?.("#kitchenGoveeDiscover")){void testGoveeConnection();return}
 const sync=evt.target.closest?.("button[data-govee-sync]");
 if(sync)void goveeAction("govee-sync",{id:sync.dataset.goveeSync});
});
 document.addEventListener("click",async evt=>{
 const archive=evt.target.closest?.("button[data-archive-room]");
 if(archive){
   const room=snapshot?.rooms?.find(r=>r.id===archive.dataset.archiveRoom);if(!room)return;
   if(confirm('Archiver '+room.label+' ? Cette chambre ne pourra plus recevoir de nouveaux relevés.')){
     await action("archive-room",{id:room.id});
   }
 }
 const deletion=evt.target.closest?.("button[data-delete-room]");
 if(deletion){
   const room=snapshot?.rooms?.find(r=>r.id===deletion.dataset.deleteRoom);if(!room)return;
   if(!confirm('Demander la suppression de '+room.label+' ? Les relevés HACCP seront conservés. Une authentification à enguerrand@danglade.net est obligatoire.'))return;
   try{
     const requested=await api("request-room-delete-code","POST",{id:room.id});
     if(!requested.requested)return;
     const code=prompt('Entrez le code temporaire reçu à enguerrand@danglade.net :');
     if(!code)return;
     const result=await api("delete-room","POST",{id:room.id,code:code.trim()});
     if(result.deleted){await load();notify('Chambre retirée. Les relevés historiques ont été conservés.');}
   }catch(err){notify(err.message,true);}
 }
 });
 document.addEventListener("click",evt=>{const b=evt.target.closest?.("button[data-kitchen-active]");if(b)action("set-staff-active",{staff_id:b.dataset.kitchenActive,active:b.dataset.next==="true"});});
 
 async function openTasksPhotos(selectedId=null){
  if(snapshot?.me.scope!=="admin")return;
  const date=node("kitchenTasksReportDate")?.value,initial=cleaningSession(),owner=snapshot;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"")){notify("Choisissez une date de rapport.",true);return;}
  const button=node("kitchenTasksPhotos");if(button)button.disabled=true;
  try{
   const report=await (await cleaningGet("task-report",{date},initial)).json();
   if(snapshot!==owner||initial!==cleaningSession()||node("kitchenTasksReportDate")?.value!==date||kitchenTab!=="cleaning")return;
   if(selectedId&&!report.checks.some(c=>c.id===selectedId&&c.photo_bytes>0))throw Error("Cette preuve n’est plus disponible pour la date sélectionnée.");
   window.KitchenPhoto.showHistory({report,staff:owner.staff,selectedId,fetchPhoto:async id=>(await cleaningGet("task-photo",{id},initial)).blob()});
  }catch(err){cleaningFeedback(err.message,true);}
  finally{if(button)button.disabled=false;}
 }
 document.addEventListener("click",ev=>{
  const b=ev.target.closest?.("[data-admin-task-photo],#kitchenTasksPhotos,#kitchenTasksRefresh,[data-cleaning-date]");if(!b||!node("kitchenTaskList")||kitchenTab!=="cleaning")return;
  if(b.dataset.adminTaskPhoto){openTasksPhotos(b.dataset.adminTaskPhoto);return;}
  if(b.id==="kitchenTasksPhotos"){openTasksPhotos();return;}
  if(b.dataset.cleaningDate){const day=cleaningToday();node("kitchenTasksReportDate").value=b.dataset.cleaningDate==="tomorrow"?cleaningNextDay(day):day;}
  refreshCleaningAdmin();
 });
 document.addEventListener("click",async ev=>{
  if(ev.target?.id!=="kitchenVacationSave"||kitchenTab!=="cleaning"||snapshot?.me.scope!=="admin")return;
  const control=node("kitchenVacationDates"),button=ev.target;
  const lines=control.value.split(/\n/).map(x=>x.trim()).filter(Boolean),periods=[];
  const validDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;
  for(const line of lines){
   const parts=line.split(",").map(x=>x.trim());
   if(parts.length!==2||!parts.every(validDay)||parts[1]<parts[0]){cleaningFeedback("Période incorrecte : "+line,true);return;}
   periods.push({start_date:parts[0],end_date:parts[1]});
  }
  if(!periods.length&&!confirm("Supprimer toutes les périodes du calendrier TRT ? Les tâches de vacances ne seront plus automatiquement programmées."))return;
  button.disabled=true;
  try{await api("task-vacations","POST",{periods});cleaningFeedback("Calendrier des vacances enregistré.");await refreshCleaningAdmin();}
  catch(err){cleaningFeedback(err.message,true);}
  finally{if(button.isConnected)button.disabled=false;}
 });
 document.addEventListener("change",ev=>{
  if(!node("kitchenTaskList")||kitchenTab!=="cleaning")return;
  if(ev.target.id==="kitchenTasksReportDate"){refreshCleaningAdmin();return;}
  if(ev.target.id==="kitchenTaskAgent"){cleaningFilter.agent=ev.target.value;renderCleaningAdmin();}
  if(ev.target.id==="kitchenTaskRecurrence"){cleaningFilter.recurrence=ev.target.value;renderCleaningAdmin();}
  if(ev.target.id==="kitchenTaskSort"){cleaningFilter.sort=ev.target.value;renderCleaningAdmin();}
  if(ev.target.id==="kitchenTaskState"){cleaningFilter.state=ev.target.value;renderCleaningAdmin();}
 });
 async function exportTasksPDF(){
  const date=node("kitchenTasksReportDate")?.value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"")){cleaningFeedback("Choisissez une date de rapport.",true);return}
  const button=node("kitchenTasksPdf");if(button)button.disabled=true;
  try{
   const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
   const response=await fetch(API+"?"+new URLSearchParams({action:"task-report",date}),{headers:{"x-admin-session":token},cache:"no-store"});
   const report=await response.json().catch(()=>({error:"Réponse du serveur invalide"}));
   if(!response.ok)throw Error(report.error||"Impossible de récupérer le suivi du nettoyage");
   const result=await window.CuisineReports.tasksPdf({...report,staff:snapshot.staff});
   cleaningFeedback("PDF du nettoyage généré : "+result.completed+" tâche(s) validée(s) sur "+result.total+".");
  }catch(err){cleaningFeedback("Export PDF impossible : "+err.message,true)}
  finally{if(button)button.disabled=false}
 }
 function openCorrectiveDialog(type,id){
  let modal=node("kitchenCorrectionDialog");
  if(!modal){
   modal=document.createElement("dialog");modal.id="kitchenCorrectionDialog";
   modal.style.cssText="border:1px solid #c8d4df;border-radius:14px;padding:24px;max-width:min(550px,95vw);width:100%;color:#243447;box-shadow:0 20px 80px #162b4573";
   modal.innerHTML='<form method="dialog" id="kitchenCorrectionForm"><h2>Action corrective</h2><p id="kitchenCorrectionDetails"></p><label for="kitchenCorrectionReason">Motif de correction</label><textarea id="kitchenCorrectionReason" required minlength="8" maxlength="500" rows="3" style="width:100%;margin:10px 0 15px;padding:11px;border:1px solid #bbcbd5;border-radius:8px" placeholder="Ex. Erreur de saisie : signe moins oublié. Mesure de contrôle effectuée."></textarea><p id="kitchenCorrectionHelp" class="muted">Invalider conserve la valeur originale dans le journal d’audit, sans l’inclure dans les relevés valides et les exports standards.</p><div class="actions"><button type="button" class="btn secondary" id="kitchenCorrectionCancel">Annuler</button><button type="button" class="btn secondary" id="kitchenCorrectionNote">Documenter sans invalider</button><button type="button" class="btn primary" id="kitchenCorrectionInvalidate">Erreur de saisie — retirer du suivi</button></div><p id="kitchenCorrectionFeedback" role="status"></p></form>';
   document.body.append(modal);
   node("kitchenCorrectionCancel").addEventListener("click",()=>modal.close());
   for(const [buttonId,mode] of [["kitchenCorrectionNote","corrective"],["kitchenCorrectionInvalidate","invalidate-cold-reading"]]){
    node(buttonId).addEventListener("click",async()=>{
     const reason=node("kitchenCorrectionReason").value.trim(),feedback=node("kitchenCorrectionFeedback");
     if(reason.length<8){feedback.textContent="Indiquez un motif d’au moins 8 caractères.";return}
     if(mode==="invalidate-cold-reading"&&!confirm("Retirer ce relevé des mesures valides et des exports standards ? La valeur et le motif resteront dans l’audit."))return;
     const controls=modal.querySelectorAll("button");controls.forEach(b=>b.disabled=true);
     try{
      await api(mode,"POST",mode==="corrective"?{entity_type:modal.dataset.entityType,entity_id:modal.dataset.recordId,note:reason}:{id:modal.dataset.recordId,reason});
      modal.close();await load();notify(mode==="corrective"?"Observation enregistrée.":"Relevé invalidé pour erreur de saisie ; valeur conservée dans l’audit.");
     }catch(err){feedback.textContent=err.message;}
     finally{controls.forEach(b=>b.disabled=false)}
    });
   }
  }
  const reading=coldHistory.find(r=>r.id===id)||snapshot.cold.find(r=>r.id===id);
  modal.dataset.recordId=id;modal.dataset.entityType=type;
  node("kitchenCorrectionDetails").textContent=type==="chambre_froide"&&reading?
   "Chambre : "+(snapshot.rooms.find(r=>r.id===reading.room_id)?.label||"Inconnue")+" · "+t(reading.temperature_c)+" °C · "+when(reading.measured_at):
   "Enregistrement HACCP sélectionné.";
  node("kitchenCorrectionInvalidate").hidden=type!=="chambre_froide";
  node("kitchenCorrectionHelp").hidden=type!=="chambre_froide";
  node("kitchenCorrectionReason").value="";node("kitchenCorrectionFeedback").textContent="";
  modal.showModal();
 }

 document.addEventListener("click",evt=>{const b=evt.target.closest?.("button[data-corrective]");if(b)openCorrectiveDialog(b.dataset.corrective,b.dataset.id)});
 document.addEventListener("click",evt=>{if(evt.target.closest?.("#kitchenTasksPdf"))exportTasksPDF()});
 async function fetchTaskSettings(day){
 const token=localStorage.getItem("college_admin_token")||localStorage.getItem("edm_admin_token")||localStorage.getItem("holding_admin_token")||"";
 const r=await fetch(API+"?"+new URLSearchParams({action:"task-settings",date:day}),{headers:{"x-admin-session":token},cache:"no-store"});
 const j=await r.json().catch(()=>({error:"Réponse invalide"}));if(!r.ok||!Array.isArray(j.tasks))throw Error(j.error||"Configuration indisponible");return j.tasks;
 }
 function editAdminTask(id,preset={}){
 if(busy||snapshot?.me.scope!=="admin")return;
 const fromCleaning=kitchenTab==="cleaning";
 const date=fromCleaning?node("kitchenTasksReportDate")?.value:cleaningToday();
 if(!date||date<cleaningToday())return;
 if(fromCleaning&&id&&(!cleaningLoaded||cleaningLoaded.day!==date||cleaningLoaded.session!==cleaningSession()))return;
 const task=id?(fromCleaning&&cleaningLoaded?.day===date?cleaningLoaded.settings:(snapshot.task_settings||snapshot.tasks)).find(t=>t.id===id):null;if(id&&(!task||isRetiredCleaningTask(task)))return;
 window.KitchenUI.open({task,preset,staff:snapshot.staff,initialDate:date,completed:!!task&&snapshot.checks.some(c=>c.task_id===id&&c.performed_on===window.KitchenUI.today()),fetchTasks:fetchTaskSettings,save:(name,body)=>api(name,"POST",body),onSaved:async()=>{chooseKitchenTab("cuisine","cleaning");if(currentKitchenPage()!=="cuisine")return;kitchenTab="cleaning";cleaningDate=date;await load();const msg=node("kitchenTaskFeedback");if(msg)msg.textContent="Tâche enregistrée."}});
 }
 document.addEventListener("click",evt=>{const check=evt.target.closest?.("input[data-matrix-edit]");if(!check)return;evt.preventDefault();if(!check.disabled){
    let preset={};
    if(check.dataset.matrixKey==="assigned_staff"){
      const task=cleaningLoaded?.rows.find(t=>t.id===check.dataset.matrixEdit);
      const current=Array.isArray(task?.assigned_staff)?task.assigned_staff.slice():(task?.assigned_to?[task.assigned_to]:[]);
      const id=check.dataset.matrixValue;
      preset={assigned_staff:id==="shared"?[]:current.includes(id)?current.filter(x=>x!==id):[...current,id]};
    }else if(check.dataset.matrixKey)preset={[check.dataset.matrixKey]:check.dataset.matrixValue};
    editAdminTask(check.dataset.matrixEdit,preset);
   }});
 document.addEventListener("click",evt=>{const btn=evt.target.closest?.("[data-edit-admin-task],[data-add-admin-task]");if(btn&&node("kitchen-tabs"))editAdminTask(btn.dataset.editAdminTask||null);if(evt.target.closest?.("[data-kitchen-cold-go]"))node("kitchen-tabs")?.querySelector('[data-kitchen-tab="records"]')?.click();if(evt.target.closest?.("[data-kitchen-task-go]"))node("kitchen-tabs")?.querySelector('[data-kitchen-tab="cleaning"]')?.click()});
 window.kitchenAdminOpenGovee=function(){openKitchenTab("cuisineSettings","govee")};
 window.kitchenAdminPage=function(){node("content").innerHTML='<div class="card">Chargement des relevés Cuisine…</div>';return load()};
 window.kitchenAdminSettingsPage=function(){node("content").innerHTML='<div class="card">Chargement des paramètres cuisine…</div>';return load()};
 window.kitchenTabletsPage=function(){node("content").innerHTML='<div class="card">Chargement des tablettes…</div>';return load()};
 window.kitchenTabletPagesPage=function(){node("content").innerHTML='<div class="card">Chargement des réglages des pages…</div>';return load()};
  window.kitchenTabletProfilesPage=function(){node("content").innerHTML='<div class="card">Chargement des profils des tablettes…</div>';return load()};
 window.kitchenAdminLoad=load;
})();