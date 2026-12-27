import { rfidStock } from "./rfid-stock.ts";
import { rfidProfile } from "./rfid.ts";
import { uuid, extraConfig, stockApps, stockCatalog, readEffectiveDays, generateReport, periods, dayAdd, holidayPeriod, activeHolidayRows, overlayHolidayWork, holidayDeclaration } from "./tablet-suite.ts";
const TABLE = "kitchen_tablet_settings";
const TARGET_C = 65;
const PAIR_MS = 10 * 60_000;
const SESSION_MS = 180 * 24 * 60 * 60_000;
const hex = (bytes: Uint8Array) => Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
const hash = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const randomHex = (length: number) => hex(crypto.getRandomValues(new Uint8Array(length)));
const iso = (time = Date.now()) => new Date(time).toISOString();
const read = (result: any) => { if (result.error) throw result.error; return result.data; };
const DEFAULT_DISPLAY = {mode:"swipe",page:"A",cycle_seconds:30,show_empty:true,history:true,brightness:0,volume:0,orientation:"auto"};
const integer = (v: any, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
const allowed = (v: any, values: string[]) => typeof v === "string" && values.includes(v);
const ROOM_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function tabletLayout(x:any){
  if(!x||!x.meater||!["A","B","C"].every(k=>Array.isArray(x.meater[k])))return null;
  const seen=new Set<number>(),meater:Record<string,number[]>={};
  for(const page of ["A","B","C"]){
    const slots=x.meater[page];
    if(slots.length>6)return null;
    for(const slot of slots){
      if(!integer(slot,1,12)||seen.has(slot))return null;
      seen.add(slot);
    }
    meater[page]=slots.slice();
  }
  if(x.govee!==null&&(!Array.isArray(x.govee)||x.govee.length>6||x.govee.some((v:any)=>typeof v!=="string"||!ROOM_ID.test(v))))return null;
  const govee=x.govee===null?null:x.govee.map((v:string)=>v.toLowerCase());
  if(govee&&new Set(govee).size!==govee.length)return null;
  if(seen.size===0&&govee&&govee.length===0)return null;
  return {meater,govee};
}
async function probeCatalog(c:any){
  const [probes,rooms]=await Promise.all([
    c.from("kitchen_meater_probes").select("slot,label").not("slot","is",null).order("slot"),
    c.from("kitchen_cold_rooms").select("id,label").is("archived_at",null).is("deleted_at",null).order("room_number")
  ]);
  if(probes.error||rooms.error)return null;
  return {meater:probes.data||[],govee:rooms.data||[]};
}
export const SUITE_PAGES=["A","B","C","Govee","Tasks","Menu","Planning","Reception","PMS","Stocks"];
export const DEFAULT_SUITE={pages:["A","B","C","Govee","Tasks"],start:null,photo_seconds:3,task_group:false,task_pending_only:false,cold_alarm:false,cold_delay:120,battery_low:20,clean_seconds:0,menus:[]};
export function tabletSuite(x:any){
  if(!x||!Array.isArray(x.pages)||x.pages.length<1||x.pages.length>SUITE_PAGES.length||x.pages.some((p:any)=>!SUITE_PAGES.includes(p))||new Set(x.pages).size!==x.pages.length||
     !x.pages.some((p:any)=>["A","B","C","Govee"].includes(p))||!(x.start===null||x.pages.includes(x.start))||
     !integer(x.photo_seconds,3,10)||typeof x.task_group!=="boolean"||typeof x.task_pending_only!=="boolean"||typeof x.cold_alarm!=="boolean"||
     !integer(x.cold_delay,60,900)||!integer(x.battery_low,5,50)||!(x.clean_seconds===0||integer(x.clean_seconds,15,60))||
     !Array.isArray(x.menus)||x.menus.length>31)return null;
  const dates=new Set<string>(),menus=[];
  for(const m of x.menus){
    if(!m||!validDate(m.day)||dates.has(m.day)||typeof m.menu!=="string"||!m.menu.trim()||m.menu.length>600||typeof m.notes!=="string"||m.notes.length>600)return null;
    dates.add(m.day);menus.push({day:m.day,menu:m.menu.trim(),notes:m.notes.trim()});
  }
  const extra=extraConfig(x);if(!extra)return null;
  return {...extra,pages:x.pages.slice(),start:x.start,photo_seconds:x.photo_seconds,task_group:x.task_group,task_pending_only:x.task_pending_only,cold_alarm:x.cold_alarm,cold_delay:x.cold_delay,battery_low:x.battery_low,clean_seconds:x.clean_seconds,menus:menus.sort((a,b)=>a.day.localeCompare(b.day))};
}
function displayConfig(x: any) {
  if (!x || !allowed(x.mode, ["swipe","cycle","fixed"]) || !allowed(x.page, ["A","B","C","Govee"]) ||
      !integer(x.cycle_seconds,10,120) || typeof x.show_empty !== "boolean" || typeof x.history !== "boolean" ||
      !(x.brightness===0||integer(x.brightness,20,100)) || !(x.volume===0||integer(x.volume,10,100)) ||
      !allowed(x.orientation,["auto","portrait","landscape"])) return null;
  const layout=x.layout==null?null:tabletLayout(x.layout);
  const suite=x.suite==null?null:tabletSuite(x.suite);
  if(x.suite!=null&&!suite)return null;
  if(x.layout!=null&&!layout)return null;
  if(layout&&x.mode==="fixed"&&(x.page==="Govee"?layout.govee?.length===0:!layout.meater[x.page].length))return null;
  return {mode:x.mode,page:x.page,cycle_seconds:x.cycle_seconds,show_empty:x.show_empty,history:x.history,
    brightness:x.brightness,volume:x.volume,orientation:x.orientation,...(typeof x.tasks_enabled==="boolean"?{tasks_enabled:x.tasks_enabled}:{}),...(layout?{layout}:{}),...(suite?{suite}:{})};
}
// Inclusive start, exclusive return-to-school date (Zone C, Service-Public F31952).
export const ZONE_C_VACATIONS=[
  ["2026-10-17","2026-11-02"],["2026-12-19","2027-01-04"],["2027-02-06","2027-02-22"],["2027-04-03","2027-04-19"],["2027-05-07","2027-05-08"],["2027-07-03","2027-09-02"],
  ["2027-10-23","2027-11-08"],["2027-12-18","2028-01-03"],["2028-02-12","2028-02-28"],["2028-04-15","2028-05-02"],["2028-05-26","2028-05-28"]
];
const parisDay=(t:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));
const validDate=(x:any)=>typeof x==="string"&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function vacationRanges(x:any){
  if(!Array.isArray(x)||x.length>40||x.some(r=>!Array.isArray(r)||r.length!==2||!validDate(r[0])||!validDate(r[1])||r[0]>=r[1]))return null;
  return x.map(r=>[r[0],r[1]]).sort((a,b)=>a[0].localeCompare(b[0]));
}
function localInstant(day:string,minute:number){
  const wanted=Date.parse(day+"T00:00:00Z")+minute*60000;
  let t=wanted;
  const fmt=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  for(let i=0;i<3;i++){const parts=Object.fromEntries(fmt.formatToParts(new Date(t)).map(p=>[p.type,p.value]));const local=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);t+=wanted-local;}
  return t;
}
export function datedStaffPlan(slots:any[],ranges:any[],now=Date.now(),coverage="2028-07-04"){
  const start=parisDay(now),base=Date.parse(start+"T00:00:00Z"),windows=[];
  // Wake periodically when dates are no longer covered, rather than silently sleeping forever.
  const limit=Math.min(base+120*86400000,Date.parse(coverage+"T00:00:00Z"));
  if(!slots.length||limit<=base)return {valid_until:localInstant(start,0),windows:[]};
  for(let cursor=base;cursor<limit;cursor+=86400000){
    const d=new Date(cursor),day=d.toISOString().slice(0,10);
    if(ranges.some(r=>r[0]<=day&&day<r[1]))continue;
    const slot=slots.find(s=>s.day===(d.getUTCDay()+6)%7);
    if(slot){const a=localInstant(day,slot.start),b=localInstant(day,slot.end);if(b>a)windows.push([a,b]);}
  }
  return {valid_until:localInstant(new Date(limit).toISOString().slice(0,10),0),windows};
}
const DEFAULT_SCHEDULE=[0,1,2,3,4].map(day=>({day,start:450,end:990}));
function powerSchedule(x:any){
  if(!Array.isArray(x)||x.length>7)return null;
  const days=new Set<number>(),slots=[];
  for(const s of x){
    if(!s||!integer(s.day,0,6)||!integer(s.start,0,1439)||!integer(s.end,1,1440)||s.start>=s.end||days.has(s.day))return null;
    days.add(s.day);slots.push({day:s.day,start:s.start,end:s.end});
  }
  return slots.sort((a,b)=>a.day-b.day);
}
export function staffPowerSchedule(rows:any[]){
  if(!Array.isArray(rows)||!rows.length)return [];
  const slots=new Map<number,{day:number,start:number,end:number}>();
  const minutes=(value:any)=>typeof value==="string"&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):null;
  for(const row of rows){
    if(!Array.isArray(row.weekly_work_slots)||!row.weekly_work_slots.length)return [];
    for(const s of row.weekly_work_slots){
      const start=minutes(s?.start),end=minutes(s?.end);
      if(!integer(s?.day,1,7)||start===null||end===null||start>=end)return [];
      const day=s.day-1,old=slots.get(day);
      slots.set(day,{day,start:Math.min(start,old?.start??start),end:Math.max(end,old?.end??end)});
    }
  }
  return [...slots.values()].sort((a,b)=>a.day-b.day);
}
async function staffSchedule(c:any){
  // Kitchen roster linkage is independent from whether the agent's PIN is enabled.
  // Read only linked, nonarchived employees' normal weekly slots, no identity in response.
  try{
    const roster=read(await c.from("kitchen_staff").select("personnel_id").not("personnel_id","is",null));
    const ids=[...new Set(roster.map((r:any)=>r.personnel_id))];
    if(!ids.length)return [];
    const rows=read(await c.from("college_personnel").select("weekly_work_slots").in("id",ids).eq("archived",false));
    return staffPowerSchedule(rows);
  }catch(e){console.warn("tablet staff schedule unavailable");return [];}
}
function telemetry(params: URLSearchParams, settings: any) {
  if (!params.has("v")) return null; // Legacy 1.4 or web app: heartbeat only.
  const v=params.get("v"), p=params.get("p"), k=params.get("k"), m=params.get("m"), g=params.get("g"),
    sr=params.get("sr"), rr=params.get("rr"), res=params.get("res");
  if (!allowed(v,["1.5","1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"])||!allowed(p,(v==="2.3"||v==="2.4"||v==="2.5")?SUITE_PAGES:v==="2.2"?SUITE_PAGES.filter(p=>p!=="Stocks"):["1.8","1.9","2.0","2.1"].includes(v)?["A","B","C","Govee","Tasks"]:["A","B","C","Govee"])||!allowed(k,["locked","maintenance","unmanaged","unknown"])||
    !allowed(m,["live","unavailable","waiting"])||!allowed(g,["live","unavailable","waiting"])||
    !/^(?:-1|0|[1-9][0-9]{0,9})$/.test(sr||"")||! /^(?:0|[1-9][0-9]{0,9})$/.test(rr||"")||
    Number(sr)>settings.settings_revision||Number(rr)>settings.refresh_revision||
    !allowed(res,["idle","ok","error"])||(Number(rr)===0&&res!=="idle")||(Number(rr)>0&&res==="idle")) return false;
  const report: any={version:v,page:p,kiosk:k,meater:m,govee:g,settings_revision:Number(sr),refresh_ack:Number(rr),refresh_result:res};
  if(v==="1.6"||v==="1.7"||["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(v)){
    const pr=params.get("pr"),ps=params.get("ps");
    if(!/^(?:-1|0|[1-9][0-9]{0,9})$/.test(pr||"")||Number(pr)>(settings.power_revision??0)||!allowed(ps,["on","off","blocked"]))return false;
    report.power_revision=Number(pr);report.power_state=ps;
    if(v==="1.7"||["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(v)){
      const ar=params.get("ar"),ats=params.get("ats");
      if(!/^(?:0|[1-9][0-9]{0,9})$/.test(ar||"")||Number(ar)>(settings.alarm_test_revision??0)||
         !allowed(ats,["idle","ok","error","expired","busy"])||(Number(ar)===0?ats!=="idle":ats==="idle"))return false;
      report.alarm_test_ack=Number(ar);report.alarm_test_result=ats;
    }
  }
  if(["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(v)){
    const cr=params.get("cr"),cs=params.get("cs");
    if(!/^(?:0|[1-9][0-9]{0,9})$/.test(cr||"")||Number(cr)>(settings.remote_revision??0)||!allowed(cs,["idle","ok","error","expired"]))return false;
    report.command_ack=Number(cr);report.command_result=cs;
  }
  if(v==="2.2"||v==="2.3"||v==="2.4"||v==="2.5"){
    const bat=params.get("bat"),plug=params.get("plug"),ca=params.get("ca"),pending=params.get("pending");
    if(!/^(?:-1|0|[1-9][0-9]?|100)$/.test(bat||"")||!allowed(plug,["yes","no","unknown"])||!/^([0-9]|[1-9][0-9])$/.test(ca||"")||!allowed(pending,["0","1"]))return false;
    report.battery=Number(bat);report.plugged=plug;report.cold_alerts=Number(ca);report.photo_pending=pending==="1";
  }
  return report;
}
const sameReport=(a:any,b:any)=>!!a&&!!b&&Object.keys(b).every(k=>a[k]===b[k]);


export async function handleTablet(c: any, req: Request, action: string, deps: {
  answer: (data: unknown, status?: number) => Response;
  user: (c: any, req: Request) => Promise<any>;
  goveeLive: (c: any) => Promise<any>;
  pmsSpecs?: Record<string,any>;
}) {
  const { answer, user, goveeLive } = deps;
  const bad = () => answer({ error: "Action tablette non autorisée" }, 403);
  const fields = "id,device_name,alarm_enabled,pair_expires_at,session_expires_at,display_settings,settings_revision,refresh_revision,last_seen_at,reported_status,power_mode,power_schedule,power_revision,power_until,alarm_test_revision,alarm_test_until,remote_revision,remote_command,vacation_overrides";
  const powerConfig=async(row:any,preview=false,modern=false)=>{
    const mode=allowed(row.power_mode,["on","schedule","staff","standby"])?row.power_mode:"on";
    const manual=powerSchedule(row.power_schedule)||DEFAULT_SCHEDULE;
    const staff=mode==="staff"||preview?await staffSchedule(c):[];
    const custom=vacationRanges(row.vacation_overrides),vacations=custom||ZONE_C_VACATIONS;
    const coverage=custom?custom.reduce((last,r)=>r[1]>last?r[1]:last,"2028-07-04"):"2028-07-04";
    let calendar=mode==="staff"&&(preview||modern)?datedStaffPlan(staff,vacations,Date.now(),coverage):null;
    if(calendar&&staff.length&&(row.display_settings?.suite?.staff_absences===true||row.display_settings?.suite?.pages?.includes("Planning"))){
      try{
        const day=parisDay(Date.now()),n=Math.min(7,Math.max(0,Math.round((Date.parse(coverage)-Date.parse(day))/86400000)));
        if(n){
          let effective=row.display_settings?.suite?.staff_absences===true?await readEffectiveDays(c,day,n,vacations):null;
          if(!effective)effective=Array.from({length:n},(_,i)=>{const d=dayAdd(day,i),holiday=vacations.some(r=>r[0]<=d&&d<r[1]),slot=holiday?null:staff.find(v=>v.day===(new Date(d+"T12:00:00Z").getUTCDay()+6)%7);return {day:d,holiday,start:slot?.start??null,end:slot?.end??null};});
          if(row.display_settings?.suite?.pages?.includes("Planning"))effective=overlayHolidayWork(effective,await activeHolidayRows(c,day,dayAdd(day,n)),vacations);
          calendar={valid_until:localInstant(dayAdd(day,n),0),windows:effective.filter(d=>d.start!==null&&d.end!==null).map(d=>[localInstant(d.day,d.start!),localInstant(d.day,d.end!)])};
        }
      }catch(e){console.warn("tablet adjusted power schedule unavailable");}
    }
    return {mode,revision:row.power_revision??0,until:mode==="standby"?Number(row.power_until):0,schedule:mode==="staff"?staff:manual,
      ...(calendar?{calendar}:{}), ...(preview?{manual_schedule:manual,staff_schedule:staff,vacations,vacation_custom:row.vacation_overrides!=null}: {})};
  };
  const publicSettings = async (row: any, admin=true) => ({
    id:row.id,device_name:row.device_name||"Tablette principale",alarm_enabled: row.alarm_enabled === true,
    paired: Date.parse(row.session_expires_at || "") > Date.now(),
    session_expires_at: row.session_expires_at,
    pair_expires_at: row.pair_expires_at,
    target_c: TARGET_C,
    display: displayConfig(row.display_settings)||DEFAULT_DISPLAY,
    settings_revision:row.settings_revision??0,refresh_revision:row.refresh_revision??0,
    last_seen_at:row.last_seen_at??null,diagnostic:row.reported_status??null,alarm_test_revision:row.alarm_test_revision??0,alarm_test_until:row.alarm_test_until??null,remote_revision:row.remote_revision??0,remote_command:row.remote_command??null,power:await powerConfig(row,admin),...(admin?{catalog:await probeCatalog(c).catch(()=>null)}:{})
  });

  if(action==="tablet-stock-admin"||action==="tablet-reports"||action==="tablet-report-pdf"||action==="tablet-pms-photos"){
    const admin=await user(c,req);if(admin?.scope!=="admin"||req.method!=="GET")return bad();
    const params=new URL(req.url).searchParams;
    if(action==="tablet-stock-admin"){
      const apps=await stockApps(c),id=params.get("app");
      if(!id)return answer({apps});
      const data=await stockCatalog(c,id);return data?answer({apps,...data}):answer({error:"Application de stock inactive"},404);
    }
    if(action==="tablet-reports")return answer({reports:read(await c.from("kitchen_tablet_reports").select("period,start_date,end_date,created_at").order("start_date",{ascending:false}).limit(150))});
    if(action==="tablet-pms-photos")return answer({photos:read(await c.from("kitchen_pms_records").select("id,code,observed_at,actor_name,result,photo_bytes").not("photo_path","is",null).order("observed_at",{ascending:false}).limit(100))});
    const period=params.get("period"),day=params.get("day");if(!periods.includes(period||"")||!validDate(day))return answer({error:"Rapport invalide"},400);
    const record=read(await c.from("kitchen_tablet_reports").select("pdf_base64").eq("period",period).eq("start_date",day).maybeSingle());if(!record?.pdf_base64)return answer({error:"Rapport indisponible"},404);
    return answer({pdf_base64:record.pdf_base64});
  }
  if(action==="tablet-holiday-admin"){
    const admin=await user(c,req);if(admin?.scope!=="admin")return bad();
    const id=Number(new URL(req.url).searchParams.get("device")||"1");
    if(!integer(id,1,99))return bad();
    const row=read(await c.from(TABLE).select("vacation_overrides").eq("id",id).maybeSingle());if(!row)return answer({error:"Tablette introuvable"},404);
    const ranges=vacationRanges(row.vacation_overrides)||ZONE_C_VACATIONS,day=parisDay(Date.now());
    if(req.method==="GET"){
      const roster=read(await c.from("kitchen_staff").select("id,name").eq("active",true).not("personnel_id","is",null));
      return answer({next:holidayPeriod(ranges,day),staff:roster,declarations:await activeHolidayRows(c,day,dayAdd(day,194),true)});
    }
    if(req.method!=="POST")return bad();
    const x=await req.json().catch(()=>null);
    if(!x||!["approved","rejected","approve-change","reject-change"].includes(x.status)||!integer(x.revision,1,2147483646)||!validDate(x.period_start)||!validDate(x.period_end)||x.period_end<=day||!ranges.some(r=>r[0]===x.period_start&&r[1]===x.period_end)||typeof x.staff_id!=="string"||!uuid(x.staff_id))return answer({error:"Déclaration ou période invalide"},400);
    const key=(q:any)=>q.eq("staff_id",x.staff_id).eq("period_start",x.period_start).eq("period_end",x.period_end).eq("revision",x.revision);
    const previous=read(await key(c.from("kitchen_holiday_work").select("status,change_days")).maybeSingle());
    if(!previous)return answer({error:"Déclaration modifiée ailleurs."},409);
    let patch:any={revision:x.revision+1,reviewed_at:iso(Date.now())};
    if(x.status==="approve-change"||x.status==="reject-change"){
      if(previous.status!=="approved"||!Array.isArray(previous.change_days))return answer({error:"Aucune demande en attente"},409);
      if(x.status==="approve-change")patch.work_days=previous.change_days;
      patch.change_days=null;patch.change_requested_at=null;
    }else{
      if(previous.status!=="pending")return answer({error:"Planning verrouillé"},409);
      patch.status=x.status;
    }
    const r=await key(c.from("kitchen_holiday_work").update(patch)).select("status,revision").maybeSingle();
    if(r.error)throw r.error;return r.data?answer({declaration:r.data}):answer({error:"Déclaration modifiée ailleurs."},409);
  }
  if (action === "tablet-admin") {
    const rawId=new URL(req.url).searchParams.get("device")||"1",deviceId=Number(rawId);
    if(!/^([1-9]|[1-9][0-9])$/.test(rawId))return answer({error:"Tablette invalide"},400);
    const u = await user(c, req);
    if (u?.scope !== "admin") return bad();
    if (req.method === "GET") {
      const row=read(await c.from(TABLE).select(fields).eq("id",deviceId).maybeSingle());
      if(!row)return answer({error:"Tablette introuvable"},404);
      const devices=read(await c.from(TABLE).select("id,device_name,last_seen_at,session_expires_at").order("id"));
      return answer({...await publicSettings(row),devices});
    }
    if (req.method !== "POST") return bad();
    const x = await req.json().catch(() => null);
    if(x?.operation==="create-device"||x?.operation==="rename-device"){
      if(typeof x.name!=="string"||!x.name.trim()||x.name.length>80)return answer({error:"Nom de tablette invalide"},400);
      const q=x.operation==="create-device"?c.from(TABLE).insert({device_name:x.name.trim()}):c.from(TABLE).update({device_name:x.name.trim()}).eq("id",deviceId);
      const row=read(await q.select(fields).single());return answer(await publicSettings(row));
    }
    if(x?.operation==="generate-report"){
      if(!periods.includes(x.period))return answer({error:"Période invalide"},400);
      return answer({report:await generateReport(c,x.period)});
    }
    if (x?.operation === "alarm" && typeof x.enabled === "boolean") {
      const row = read(await c.from(TABLE).update({ alarm_enabled: x.enabled }).eq("id",deviceId).select(fields).single());
      return answer(await publicSettings(row));
    }
    if (x?.operation === "display") {
      const display=displayConfig(x.display);
      if(!display||!integer(x.revision,0,2147483646))return answer({error:"Réglages d’affichage invalides"},400);
      // A stale pre-1.7 admin form must not silently erase the custom layout.
      if(x.display.layout===undefined||x.display.suite===undefined){
        const previous=read(await c.from(TABLE).select("display_settings").eq("id",deviceId).eq("settings_revision",x.revision).maybeSingle());
        const layout=tabletLayout(previous?.display_settings?.layout),suite=tabletSuite(previous?.display_settings?.suite);
        if(x.display.layout===undefined&&layout)(display as any).layout=layout;
        if(x.display.suite===undefined&&suite)(display as any).suite=suite;
      }
      const row=read(await c.from(TABLE).update({display_settings:display,settings_revision:x.revision+1}).eq("id",deviceId)
        .eq("settings_revision",x.revision).select(fields).maybeSingle());
      if(!row)return answer({error:"Réglages modifiés ailleurs. Actualisez le panneau."},409);
      return answer(await publicSettings(row));
    }
    if(x?.operation==="suite"){
      if(!x.suite||!integer(x.revision,0,2147483646))return answer({error:"Programmation avancée invalide"},400);
      const previous=read(await c.from(TABLE).select("display_settings").eq("id",deviceId).eq("settings_revision",x.revision).maybeSingle());
      if(!previous)return answer({error:"Réglages modifiés ailleurs. Actualisez le panneau."},409);
      const suite=tabletSuite({...previous.display_settings?.suite,...x.suite});
      if(!suite)return answer({error:"Programmation avancée invalide"},400);
      if(suite.stock_app&&(suite.pages.includes("Stocks")||suite.barcodes?.length)){const data=await stockCatalog(c,suite.stock_app);if(!data||suite.barcodes?.some((b:any)=>!data.products.some((p:any)=>p.id===b.product_id)))return answer({error:"Application ou correspondance de stock invalide"},400);}
      const display=displayConfig({...previous.display_settings,suite});
      if(!display)return answer({error:"Configuration existante invalide"},400);
      const row=read(await c.from(TABLE).update({display_settings:display,settings_revision:x.revision+1}).eq("id",deviceId).eq("settings_revision",x.revision).select(fields).maybeSingle());
      return row?answer(await publicSettings(row)):answer({error:"Réglages modifiés ailleurs."},409);
    }
    if(x?.operation==="vacations"){
      const ranges=x.ranges===null?null:vacationRanges(x.ranges);
      if(x.ranges!==null&&!ranges)return answer({error:"Dates de vacances invalides (début inclus, reprise exclue)."},400);
      if(!integer(x.revision,0,2147483646))return answer({error:"Révision invalide"},400);
      const row=read(await c.from(TABLE).update({vacation_overrides:ranges,power_revision:x.revision+1}).eq("id",deviceId).eq("power_revision",x.revision).select(fields).maybeSingle());
      return row?answer(await publicSettings(row)):answer({error:"Planning modifié ailleurs."},409);
    }
    if(x?.operation==="command"){
      if(!integer(x.revision,0,2147483646)||!allowed(x.command,["maintenance30","maintenance","lock","history"]))return answer({error:"Commande invalide"},400);
      const current=read(await c.from(TABLE).select(fields).eq("id",deviceId).single());
      if(!["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(current.reported_status?.version)||(!(Date.parse(current.last_seen_at||"")>Date.now()-25000)&&!(x.command==="lock"&&current.reported_status?.kiosk==="maintenance"))||!(Date.parse(current.session_expires_at||"")>Date.now()))return answer({error:"Tablette 1.8 en ligne requise"},409);
      if(x.command==="history"&&(!allowed(x.page,["A","B","C","Govee"])||!allowed(x.period,["day","week","month"])||current.display_settings?.history!==true))return answer({error:"Historique non autorisé ou période invalide"},400);
      if(x.command.startsWith("maintenance")&&current.reported_status?.kiosk!=="locked")return answer({error:"La tablette doit être verrouillée"},409);
      const command={kind:x.command,until:iso(Date.now()+(x.command==="lock"?5*60000:30000)),...(x.command==="history"?{page:x.page,period:x.period}:{})};
      const row=read(await c.from(TABLE).update({remote_revision:x.revision+1,remote_command:command}).eq("id",deviceId).eq("remote_revision",x.revision).select(fields).maybeSingle());
      return row?answer(await publicSettings(row)):answer({error:"Commande modifiée ailleurs."},409);
    }
    if(x?.operation==="test-alarm"){
      if(!integer(x.revision,0,2147483646))return answer({error:"Commande de test invalide"},400);
      const current=read(await c.from(TABLE).select(fields).eq("id",deviceId).single());
      if(!["1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(current.reported_status?.version)||!(Date.parse(current.last_seen_at||"")>Date.now()-25000)||
        !(Date.parse(current.session_expires_at||"")>Date.now())||current.reported_status?.settings_revision!==current.settings_revision)
        return answer({error:"Tablette 1.7 en ligne et réglages reçus requis pour le test sonore"},409);
      const row=read(await c.from(TABLE).update({alarm_test_revision:x.revision+1,alarm_test_until:iso(Date.now()+30000)}).eq("id",deviceId)
        .eq("alarm_test_revision",x.revision).gt("session_expires_at",iso()).select(fields).maybeSingle());
      if(!row)return answer({error:"Commande modifiée ailleurs. Actualisez."},409);
      return answer(await publicSettings(row));
    }
    if(x?.operation==="power"||x?.operation==="power-test"){
      const test=x.operation==="power-test";
      if(test){
        const current=read(await c.from(TABLE).select(fields).eq("id",deviceId).single());
        if(!["1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(current.reported_status?.version)||!(Date.parse(current.last_seen_at||"")>Date.now()-25000)||
          !(Date.parse(current.session_expires_at||"")>Date.now())||current.reported_status?.power_state!=="on"||current.reported_status?.kiosk!=="locked")
          return answer({error:"Tablette 1.7 allumée et en ligne requise pour le test"},409);
        if(x.mode!=="standby"||x.minutes!==2)return answer({error:"Test d’écran invalide"},400);
      }
      const schedule=powerSchedule(x.schedule);
      if(!schedule||!allowed(x.mode,["on","schedule","staff","standby"])||!integer(x.revision,0,2147483646)||
        (x.mode==="schedule"&&!schedule.length)||(x.mode==="standby"&&!test&&!integer(x.minutes,15,120)))return answer({error:"Programmation de l’écran invalide"},400);
      const until=x.mode==="standby"?Date.now()+x.minutes*60000:0;
      let q=c.from(TABLE).update({power_mode:x.mode,power_schedule:schedule,power_revision:x.revision+1,power_until:until}).eq("id",deviceId)
        .eq("power_revision",x.revision);
      if(test)q=q.gt("session_expires_at",iso());
      const row=read(await q.select(fields).maybeSingle());
      if(!row)return answer({error:"Programmation modifiée ailleurs. Actualisez le panneau."},409);
      return answer(await publicSettings(row));
    }
    if(x?.operation==="refresh"){
      if(!integer(x.revision,0,2147483646))return answer({error:"Commande invalide"},400);
      const row=read(await c.from(TABLE).update({refresh_revision:x.revision+1}).eq("id",deviceId)
        .eq("refresh_revision",x.revision).gt("session_expires_at",iso()).select(fields).maybeSingle());
      if(!row)return answer({error:"Tablette non associée ou commande modifiée. Actualisez."},409);
      return answer(await publicSettings(row));
    }
    if (x?.operation === "pair") {
      const code = randomHex(6).toUpperCase();
      const row = read(await c.from(TABLE).update({ pair_hash: await hash(code), pair_expires_at: iso(Date.now() + PAIR_MS) }).eq("id",deviceId).select(fields).single());
      return answer({ ...await publicSettings(row), code });
    }
    if (x?.operation === "revoke") {
      const row = read(await c.from(TABLE).update({ pair_hash: null, pair_expires_at: null, session_hash: null, session_expires_at: null, last_seen_at:null, reported_status:null, refresh_revision:0, alarm_test_until:null,remote_command:null }).eq("id",deviceId).select(fields).single());
      return answer(await publicSettings(row));
    }
    return answer({ error: "Paramètre tablette invalide" }, 400);
  }

  if (action === "tablet-pair" && req.method === "POST") {
    const x = await req.json().catch(() => null);
    const code = typeof x?.code === "string" ? x.code.trim().replace(/[-\s]/g, "").toUpperCase() : "";
    if (!/^[A-F0-9]{12}$/.test(code)) return answer({ error: "Code de jumelage invalide ou expiré" }, 401);
    const token = randomHex(32);
    // One-use code: the conditional update prevents replay and concurrent consumption.
    const row = read(await c.from(TABLE).update({
      pair_hash: null, pair_expires_at: null, session_hash: await hash(token),
      session_expires_at: iso(Date.now() + SESSION_MS),last_seen_at:null,reported_status:null,refresh_revision:0,alarm_test_until:null,remote_command:null
    }).eq("pair_hash", await hash(code)).gt("pair_expires_at", iso()).select(fields).maybeSingle());
    if (!row) return answer({ error: "Code de jumelage invalide ou expiré" }, 401);
    return answer({ token, ...await publicSettings(row,false) });
  }

  if (["tablet-reheat-start","tablet-holiday-declare"].includes(action) ? req.method!=="POST" : (!["tablet-state", "tablet-govee", "tablet-history", "tablet-tasks", "tablet-maintenance", "tablet-overview","tablet-stock"].includes(action) || req.method !== "GET")) return bad();
  const token = req.headers.get("x-admin-session") || "";
  if (!/^[a-f0-9]{64}$/.test(token)) return answer({ error: "Tablette non associée" }, 401);
  const sessionHash=await hash(token);
  const settings = read(await c.from(TABLE).select(fields).eq("session_hash", sessionHash).gt("session_expires_at", iso()).maybeSingle());
  if (!settings) return answer({ error: "Jumelage expiré ou révoqué" }, 401);

  if(action==="tablet-reheat-start"){
    const x=await req.json().catch(()=>null);
    if(!x||Object.keys(x).length!==1||!integer(x.slot,1,12))return answer({error:"Sonde invalide"},400);
    const result=read(await c.rpc("kitchen_meater_path_start_manual",{p_slot:x.slot,p_actor:"tablet-meater",p_session_hash:sessionHash}));
    return answer(result,result.error?result.code||409:200);
  }
  if(action==="tablet-maintenance"){
    // Only the paired device can poll a re-lock request. No staff data or other management commands.
    const cmd=settings.remote_command;
    return answer({now:iso(),command:cmd?.kind==="lock"&&Date.parse(cmd.until)>Date.now()?{kind:"lock",until:cmd.until,revision:settings.remote_revision}:null});
  }
  if(action==="tablet-holiday-declare"){
    const raw=await req.text();if(raw.length>16000)return answer({error:"Déclaration trop volumineuse"},413);
    let x:any;try{x=JSON.parse(raw);}catch(e){return answer({error:"Déclaration invalide"},400);}
    return await holidayDeclaration(c,x,settings,vacationRanges(settings.vacation_overrides)||ZONE_C_VACATIONS,answer);
  }
  if(action==="tablet-stock"){
    const suite=tabletSuite(settings.display_settings?.suite);
    if(!suite?.pages.includes("Stocks")||!suite.stock_app)return bad();
    const data=await stockCatalog(c,suite.stock_app);if(!data)return answer({error:"Stock non disponible"},409);
    const staff=read(await c.from("kitchen_staff").select("id,name").eq("active",true).order("name"));
    return answer({...data,barcodes:(suite.barcodes||[]).filter((b:any)=>data.products.some((p:any)=>p.id===b.product_id)),write:suite.stock_write===true,staff});
  }
  if(action==="tablet-overview"){
    const suite=tabletSuite(settings.display_settings?.suite)||DEFAULT_SUITE,day=parisDay(Date.now());
    if(!suite.pages.some(p=>["Menu","Planning","Reception","PMS"].includes(p)))return bad();
    const pms=suite.pages.includes("PMS")||suite.pages.includes("Reception");
    const [schedule,plan,agents]=await Promise.all([
      suite.pages.includes("Planning")?staffSchedule(c):[],
      pms?c.from("kitchen_pms_plan").select("code,title,category,applicable,frequency,next_review").order("category").order("title"):Promise.resolve({data:[]}),
      (pms||suite.pages.includes("Planning"))?c.from("kitchen_staff").select("id,name").eq("active",true).order("name"):Promise.resolve({data:[]})
    ]);
    const available=read(plan).filter((r:any)=>deps.pmsSpecs?.[r.code]&&(suite.pages.includes("PMS")||r.code==="delivery"));
    const specs=Object.fromEntries(available.map((r:any)=>[r.code,deps.pmsSpecs?.[r.code]]));
    const vacations=vacationRanges(settings.vacation_overrides)||ZONE_C_VACATIONS;
    let effective=null;
    if(suite.pages.includes("Planning"))try{
      effective=suite.staff_absences===true?await readEffectiveDays(c,day,14,vacations):null;
      if(!effective)effective=Array.from({length:14},(_,i)=>{const d=dayAdd(day,i),holiday=vacations.some(r=>r[0]<=d&&d<r[1]),slot=holiday?null:schedule.find(v=>v.day===(new Date(d+"T12:00:00Z").getUTCDay()+6)%7);return {day:d,holiday,start:slot?.start??null,end:slot?.end??null};});
      effective=overlayHolidayWork(effective,await activeHolidayRows(c,day,dayAdd(day,14)),vacations);
    }catch(e){console.warn("tablet adjusted planning unavailable");}
    return answer({day,effective,holiday_next:suite.pages.includes("Planning")?holidayPeriod(vacations,day):null,receipt_photo:suite.receipt_photo===true,menus:suite.pages.includes("Menu")?suite.menus.filter(m=>m.day>=day):[],schedule,holiday:vacations.some(r=>r[0]<=day&&day<r[1]),plan:available,specs,staff:read(agents)});
  }
  if(action==="tablet-tasks"){
    if(settings.display_settings?.tasks_enabled===false)return bad();
    const day=parisDay(Date.now());
    const [cal,checks,staff]=await Promise.all([
      c.rpc("kitchen_task_calendar",{p_day:day}),
      c.from("kitchen_task_checks").select("task_id,performed_at,performed_by,photo_bytes").eq("performed_on",day),
      c.from("kitchen_staff").select("id,name").eq("active",true).order("name")
    ]);
    const tasks=read(cal).filter((t:any)=>t.scheduled||(t.active&&t.recurrence==="on_demand"&&t.starts_on<=day&&(!t.ends_on||t.ends_on>=day))).map((t:any)=>({id:t.id,label:t.label,title:t.title,category:t.category,assigned_to:t.assigned_to,description:t.description,instructions:t.instructions,scheduled_time:t.scheduled_time,priority:t.priority}));
    return answer({day,tasks,checks:read(checks),staff:read(staff)});
  }
  if (action === "tablet-history") {
    const params = new URL(req.url).searchParams;
    const period = params.get("period") || "";
    const offsetText = params.get("offset") || "0";
    const limits: Record<string, number> = { day: 365, week: 52, month: 12 };
    if (!["day", "week", "month"].includes(period) ||
        !/^(0|[1-9][0-9]{0,2})$/.test(offsetText) ||
        Number(offsetText) > limits[period]) {
      return answer({ error: "Période historique invalide" }, 400);
    }
    const result = await c.rpc("kitchen_tablet_history", { p_period: period, p_offset: Number(offsetText) });
    return answer(read(result));
  }

  if (action === "tablet-govee") {
    const result = await goveeLive(c);
    // Never return the Govee key or historical/manual values to the tablet.
    return answer({ now: result.now, rooms: result.rooms.map((r: any) => ({
      id: r.id, label: r.label, min_c: r.min_c, max_c: r.max_c,
      sensor: r.sensor ? {
        status: r.sensor.status, temperature_c: r.sensor.temperature_c,
        checked_at: r.sensor.checked_at, fresh: r.sensor.fresh
      } : null
    })) });
  }

  // Only operational telemetry may be written by a paired tablet, never preferences or alarm.
  const report=telemetry(new URL(req.url).searchParams,settings);
  if(report===false)return answer({error:"Diagnostic tablette invalide"},400);
  if(report&&Number(settings.reported_status?.refresh_ack)>report.refresh_ack){
    report.refresh_ack=settings.reported_status.refresh_ack;report.refresh_result=settings.reported_status.refresh_result;
  }
  if(["1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version)&&Number(settings.reported_status?.alarm_test_ack)>report.alarm_test_ack){
    report.alarm_test_ack=settings.reported_status.alarm_test_ack;report.alarm_test_result=settings.reported_status.alarm_test_result;
  }
  const stale=!settings.last_seen_at||Date.parse(settings.last_seen_at)<Date.now()-20000;
  if(stale||(report&&!sameReport(settings.reported_status,report))){
    const changes: any={last_seen_at:iso()};
    if(report)changes.reported_status=report;
    let q=c.from(TABLE).update(changes).eq("id",settings.id).eq("session_hash",sessionHash).gt("session_expires_at",iso());
    // Only the still-current session can acknowledge settings/commands.
    if(report)q=q.eq("settings_revision",settings.settings_revision).eq("refresh_revision",settings.refresh_revision);
    if(["1.6","1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version))q=q.eq("power_revision",settings.power_revision);
    if(["1.7","1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version))q=q.eq("alarm_test_revision",settings.alarm_test_revision);
    if(["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version))q=q.eq("remote_revision",settings.remote_revision);
    const saved=await q.select("id").maybeSingle();
    if(saved.error)console.warn("tablet heartbeat unavailable",saved.error.code);
  }

  // Read the one existing MEATER server collector; do not make a second Cloud call.
  const [config, probes, events, activePaths, recentPaths] = await Promise.all([
    c.from("kitchen_meater_settings").select("enabled,vault_secret_id,last_ok_at,last_error").eq("id", 1).single(),
    c.from("kitchen_meater_probes").select("slot,label,present,internal_c,ambient_c,measured_at").not("slot", "is", null).order("slot"),
    c.from("kitchen_meater_paths").select("id,slot,finished_at,reached_c").eq("status", "target").gte("reached_c", TARGET_C).gte("finished_at", iso(Date.now() - 120_000)).order("finished_at", { ascending: true }).limit(50),
    c.from("kitchen_meater_paths").select("id,slot,status,started_at,deadline_at,last_measure_at,finished_at,reached_c,reason").in("status",["armed","running"]).order("slot"),
    c.from("kitchen_meater_paths").select("id,slot,status,started_at,deadline_at,last_measure_at,finished_at,reached_c,reason").in("status",["target","expired"]).gte("finished_at",iso(Date.now()-3600000)).order("finished_at",{ascending:false}).limit(48)
  ]);
  const cfg = read(config);
  const list = read(probes);
  const reached = read(events);
  return answer({
    ...(["2.4","2.5"].includes(report?.version)?{rfid_profile:await rfidProfile(c,settings.id)}:{}),
    ...(report?.version==="2.5"?{rfid_product:await rfidStock(c,settings.id)}:{}),
    now: iso(), alarm_enabled: settings.alarm_enabled === true, target_c: TARGET_C,
    configured: !!cfg.vault_secret_id, last_ok_at: cfg.last_ok_at, cloud_error: !!cfg.last_error,
    probes: list, events: reached, paths:[...read(activePaths),...read(recentPaths)], manual_reheat_available:!!cfg.vault_secret_id&&cfg.enabled!==true,
    display:displayConfig(settings.display_settings)||DEFAULT_DISPLAY,
    power:await powerConfig(settings,false,["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version)),
    command:["1.8","1.9","2.0","2.1","2.2","2.3","2.4","2.5"].includes(report?.version)&&settings.remote_command?{...settings.remote_command,revision:settings.remote_revision}:null,
    settings_revision:settings.settings_revision??0,
    refresh_revision:settings.refresh_revision??0,
    refresh_ack:settings.reported_status?.refresh_ack??0,
    refresh_result:settings.reported_status?.refresh_result??"idle",
    alarm_test:{revision:settings.alarm_test_revision??0,until:settings.alarm_test_until??null,ack:settings.reported_status?.alarm_test_ack??0,result:settings.reported_status?.alarm_test_result??"idle"}
  });
}
