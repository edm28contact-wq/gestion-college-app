"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const ts=fs.readFileSync("supabase/functions/personnel-planning/index.ts","utf8");
const start=ts.indexOf("// Calendrier scolaire publié en UTC");
const end=ts.indexOf(' if(action==="calendar-month"&&req.method==="GET"){',start);
assert.ok(start>0&&end>start);
const helpers=ts.slice(start,end)
 .replace("utcDate:string):string|null","utcDate)")
 .replace("(key:string)","(key)")
 .replace("rows:any[]):{name:string,start:string,end:string}[]","rows)");
const ctx={Intl,Date,Map};
vm.runInNewContext(helpers+"\nthis.normalizer=normalizeZoneCSchoolVacations;this.localDate=calendarParisDate;",ctx);
const normalize=ctx.normalizer;
const officialRow={
 description:"Vacances de Noël",start_date:"2026-12-18T23:00:00+00:00",
 end_date:"2027-01-03T23:00:00+00:00",zones:"Zone C",population:"-"
};
test("La valeur population « - » de l'API ministérielle est acceptée et dédupliquée",()=>{
 const results=normalize(Array.from({length:5},()=>({...officialRow})));
 assert.equal(results.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(results[0])),{
  name:"Vacances de Noël",start:"2026-12-19",end:"2027-01-04"
 });
});
test("Les limites UTC d'hiver et d'été sont converties à Europe/Paris avant d'être tronquées",()=>{
 assert.equal(ctx.localDate("2026-12-18T23:00:00+00:00"),"2026-12-19");
 assert.equal(ctx.localDate("2027-01-03T23:00:00+00:00"),"2027-01-04");
 assert.equal(ctx.localDate("2027-07-02T22:00:00+00:00"),"2027-07-03");
 assert.equal(ctx.localDate("2027-09-01T22:00:00+00:00"),"2027-09-02");
 assert.equal(ctx.localDate("invalide"),null);
});
test("Zone C : les lignes d'une autre zone ou d'une population restreinte ne sont pas retenues",()=>{
 const records=normalize([
  {...officialRow,zones:"Zone B"},
  {...officialRow,population:"Enseignants"},
  {...officialRow,population:"Élèves"},
  {...officialRow,population:"tous"}
 ]);
 assert.equal(records.length,1);
 assert.equal(records[0].start,"2026-12-19");
});
test("Décembre 2026 : le backend refuse une liste de vacances illisible et possède la référence officielle de secours",()=>{
 assert.match(ts,/vacationRows\?\.length&&!vacations\?\.length\)vacations=null/);
 assert.match(ts,/month==="2026-12"/);
 assert.match(ts,/2026-12-19/);
 assert.match(ts,/2027-01-04/);
 assert.match(ts,/source_school:schoolSource/);
 assert.match(ts,/2026-12-25/);
 assert.match(ts,/public_holidays_verified:holidays!==null/);
});
