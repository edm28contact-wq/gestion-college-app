/* Élèves : vue et gestion ; données accessibles uniquement via l'API authentifiée. */
(() => {
 "use strict";
 let students = [], loaded = false, inFlight = false, query = "", classFilter = "";
 const api = (action,method="GET",body) => window.call(window.ADMIN,action,method,body);
 const escapeText = value => String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 function message(value,isError=false) {
   const node=document.getElementById("studentMessage");
   if(node){node.textContent=value;node.className="status "+(isError?"err":"ok");}
 }
 async function load() {
   if(inFlight)return;
   inFlight=true;
   try {
     const result=await api("students-list");
     students=result.students||[];
     loaded=true;
     renderRows();
   } catch(error) {
     message(error.message||"Impossible de charger les élèves.",true);
   } finally {inFlight=false;}
 }
 function heading(title,subtitle) {
   return '<div class="card"><h2 style="margin-top:0">'+escapeText(title)+'</h2><p class="muted">'+escapeText(subtitle)+'</p><div id="studentMessage" class="status"></div></div>';
 }
 function filters() {
   return '<div class="card"><div class="fields"><div><label for="studentSearch">Rechercher un élève</label><input id="studentSearch" type="search" placeholder="Nom ou prénom" autocomplete="off"></div><div><label for="studentClass">Classe</label><select id="studentClass"><option value="">Toutes les classes</option></select></div></div></div><div id="studentsTable" class="table"></div>';
 }
 function renderRows() {
   const table=document.getElementById("studentsTable");
   if(!table)return;
   const classes=[...new Set(students.map(s=>s.class_name||"").filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr"));
   const select=document.getElementById("studentClass");
   if(select) {
     select.innerHTML='<option value="">Toutes les classes</option>'+classes.map(s=>'<option value="'+escapeText(s)+'">'+escapeText(s)+'</option>').join("");
     select.value=classFilter;
   }
   const norm=x=>String(x||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
   const filtered=students.filter(s=>(!classFilter||s.class_name===classFilter)&&norm(s.last_name+" "+s.first_name+" "+s.first_name+" "+s.last_name).includes(norm(query)));
   const rows=filtered.map(s=>'<tr><td>'+escapeText(s.last_name)+'</td><td>'+escapeText(s.first_name)+'</td><td>'+escapeText(s.class_name||"Non renseignée")+'</td><td>'+(s.active?"Actif":"Archivé")+'</td><td><button class="btn secondary compact" data-student-edit="'+escapeText(s.id)+'">Fiche</button></td></tr>').join("");
   table.innerHTML='<p class="muted" style="padding:8px 12px">'+filtered.length+' élève(s) affiché(s) · '+students.length+' enregistré(s)</p><table><thead><tr><th>Nom</th><th>Prénom</th><th>Classe</th><th>Statut</th><th>Fiche</th></tr></thead><tbody>'+rows+'</tbody></table>';
   if(!filtered.length)table.innerHTML+='<p class="muted" style="padding:12px">Aucun élève trouvé.</p>';
 }
 function initFilters() {
   document.getElementById("studentSearch")?.addEventListener("input",event=>{query=event.target.value;renderRows();});
   document.getElementById("studentClass")?.addEventListener("change",event=>{classFilter=event.target.value;renderRows();});
   document.getElementById("studentsTable")?.addEventListener("click",event=>{
     const edit=event.target.closest("[data-student-edit]");
     if(edit)openStudent(edit.dataset.studentEdit);
   });
 }
 function listPage() {
   const host=document.getElementById("content");if(!host)return;
   host.innerHTML=heading("Liste des élèves","Liste centralisée des élèves du collège, classée par nom et filtrable par classe.")+filters();
   query="";classFilter="";initFilters();renderRows();load();
 }
 function managementPage() {
   const host=document.getElementById("content");if(!host)return;
   host.innerHTML=heading("Gestion des élèves","Ajouter, corriger ou archiver une fiche élève. Les badges seront reliés ultérieurement à ces fiches.")+
     '<div class="card"><div class="actions"><button id="studentAdd" class="btn primary">Ajouter un élève</button><button id="studentRefresh" class="btn secondary">Actualiser la liste</button></div></div>'+filters();
   query="";classFilter="";initFilters();
   document.getElementById("studentAdd")?.addEventListener("click",()=>openStudent(null));
   document.getElementById("studentRefresh")?.addEventListener("click",()=>load());
   renderRows();load();
 }
 function openStudent(id) {
   if(id&&typeof window.canPage==="function"&&!window.canPage("studentManagement")){message("Modification non autorisée.",true);return;}
   const existing=students.find(s=>s.id===id);
   if(id&&!existing){message("Élève introuvable.",true);return;}
   const target=document.getElementById("modal");if(!target)return;
   target.innerHTML='<div class="modal" role="dialog" aria-modal="true" aria-labelledby="studentDialogTitle"><div class="box"><h2 id="studentDialogTitle">'+(existing?"Modifier un élève":"Ajouter un élève")+'</h2><form id="studentForm"><div class="fields"><div><label for="studentLast">Nom</label><input id="studentLast" maxlength="120" required></div><div><label for="studentFirst">Prénom</label><input id="studentFirst" maxlength="120" required></div><div class="full"><label for="studentClassEdit">Classe</label><input id="studentClassEdit" maxlength="80" placeholder="Ex. 6e A"></div></div><div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">Enregistrer</button><button class="btn secondary" type="button" id="studentCancel">Annuler</button>'+(existing?'<button class="btn danger" type="button" id="studentArchive">'+(existing.active?"Archiver":"Réactiver")+'</button>':"")+'</div><div id="studentFormStatus" class="status" role="status"></div></form></div></div>';
   const byId=id=>document.getElementById(id);
   byId("studentLast").value=existing?.last_name||"";
   byId("studentFirst").value=existing?.first_name||"";
   byId("studentClassEdit").value=existing?.class_name||"";
   byId("studentCancel").addEventListener("click",()=>target.replaceChildren());
   byId("studentForm").addEventListener("submit",async e=>{
     e.preventDefault();
     const save=byId("studentForm").querySelector('[type="submit"]');
     save.disabled=true;
     try {
       await api("save-student","POST",{id:existing?.id,last_name:byId("studentLast").value,first_name:byId("studentFirst").value,class_name:byId("studentClassEdit").value});
       target.replaceChildren();await load();message("Fiche enregistrée.");
     } catch(error){byId("studentFormStatus").textContent=error.message||"Enregistrement impossible.";}
     finally{save.disabled=false;}
   });
   byId("studentArchive")?.addEventListener("click",async()=>{
     const button=byId("studentArchive");button.disabled=true;
     try {
       await api("set-student-active","POST",{id:existing.id,active:!existing.active});
       target.replaceChildren();await load();message(existing.active?"Élève archivé.":"Élève réactivé.");
     } catch(error){byId("studentFormStatus").textContent=error.message||"Modification impossible.";button.disabled=false;}
   });
 }
 window.collegeStudentListPage=listPage;
 window.collegeStudentManagementPage=managementPage;
})();