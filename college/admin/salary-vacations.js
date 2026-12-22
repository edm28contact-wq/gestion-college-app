/* Calendrier scolaire manuel : paramètres enregistrés pour l'ensemble des salariés. */
(function(global){
 "use strict";
 const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const state={year:null,editing:false,draft:null,busy:false,error:"",info:"",override:null};
 const schoolYear=month=>{
  const y=Number(String(month||"").slice(0,4)),m=Number(String(month||"").slice(5,7));
  return y-(m<9?1:0);
 };
 const emptyRow=()=>({name:"",start:"",end:"",kind:"unpaid"});
 const label=kind=>kind==="paid"?"Congés payés":"Vacances non rémunérées";
 const dateValid=date=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const [y,m,d]=date.split("-").map(Number),time=new Date(Date.UTC(y,m-1,d));
  return time.getUTCFullYear()===y&&time.getUTCMonth()+1===m&&time.getUTCDate()===d;
 };
 function validate(year,items){
  if(!Number.isInteger(year)||year<2020||year>2100||!Array.isArray(items)||!items.length||items.length>36)
   return "Renseignez de 1 à 36 périodes de vacances.";
  const sorted=items.slice().sort((a,b)=>a.start.localeCompare(b.start));
  for(let i=0;i<sorted.length;i++){
   const p=sorted[i];
   if(!p.name.trim()||p.name.trim().length>80||
      !dateValid(p.start)||!dateValid(p.end)||p.start>p.end||
      p.start<year+"-09-01"||p.end>(year+1)+"-08-31"||
      !["paid","unpaid"].includes(p.kind))
    return "Vérifiez le nom, les dates et le type de chaque période ("+year+"-"+(year+1)+").";
   if(i&&p.start<=sorted[i-1].end)return "Des dates se chevauchent entre deux périodes.";
  }
  return "";
 }
 function versionConfig(opts){
  const cfg=opts.calendar?.vacation_config||null;
  if(state.override?.school_year===schoolYear(opts.month)&&
     (!cfg||Number(cfg.version)<Number(state.override.version)))return state.override;
  return cfg;
 }
 function body(opts){
  const year=schoolYear(opts.month);
  const cfg=versionConfig(opts),manual=cfg?.mode==="manual";
  const loaded=!!cfg,active=state.year===year&&state.editing;
  const periods=active?state.draft||[]:cfg?.periods||[];
  const version=Number(cfg?.version)||0;
  let html='<header class="salary-vacation-head"><div><h2>Calendrier des vacances</h2>'+
   '<p>Année scolaire '+year+'–'+(year+1)+' · Dates à saisir manuellement pour les calculs des salaires.</p></div>'+
   '<div class="salary-vacation-mode">'+(loaded?(manual?"Calendrier manuel enregistré":"Calendrier officiel actif"):"Chargement du calendrier…")+'</div></header>';
  if(state.year===year&&state.error)html+='<p class="err" role="alert">'+esc(state.error)+'</p>';
  if(state.year===year&&state.info)html+='<p class="salary-vacation-feedback" role="status">'+esc(state.info)+'</p>';
  if(!loaded){
   html+='<p class="muted">Chargement des périodes et des autorisations…</p>';
  }else if(active){
   html+='<p class="muted">Saisissez les dates <b>incluses</b> dans chaque période. Séparez les semaines payées et non rémunérées en deux lignes. Les mêmes périodes servent à tous les salariés ; les horaires restent propres à chacun.</p>'+
    '<div class="salary-vacation-rows">'+periods.map((p,i)=>
     '<div class="salary-vacation-entry" data-vacation-entry="'+i+'">'+
     '<label>Intitulé<input data-vacation-name type="text" maxlength="80" placeholder="Ex. Noël — 1re semaine" value="'+esc(p.name)+'"></label>'+
     '<label>Début<input data-vacation-start type="date" min="'+year+'-09-01" max="'+(year+1)+'-08-31" value="'+esc(p.start)+'"></label>'+
     '<label>Fin incluse<input data-vacation-end type="date" min="'+year+'-09-01" max="'+(year+1)+'-08-31" value="'+esc(p.end)+'"></label>'+
     '<label>Traitement<select data-vacation-kind><option value="unpaid"'+(p.kind==="unpaid"?" selected":"")+'>Vacances non rémunérées</option>'+
     '<option value="paid"'+(p.kind==="paid"?" selected":"")+'>Congés payés</option></select></label>'+
     '<button type="button" class="btn secondary" data-vacation-remove="'+i+'"'+(state.busy?" disabled":"")+'>Retirer</button>'+
     '</div>').join("")+'</div>'+
    '<div class="salary-vacation-actions"><button type="button" class="btn secondary" data-vacation-add'+(state.busy||periods.length>=36?" disabled":"")+'>+ Ajouter une période</button>'+
    '<button type="button" class="btn primary" data-vacation-save'+(state.busy?" disabled":"")+'>Enregistrer les dates</button>'+
    '<button type="button" class="btn secondary" data-vacation-cancel'+(state.busy?" disabled":"")+'>Annuler</button></div>'+
    '<p class="muted">La validation empêche les chevauchements. Les modifications enregistrées remplacent les dates automatiques pour toute cette année scolaire. Aucune fiche de paie ni aucun virement n’est modifié.</p>';
  }else{
   if(periods.length){
    html+='<div class="table"><table class="salary-vacation-table"><thead><tr><th>Période</th><th>Début</th><th>Fin incluse</th><th>Statut</th></tr></thead><tbody>'+
     periods.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(p.start)+'</td><td>'+esc(p.end)+'</td><td>'+esc(label(p.kind))+'</td></tr>').join("")+
     '</tbody></table></div>';
   }else{
    html+='<p class="muted">Aucune période enregistrée manuellement. Le calendrier officiel reste utilisé pour l’instant.</p>';
   }
   html+='<p class="salary-vacation-notice">Il faut saisir <b>toutes les périodes de vacances de l’année scolaire</b>. Après activation du calendrier manuel, les jours non couverts par une période restent des jours de travail selon les horaires de chaque salarié.</p>';
   if(opts.canWrite)html+='<button type="button" class="btn primary" data-vacation-edit>'+
    (manual?"Modifier les périodes":"Saisir les périodes de vacances")+'</button>';
   else html+='<p class="muted">Lecture seule : demandez les droits de modification des salaires pour enregistrer des dates.</p>';
  }
  return html;
 }
 function panel(opts){
  const year=schoolYear(opts.month);
  if(state.year!==year&&!state.busy){state.year=year;state.editing=false;state.draft=null;state.error="";state.info="";}
  return '<section class="card salary-vacation-settings" id="salaryVacationManager">'+body(opts)+'</section>';
 }
 function mount(opts){
  const root=document.getElementById("salaryVacationManager");
  if(!root)return;
  const year=schoolYear(opts.month);
  const redraw=()=>{if(root.isConnected)root.innerHTML=body(opts)};
  const collect=()=>{state.draft=[...root.querySelectorAll("[data-vacation-entry]")].map(el=>({
   name:el.querySelector("[data-vacation-name]").value,
   start:el.querySelector("[data-vacation-start]").value,
   end:el.querySelector("[data-vacation-end]").value,
   kind:el.querySelector("[data-vacation-kind]").value
  }))};
  root.addEventListener("click",async event=>{
   const button=event.target.closest?.("button");
   if(!button||state.busy||!opts.canWrite)return;
   if(button.hasAttribute("data-vacation-edit")){
    const cfg=versionConfig(opts);
    state.year=year;state.editing=true;state.error="";state.info="";
    state.draft=cfg?.periods?.length?cfg.periods.map(p=>({...p})):[emptyRow()];
    redraw();return;
   }
   if(!state.editing||state.year!==year)return;
   if(button.hasAttribute("data-vacation-cancel")){
    state.editing=false;state.draft=null;state.error="";redraw();return;
   }
   if(button.hasAttribute("data-vacation-add")){
    collect();state.draft.push(emptyRow());redraw();return;
   }
   if(button.hasAttribute("data-vacation-remove")){
    const ix=Number(button.dataset.vacationRemove);
    collect();state.draft.splice(ix,1);redraw();return;
   }
   if(!button.hasAttribute("data-vacation-save"))return;
   collect();
   const issue=validate(year,state.draft);
   if(issue){state.error=issue;redraw();return}
   const cfg=versionConfig(opts);
   state.busy=true;state.error="";redraw();
   try{
    const reply=await opts.onSave({school_year:year,version:Number(cfg?.version)||0,periods:state.draft});
    if(!reply?.ok||reply.mode!=="manual"||reply.school_year!==year||!Number.isInteger(reply.version))
     throw Error("Enregistrement non confirmé par le serveur.");
    state.override={school_year:year,mode:"manual",periods:reply.periods,version:reply.version,updated_at:reply.updated_at};
    state.editing=false;state.draft=null;state.info="Périodes enregistrées. Les calculs des mois concernés sont actualisés.";
    await opts.onSaved(reply);
   }catch(error){state.error=String(error?.message||"Impossible d’enregistrer les périodes.");}
   finally{state.busy=false;redraw()}
  });
 }
 global.ChambertinVacationEditor={panel,mount,validate,schoolYear};
})(window);
