"use strict";
(function(){
 const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const time=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"}):"Jamais";};
 function mount(root,{api,getDevice,setDevice,onOpenTablets}){
  let current=Number(getDevice())||1,devices=[],staff=[],events=[],reader=null,selectedStaff="",candidate=null,busy=false,sequence=0;
  let privateKey="",status="",error=false;
  root.classList.add("tablet-profile-rfid");
  root.innerHTML='<div class="card"><h3>Badges RFID du personnel</h3><p class="muted">Associez des badges NFC aux salariés existants. Un lecteur RFID est configuré séparément pour chaque tablette. Les identifiants des badges ne sont pas affichés.</p><div class="tablet-rfid-controls"><label>Tablette et lecteur<select data-profile-device aria-label="Choisir le lecteur de la tablette"></select></label><button type="button" class="btn secondary" data-profile-action="reload">Actualiser les badges</button><button type="button" class="btn secondary" data-profile-action="tablets">Gérer les tablettes</button></div><p data-profile-status role="status" class="status"></p><div data-profile-reader></div><div class="tablet-rfid-controls"><label>Salarié à identifier<select data-profile-staff aria-label="Choisir un salarié"></select></label><button type="button" class="btn primary" data-profile-action="assign" disabled>Associer le badge détecté</button><button type="button" class="btn secondary" data-profile-action="remove" disabled>Retirer les badges du salarié</button></div><div data-profile-key class="tablet-rfid-secret" role="status"></div><h4>Profils et badges enregistrés</h4><div data-profile-roster></div><details><summary>Derniers passages RFID (30 jours)</summary><div data-profile-events></div></details><div class="tablet-rfid-advanced"><details><summary>Connexion du lecteur et sécurité</summary><p class="muted">La clé du lecteur est affichée une seule fois après création. La remplacer révoque immédiatement la clé précédente.</p><button type="button" class="btn primary" data-profile-action="pair">Générer une clé du lecteur</button><button type="button" class="btn secondary" data-profile-action="revoke">Révoquer ce lecteur</button></details></div></div>';
  const find=query=>root.querySelector(query);
  function paint(){
   const select=find("[data-profile-device]");
   const exists=devices.some(d=>d.id===current);
   if(exists){
    select.innerHTML=devices.map(d=>'<option value="'+d.id+'"'+(d.id===current?" selected":"")+'>'+esc(d.device_name||"Tablette "+d.id)+'</option>').join("");
   }else select.innerHTML='<option value="">Aucune tablette disponible</option>';
   select.disabled=busy||!exists;
   const roster=find("[data-profile-staff]");
   roster.innerHTML='<option value="">Choisir un salarié</option>'+staff.map(s=>'<option value="'+esc(s.id)+'"'+(selectedStaff===s.id?" selected":"")+'>'+esc(s.name)+'</option>').join("");
   roster.disabled=busy||!staff.length;
   const online=reader?.active&&Date.now()-Date.parse(reader.last_seen_at||"")<90000;
   find("[data-profile-reader]").innerHTML='<div class="tablet-rfid-reader"><strong>Lecteur : '+(reader?.active?(online?"connecté":"configuré, hors ligne"):"non jumelé")+'</strong><span>'+(candidate?"Badge détecté : sélectionnez son propriétaire.":"Présentez un badge au lecteur pour pouvoir l’associer.")+'</span></div>';
   const assigned=staff.find(x=>x.id===selectedStaff);
   find('[data-profile-action="assign"]').disabled=busy||!candidate||!assigned;
   find('[data-profile-action="remove"]').disabled=busy||!assigned||!assigned.badges;
   for(const action of ["pair","revoke","reload"])find('[data-profile-action="'+action+'"]').disabled=busy;
   find('[data-profile-action="revoke"]').disabled=busy||!reader?.active;
   const statusEl=find("[data-profile-status]");
   statusEl.textContent=status;
   statusEl.className="status"+(error?" err":"");
   const keyEl=find("[data-profile-key]");
   keyEl.textContent=privateKey?"Clé unique pour le configurateur du lecteur (copiez-la maintenant) : "+privateKey:"";
   find("[data-profile-roster]").innerHTML=staff.length?staff.map(s=>'<div class="tablet-rfid-person"><strong>'+esc(s.name)+'</strong><span>'+s.badges+' badge'+(s.badges===1?"":"s")+'</span><small>'+esc(s.last_seen?time(s.last_seen):"Aucun passage récent")+'</small></div>').join(""):'<p class="muted">Aucun profil actif.</p>';
   find("[data-profile-events]").innerHTML=events.length?events.map(ev=>'<p>'+esc(time(ev.observed_at))+' · '+esc(ev.name)+'</p>').join(""):'<p>Aucun passage récent.</p>';
  }
  async function load(){
   const request=++sequence,device=current;
   busy=true;status="Chargement des lecteurs et badges…";error=false;paint();
   try{
    const [tabletResponse,rfidResponse]=await Promise.all([
     api("tablet-admin","GET",undefined,{device:String(device)}),
     api("rfid-admin","GET",undefined,{device:String(device)})
    ]);
    if(!root.isConnected||request!==sequence||device!==current)return;
    devices=tabletResponse.devices||[];
    reader=rfidResponse.reader||null;staff=rfidResponse.staff||[];events=rfidResponse.events||[];
    candidate=reader?.candidate_event||null;
    if(selectedStaff&&!staff.some(s=>s.id===selectedStaff))selectedStaff="";
    status="Lecteur et badges actualisés.";error=false;
   }catch(err){
    if(!root.isConnected||request!==sequence||device!==current)return;
    status=err.message||"Impossible de charger les profils RFID.";error=true;
   }finally{if(request===sequence&&device===current){busy=false;paint();}}
  }
  async function operation(name){
   if(busy)return;
   if(name==="reload"){await load();return;}
   if(name==="tablets"){onOpenTablets?.();return;}
   if(name==="pair"&&!confirm("Créer une nouvelle clé révoquera immédiatement l’ancienne. Continuer ?"))return;
   if(name==="revoke"&&!confirm("Révoquer le lecteur RFID de cette tablette ?"))return;
   if(name==="remove"&&!confirm("Supprimer tous les badges de ce salarié ? Cette action est irréversible."))return;
   if(name==="assign"&&(!selectedStaff||!candidate))return;
   const device=current,request=++sequence;
   const eventId=candidate;
   busy=true;privateKey="";status="Opération en cours…";error=false;paint();
   try{
    const data=await api("rfid-admin","POST",{operation:name,staff_id:selectedStaff,event_id:eventId},{device:String(device)});
    if(!root.isConnected||device!==current||request!==sequence)return;
    privateKey=data.key||"";
    status=name==="assign"?"Badge associé au salarié.":name==="remove"?"Badges du salarié retirés.":name==="revoke"?"Lecteur révoqué.":"Nouvelle clé du lecteur générée.";
    error=false;
   }catch(err){
    if(!root.isConnected||device!==current||request!==sequence)return;
    status=err.message||"Échec de l’opération RFID.";error=true;
   }finally{
    if(request===sequence&&device===current){
     busy=false;
     const message=status,failed=error,key=privateKey;
     await load();
     status=message;error=failed;privateKey=key;paint();
    }
   }
  }
  root.addEventListener("change",event=>{
   if(event.target.matches("[data-profile-device]")){
    const id=Number(event.target.value);
    if(!Number.isInteger(id)||!devices.some(d=>d.id===id)||busy)return;
    current=id;setDevice?.(id);selectedStaff="";candidate=null;privateKey="";
    void load();
   }
   if(event.target.matches("[data-profile-staff]")){selectedStaff=event.target.value;paint();}
  });
  root.addEventListener("click",event=>{
   const button=event.target.closest("[data-profile-action]");
   if(button&&!button.disabled)void operation(button.dataset.profileAction);
  });
  root.profileRFIDRefresh=()=>{const id=Number(getDevice())||1;if(id!==current){current=id;selectedStaff="";candidate=null;privateKey="";}void load();};
  const style=document.createElement("style");
  style.textContent='.tablet-profile-rfid .tablet-rfid-controls{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:15px 0}.tablet-profile-rfid .tablet-rfid-controls label{flex:1;min-width:220px}.tablet-profile-rfid .tablet-rfid-controls button{min-height:48px}.tablet-rfid-reader{background:#eef6fa;border-radius:12px;padding:18px;display:grid;gap:6px;margin:12px 0}.tablet-rfid-person{display:grid;grid-template-columns:1fr auto;gap:5px 12px;border-bottom:1px solid #e1e9ed;padding:12px 0}.tablet-rfid-person small{grid-column:1 / -1;color:#657786}.tablet-rfid-secret{overflow-wrap:anywhere;user-select:all;font-weight:700;color:#245d78}.tablet-rfid-advanced{margin:20px 0}.tablet-rfid-advanced details{border:1px solid #d5e0e6;padding:14px;border-radius:12px}.tablet-rfid-advanced summary{cursor:pointer;font-weight:700}.tablet-profile-rfid button:focus-visible{outline:3px solid #3783a8;outline-offset:3px}';
  root.append(style);
  void load();
 }
 window.KitchenProfilesRFID={mount};
})();
