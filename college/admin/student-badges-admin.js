/* Préparation des badges élèves. Aucun encodage matériel n'est simulé. */
(() => {
 "use strict";
 let selectedClass = "";
 const esc = value => String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 function renderBadgeSummary(students,badges) {
  const box=document.getElementById("studentBadgeContents");
  if(!box)return;
  const byStudent=new Map(badges.map(b=>[b.student_id,b]));
  const active=students.filter(s=>s.active);
  const classes=[...new Set(active.map(s=>s.class_name||"Non renseignée"))].sort((a,b)=>a.localeCompare(b,"fr"));
  if(selectedClass&&!classes.includes(selectedClass))selectedClass="";
  const assigned=active.filter(s=>byStudent.has(s.id)).length;
  const uhfReady=active.filter(s=>byStudent.get(s.id)?.uhf_ready).length;
  const pending=active.filter(s=>!byStudent.has(s.id)).length;
  const filtered=active.filter(s=>!selectedClass||(s.class_name||"Non renseignée")===selectedClass)
    .sort((a,b)=>a.class_name.localeCompare(b.class_name,"fr")||a.last_name.localeCompare(b.last_name,"fr")||a.first_name.localeCompare(b.first_name,"fr"));
  box.innerHTML=
   '<div class="grid"><div class="card"><div class="muted">Élèves actifs</div><div class="kpi">'+active.length+'</div></div><div class="card"><div class="muted">Badges actifs vérifiés</div><div class="kpi">'+assigned+'</div></div><div class="card"><div class="muted">À encoder</div><div class="kpi">'+pending+'</div></div><div class="card"><div class="muted">Identifiants UHF associés</div><div class="kpi">'+uhfReady+'</div></div></div>'+
   '<div class="card"><h3>Parcours d\'encodage prévu</h3>'+
   '<p>Choisir une classe, puis présenter le badge vierge. Le futur encodeur écrira et relira la carte NFC et, si nécessaire, sa partie UHF. Après vérification et enregistrement sécurisé : coche verte et passage immédiat à l\'élève suivant, sans bouton.</p>'+
   '<p class="muted"><strong>État : encodeur non connecté.</strong> Aucun badge ne sera déclaré programmé avant une écriture et une relecture réelles. Le matériel NFC/UHF reste à choisir et tester.</p></div>'+
   '<div class="card"><label for="studentBadgeClass">Classe à préparer</label><select id="studentBadgeClass"><option value="">Toutes les classes</option>'+classes.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join("")+'</select></div>'+
   '<div class="table"><table><thead><tr><th>Classe</th><th>Nom</th><th>Prénom</th><th>Badge</th><th>NFC/UHF</th></tr></thead><tbody>'+
   filtered.map(s=>{
     const badge=byStudent.get(s.id);
     return '<tr><td>'+esc(s.class_name||"Non renseignée")+'</td><td>'+esc(s.last_name)+'</td><td>'+esc(s.first_name)+'</td><td>'+(badge?esc(badge.badge_number):"À encoder")+'</td><td>'+(badge?(badge.uhf_ready?"Vérifié NFC + associé UHF":"NFC vérifié ; UHF manquant"):"En attente")+'</td></tr>';
   }).join("")+'</tbody></table>'+(filtered.length?"":'<p class="muted" style="padding:12px">Aucun élève à afficher.</p>')+'</div>';
  const selector=document.getElementById("studentBadgeClass");
  selector.value=selectedClass;
  selector.addEventListener("change",()=>{selectedClass=selector.value;renderBadgeSummary(students,badges);});
 }
 async function page() {
  const box=document.getElementById("content");if(!box)return;
  box.innerHTML='<div class="card"><h2>Badges élèves NFC + UHF</h2><p class="muted">Préparation des lots et suivi des encodages. La cantine est prioritaire ; le portail UHF reste informatif.</p><div id="studentBadgeError" class="status"></div></div><div id="studentBadgeContents"><div class="card">Chargement…</div></div>';
  try {
   const [studentResult,badgeResult]=await Promise.all([call(ADMIN,"students-list"),call(ADMIN,"student-badges-status")]);
   if(document.getElementById("studentBadgeContents"))renderBadgeSummary(studentResult.students||[],badgeResult.badges||[]);
  } catch(error) {
   const e=document.getElementById("studentBadgeError"),el=document.getElementById("studentBadgeContents");
   if(e){e.textContent=error.message||"Impossible de charger les badges.";e.className="status err";}
   if(el)el.replaceChildren();
  }
 }
 window.collegeStudentBadgesPage=page;
})();