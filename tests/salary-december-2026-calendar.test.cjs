"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync("college/admin/salaires.js","utf8");
const ctx={esc:value=>String(value??"")};
vm.createContext(ctx);
vm.runInContext(code+"\nthis.audit={salaryCalendarBreakdown,salaryCalendarResultHtml,salaryHoursResultHtml,salaryHoursBreakdown,salaryAccountingMetrics,salaryCalendars};",ctx);
const api=ctx.audit;
const weekdaySlots=days=>days.flatMap(day=>[{day,start:"10:30",end:"11:50"},{day,start:"12:20",end:"16:00"}]);
const staff=(id,name,days,slots,extra={})=>({
 id,name,working_weekdays:days,weekly_work_slots:slots,
 exclude_public_holidays:true,exclude_school_holidays:false,...extra
});
const calendar={
 month:"2026-12",zone:"C",
 holidays:[{date:"2026-12-25",name:"Noël"}],
 vacations:[{name:"Noël",start:"2026-12-19",end:"2027-01-04"}]
};
function runWithHistory(history,callback){
 const previousCalendar=api.salaryCalendars.get("2026-12");
 ctx.importedHistory=history;
 vm.runInContext("salaryScheduleHistory=importedHistory;salaryScheduleHistoryLoaded=true;",ctx);
 api.salaryCalendars.set("2026-12",calendar);
 try{return callback()}
 finally{
  vm.runInContext("salaryScheduleHistory=[];salaryScheduleHistoryLoaded=false;",ctx);
  if(previousCalendar===undefined)api.salaryCalendars.delete("2026-12");
  else api.salaryCalendars.set("2026-12",previousCalendar);
 }
}
test("Décembre 2026 : salarié sans planning de vacances, les heures sont proposées mais signalées à confirmer",()=>runWithHistory([],()=>{
 const person=staff("medjeber","MEDJEBER",[1,2,4,5],weekdaySlots([1,2,4,5]));
 const r=api.salaryCalendarBreakdown(person,"2026-12");
 assert.equal(r.net,17);
 assert.equal(r.schoolPeriodDays,11);
 assert.equal(r.vacationPeriodDays,6);
 assert.equal(r.schoolPeriodMinutes,3300);
 assert.equal(r.vacationPeriodMinutes,1800);
 assert.equal(r.monthlyScheduledMinutes,5100);
 assert.equal(r.publicDays,1);
 assert.equal(r.vacationAssumedDays,6);
 assert.equal(r.vacationAdditionalDays,0);
 assert.equal(r.leave.ready,true);
 assert.equal(r.leave.workDays,11);
 assert.equal(r.leave.workMinutes,3300);
 assert.equal(r.leave.paidDays,3);
 assert.equal(r.leave.paidMinutes,900);
 assert.equal(r.leave.unpaidDays,3);
 assert.equal(r.leave.unpaidMinutes,900);
 assert.equal(r.leave.holidayDays,1);
 const kinds=Object.fromEntries(Array.from(r.leave.daily,item=>[item.date,item.kind]));
 assert.equal(kinds["2026-12-21"],"conge_non_remunere_propose");
 assert.equal(kinds["2026-12-25"],"ferie");
 assert.equal(kinds["2026-12-28"],"conge_paye_propose");
 assert.equal(kinds["2026-12-18"],"travail");
 const hours=api.salaryHoursBreakdown(person,"2026-12");
 assert.equal(hours.monthlyMinutes,3300);
 const payroll=api.salaryAccountingMetrics(person,"2026-12");
 assert.equal(payroll.plannedDays,11);
 assert.equal(payroll.plannedMinutes,3300);
 assert.equal(payroll.estimatedWorkedDays,11);
 assert.match(api.salaryCalendarResultHtml(person,"2026-12"),/11/);
 assert.match(api.salaryCalendarResultHtml(person,"2026-12"),/congés payés/);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/55 h 00.*15 h 00.*15 h 00/);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/Hypothèse de dates à confirmer/);
 const excluded=api.salaryCalendarBreakdown({...person,exclude_school_holidays:true},"2026-12");
 assert.equal(excluded.net,11);
 assert.equal(excluded.schoolDays,6);
 assert.equal(excluded.vacationAssumedDays,0);
 assert.equal(excluded.monthlyScheduledMinutes,3300);
 assert.equal(excluded.leave.workMinutes,3300);
 assert.equal(excluded.leave.paidMinutes,900);
 assert.equal(excluded.leave.unpaidMinutes,900);
}));
test("Décembre 2026 : archive de vacances Morel calcule ses mercredis, mais les signale",()=>runWithHistory([
 {id:"annual-morel",personnel_id:"morel",employee_name:"MOREL",schedule_scope:"individual",
  source_start:"2026-09-01",source_end:"2027-08-31",
  vacation_periods:[{name:"Noël",start:"2026-12-19",end:"2027-01-03"}],
  vacation_weekly_work_slots:[1,2,3,4,5].flatMap(day=>[
   {day,start:"09:00",end:"12:00"},{day,start:"13:00",end:"16:00"}])
 }
],()=>{
 const person=staff("morel","MOREL",[1,2,4,5],weekdaySlots([1,2,4,5]));
 const r=api.salaryCalendarBreakdown(person,"2026-12");
 assert.equal(r.schoolPeriodDays,11);
 assert.equal(r.vacationPeriodDays,8);
 assert.equal(r.schoolPeriodMinutes,3300);
 assert.equal(r.vacationPeriodMinutes,2880);
 assert.equal(r.monthlyScheduledMinutes,6180);
 assert.equal(r.vacationDays,8);
 assert.equal(r.publicDays,1);
 assert.equal(r.vacationAssumedDays,0);
 assert.equal(r.vacationAdditionalDays,2);
 assert.equal(r.leave.workDays,11);
 assert.equal(r.leave.workMinutes,3300);
 assert.equal(r.leave.paidMinutes,900);
 assert.equal(r.leave.unpaidMinutes,900);
 assert.equal(r.leave.paidDays,3);
 assert.equal(r.leave.unpaidDays,3);
 const payroll=api.salaryAccountingMetrics(person,"2026-12");
 assert.equal(payroll.plannedDays,11);
 assert.equal(payroll.plannedMinutes,3300);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/55 h 00.*15 h 00.*15 h 00/);
 assert.match(code,/Conflit de planning/);
}));
test("Décembre 2026 : pas de férié fictif ni de vacances comptées deux fois",()=>runWithHistory([],()=>{
 const person=staff("t","TEST",[1,2,3,4,5],[1,2,3,4,5].map(day=>({day,start:"09:00",end:"17:00"})));
 const r=api.salaryCalendarBreakdown(person,"2026-12");
 assert.equal(r.net,22);
 assert.equal(r.schoolPeriodDays,14);
 assert.equal(r.vacationPeriodDays,8);
 assert.equal(r.monthlyScheduledMinutes,(14+8)*8*60);
 assert.equal(r.publicDays,1);
 assert.equal(r.vacationAssumedDays,8);
 assert.equal(r.schoolPeriodMinutes+r.vacationPeriodMinutes,r.monthlyScheduledMinutes);
 assert.equal(r.leave.workDays,14);
 assert.equal(r.leave.workMinutes,14*8*60);
 assert.equal(r.leave.paidDays,4);
 assert.equal(r.leave.unpaidDays,4);
 assert.equal(r.leave.paidMinutes,32*60);
 assert.equal(r.leave.unpaidMinutes,32*60);
 assert.equal(r.leave.holidayDays,1);
 assert.deepEqual(Array.from(r.leave.paidWindows),["Noël : 2026-12-28 au 2027-01-03"]);
}));
test("Détails de paie : séparation scolaire/vacances et anomalie des mercredis visibles",()=>{
 assert.match(code,/detailStat\("Période scolaire"/);
 assert.match(code,/detailStat\("Congés payés"/);
 assert.match(code,/detailStat\("Congés non rémunérés"/);
 assert.match(code,/detailStat\("Jours fériés exclus"/);
 assert.match(code,/Congés à confirmer/);
 assert.match(code,/dates à confirmer avant la paie/i);
 assert.match(code,/Les équivalences horaires ne sont pas des heures travaillées ni une indemnité calculée/);
});

test("Juillet 2027 : quatre semaines de congés payés sans transformer les congés en travail",()=>{
 const previous=api.salaryCalendars.get("2027-07");
 api.salaryCalendars.set("2027-07",{holidays:[{date:"2027-07-14"}],
  vacations:[{name:"Été",start:"2027-07-03",end:"2027-09-01"}]});
 try{
  const p=staff("jul","TEST",[1,2,3,4,5],[1,2,3,4,5].map(day=>({day,start:"09:00",end:"17:00"})));
  const r=api.salaryCalendarBreakdown(p,"2027-07");
  assert.equal(r.leave.ready,true);
  assert.equal(r.leave.workDays,2);
  assert.equal(r.leave.workMinutes,16*60);
  assert.equal(r.leave.paidDays,19);
  assert.equal(r.leave.paidMinutes,19*8*60);
  assert.equal(r.leave.unpaidDays,0);
  assert.equal(r.leave.unpaidMinutes,0);
  assert.equal(r.leave.holidayDays,1);
  assert.deepEqual(Array.from(r.leave.paidWindows),["Juillet : 2027-07-05 au 2027-08-01"]);
 }finally{
  if(previous===undefined)api.salaryCalendars.delete("2027-07");
  else api.salaryCalendars.set("2027-07",previous);
 }
});
test("Autres vacances scolaires : non rémunérées, sans travail ni indemnité proposée",()=>{
 const month="2027-02",previous=api.salaryCalendars.get(month);
 api.salaryCalendars.set(month,{holidays:[],vacations:[{name:"Hiver",start:"2027-02-06",end:"2027-02-22"}]});
 try{
  const p=staff("hiver","TEST",[1,2,3,4,5],[1,2,3,4,5].map(day=>({day,start:"09:00",end:"17:00"})));
  const r=api.salaryCalendarBreakdown(p,month);
  assert.equal(r.leave.ready,true);
  assert.equal(r.leave.paidDays,0);
  assert.equal(r.leave.unpaidDays,10);
  assert.equal(r.leave.unpaidMinutes,80*60);
  assert.equal(r.leave.workDays,10);
  assert.equal(r.leave.workMinutes,80*60);
 }finally{
  if(previous===undefined)api.salaryCalendars.delete(month);
  else api.salaryCalendars.set(month,previous);
 }
});
test("Noël 2026 : le 25 décembre est traité comme férié, et non comme congé sans solde",()=>runWithHistory([],()=>{
 const p=staff("fetes","TEST",[1,2,3,4,5],[1,2,3,4,5].map(day=>({day,start:"09:00",end:"17:00"})));
 const r=api.salaryCalendarBreakdown(p,"2026-12");
 assert.equal(r.leave.paidDays,4);
 assert.equal(r.leave.unpaidDays,4);
 assert.equal(r.leave.holidayDays,1);
 assert.equal(r.leave.paidMinutes+r.leave.unpaidMinutes+r.leave.workMinutes,22*8*60);
}));

test("Décembre 2026 : si le flux scolaire renvoie zéro vacance, le calcul de paie est bloqué et non surévalué",()=>runWithHistory([],()=>{
 const person=staff("z","TEST",[1,2,3,4,5],[1,2,3,4,5].map(day=>({day,start:"09:00",end:"17:00"})));
 api.salaryCalendars.set("2026-12",{...calendar,vacations:[]});
 const r=api.salaryCalendarBreakdown(person,"2026-12");
 assert.equal(r.leave.enabled,true);
 assert.equal(r.leave.ready,false);
 assert.match(r.leave.reason,/Vacances de Noël 2026 absentes/);
 const payroll=api.salaryAccountingMetrics(person,"2026-12");
 assert.equal(payroll.plannedMinutes,null);
 assert.equal(payroll.plannedDays,null);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/Heures du mois non confirmées/);
}));
test("Les journées de congés sont traçables sans être déclarées travaillées",()=>{
 assert.match(code,/Voir le calcul jour par jour/);
 assert.match(code,/Congé payé — date à confirmer/);
 assert.match(code,/Congé non rémunéré — date à confirmer/);
 assert.match(code,/Travail prévu/);
 assert.match(code,/Calendrier officiel de décembre 2026/);
});
