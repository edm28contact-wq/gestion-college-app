"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const code=fs.readFileSync("college/admin/salaires.js","utf8");
const ctx={esc:value=>String(value??"")};
vm.createContext(ctx);
vm.runInContext(code+"\nthis.audit={salaryCalendarBreakdown,salaryCalendarResultHtml,salaryHoursResultHtml,salaryHoursBreakdown,salaryCalendars};",ctx);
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
 assert.match(api.salaryCalendarResultHtml(person,"2026-12"),/17/);
 assert.match(api.salaryCalendarResultHtml(person,"2026-12"),/6 jour\(s\) de vacances à confirmer/);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/55 h.*30 h/);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/horaires scolaires reconduits/);
 const excluded=api.salaryCalendarBreakdown({...person,exclude_school_holidays:true},"2026-12");
 assert.equal(excluded.net,11);
 assert.equal(excluded.schoolDays,6);
 assert.equal(excluded.vacationAssumedDays,0);
 assert.equal(excluded.monthlyScheduledMinutes,3300);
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
 assert.match(api.salaryCalendarResultHtml(person,"2026-12"),/2 jour\(s\) inhabituels/);
 assert.match(api.salaryHoursResultHtml(person,"2026-12"),/jour\(s\) supplémentaires dans le planning de vacances/);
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
}));
test("Détails de paie : séparation scolaire/vacances et anomalie des mercredis visibles",()=>{
 assert.match(code,/detailStat\("Période scolaire"/);
 assert.match(code,/detailStat\("Vacances scolaires"/);
 assert.match(code,/detailStat\("Jours fériés exclus"/);
 assert.match(code,/calendar\.vacationAssumedDays\?"Vacances à confirmer"/);
 assert.match(code,/calendar\.vacationAdditionalDays\?"Jours à vérifier"/);
 assert.match(code,/Les heures calculées restent indicatives jusqu’à validation/);
});
