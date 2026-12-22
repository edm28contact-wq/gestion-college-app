"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const salary=fs.readFileSync("college/admin/salaires.js","utf8");
const back=fs.readFileSync("supabase/functions/personnel-planning/index.ts","utf8");
const editor=fs.readFileSync("college/admin/salary-vacations.js","utf8");
const html=fs.readFileSync("college/admin/index.html","utf8");
const styles=fs.readFileSync("college/admin/admin-layout.css","utf8");
const env={window:{},Date};
vm.runInNewContext(editor,env);
const manager=env.window.ChambertinVacationEditor;
const ctx={esc:value=>String(value??"")};
vm.createContext(ctx);
vm.runInContext(salary+"\nthis.audit={salaryCalendars,salaryCalendarBreakdown,salaryAccountingMetrics,salaryHoursResultHtml};",ctx);
const calc=ctx.audit;
const staff=(name="MEDJEBER")=>{
 const days=[1,2,4,5];
 return {id:"test-employee",name,working_weekdays:days,
  weekly_work_slots:days.flatMap(day=>[{day,start:"10:30",end:"11:50"},{day,start:"12:20",end:"16:00"}]),
  exclude_school_holidays:false,exclude_public_holidays:true,benefits_in_kind:[]};
};
const holidays=[{date:"2026-12-25",name:"Noël"}];
const periods=[
 {name:"Première semaine",start:"2026-12-19",end:"2026-12-27",kind:"paid"},
 {name:"Deuxième semaine",start:"2026-12-28",end:"2027-01-03",kind:"unpaid"}
];
function forMonth(month,fn){
 const orig=calc.salaryCalendars.get(month);
 try{
  calc.salaryCalendars.set(month,{month,holidays,
   vacation_source:"manual",vacation_config:{school_year:2026,mode:"manual",version:1,periods},
   vacations:periods});
  return fn();
 }finally{
  if(orig)calc.salaryCalendars.set(month,orig);else calc.salaryCalendars.delete(month);
 }
}
test("L'éditeur valide les dates inclusives, les chevauchements et l'année scolaire",()=>{
 assert.equal(manager.schoolYear("2026-12"),2026);
 assert.equal(manager.schoolYear("2027-01"),2026);
 assert.equal(manager.schoolYear("2027-08"),2026);
 assert.equal(manager.schoolYear("2027-09"),2027);
 assert.equal(manager.validate(2026,periods),"");
 assert.match(manager.validate(2026,[]),/1 à 36/);
 assert.match(manager.validate(2026,[...periods,{name:"Chevauchement",start:"2026-12-27",end:"2026-12-30",kind:"paid"}]),/chevauchent/);
 assert.match(manager.validate(2026,[{name:"Trop loin",start:"2027-09-01",end:"2027-09-03",kind:"paid"}]),/Vérifiez/);
 assert.match(manager.validate(2026,[{name:"Jour invalide",start:"2027-02-29",end:"2027-03-01",kind:"paid"}]),/Vérifiez/);
});
test("Le calendrier manuel remplace la semaine payée supposée, sans toucher aux horaires habituels",()=>forMonth("2026-12",()=>{
 const r=calc.salaryCalendarBreakdown(staff(),"2026-12");
 assert.equal(r.leave.ready,true);
 assert.equal(r.leave.provisional,false);
 assert.equal(r.leave.manualCalendar,true);
 assert.equal(r.leave.workMinutes,3300);
 assert.equal(r.leave.workDays,11);
 assert.equal(r.leave.paidDays,3);
 assert.equal(r.leave.paidMinutes,900);
 assert.equal(r.leave.unpaidDays,3);
 assert.equal(r.leave.unpaidMinutes,900);
 const classifications=Object.fromEntries(Array.from(r.leave.daily,x=>[x.date,x.kind]));
 assert.equal(classifications["2026-12-21"],"conge_paye_propose");
 assert.equal(classifications["2026-12-28"],"conge_non_remunere_propose");
 assert.equal(classifications["2026-12-25"],"ferie");
 const payroll=calc.salaryAccountingMetrics(staff(),"2026-12");
 assert.equal(payroll.plannedMinutes,3300);
 assert.equal(payroll.plannedDays,11);
 assert.match(calc.salaryHoursResultHtml(staff(),"2026-12"),/Dates saisies manuellement/);
}));
test("Les horaires de vacances archivés ne réintroduisent pas les mercredis non travaillés en mode manuel",()=>forMonth("2026-12",()=>{
 const p=staff("MOREL");
 const r=calc.salaryCalendarBreakdown(p,"2026-12");
 assert.equal(r.leave.workDays,11);
 assert.equal(r.leave.paidDays,3);
 assert.equal(r.leave.unpaidDays,3);
 assert.equal(r.vacationAdditionalDays,0);
 assert.equal(r.leave.daily.some(x=>x.date==="2026-12-23"),false);
}));
test("Le formulaire est accessible dans Compta salaire et dans les paramètres du personnel",()=>{
 assert.match(salary,/salaryVacationPanel\(month\)/);
 assert.match(salary,/nav\+salaryVacationPanel\(salaryMonth\)/);
 assert.match(salary,/salaryVacationMount\(month\)/);
 assert.match(salary,/salaryVacationMount\(salaryMonth\)/);
 assert.match(html,/salary-vacations\.js\?v=20261222-vacations1/);
 assert.match(html,/salaires\.js\?v=20261222-vacations1/);
 assert.match(styles,/salary-vacation-entry/);
 assert.match(editor,/Fin incluse/);
 assert.match(editor,/Enregistrer les dates/);
 assert.match(editor,/Vacances non rémunérées/);
 assert.match(editor,/Congés payés/);
});
test("Le SIRET employeur est bien en grand à côté de la connexion TESE",()=>{
 assert.match(salary,/SIRET : 32582740000012/);
 assert.match(salary,/Identifiant employeur pour la connexion au TESE/);
 assert.match(salary,/salary-tese-identity/);
 assert.match(styles,/salary-tese-identity strong/);
 assert.match(salary,/https:\/\/www\.letese\.urssaf\.fr\//);
});
test("API : lecture autorisée, écriture limitée et versions concurrentes contrôlées",()=>{
 assert.match(back,/action==="vacation-settings"&&req\.method==="GET"/);
 assert.match(back,/action==="vacation-settings"&&req\.method==="POST"/);
 assert.match(back,/if\(!user\.salaryWrite\)return reply\(\{error:"Modification des vacances/);
 assert.match(back,/eq\("version",version\)/);
 assert.match(back,/q\.error\.code==="23505"/);
 assert.match(back,/items\.length<1\|\|items\.length>36/);
 assert.match(back,/periods\[i\]\.start<=periods\[i-1\]\.end/);
 assert.match(back,/vacation_source:manualForMonth\?"manual":"official"/);
 assert.match(back,/manualForMonth=!!manualCalendar\?\.periods\?\.some/);
 assert.match(back,/manualForMonth\?Promise\.resolve\(null\):safeFetch\(schoolUrl\.toString\(\)\)/);
 assert.match(back,/calendarResult=await db\.from\("college_payroll_vacation_calendars"\)/);
 assert.match(back,/user\.username/);
});
test("Le changement de mois conserve l'année scolaire et n'extrapole pas les indemnités",()=>{
 assert.match(salary,/editor\.schoolYear\(cached\)===result\.school_year/);
 assert.match(salary,/await salaryCalendarEnsure\(month,true\)/);
 assert.match(editor,/Aucune fiche de paie ni aucun virement n’est modifié/);
 assert.match(salary,/Les équivalences horaires ne sont pas des heures travaillées ni une indemnité calculée/);
});
