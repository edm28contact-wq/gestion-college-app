import {resolveStockLabel} from "./rfid-stock.ts";
const enc=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));
const result=(q:any)=>{if(q.error)throw q.error;return q.data;};
const eventOK=(s:any)=>typeof s==="string"&&/^[0-9a-f]{32}$/.test(s);
const uidOK=(s:any)=>typeof s==="string"&&/^(?:[0-9a-f]{8}|[0-9a-f]{14}|[0-9a-f]{20})$/i.test(s);
const staffOK=(s:any)=>typeof s==="string"&&/^[0-9a-f-]{36}$/i.test(s);
async function badgeHash(c:any,uid:string){
 const key=result(await c.from("kitchen_rfid_secret").select("secret").eq("id",1).single()).secret;
 const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return hex(new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(uid.toLowerCase()))));
}
async function roster(c:any){
 const rows=result(await c.from("kitchen_staff").select("id,personnel_id,active").eq("active",true))||[];
 const ids=rows.map((r:any)=>r.personnel_id).filter(Boolean);
 if(!ids.length)return [];
 const people=result(await c.from("college_personnel").select("id,name").in("id",ids).eq("archived",false))||[];
 return rows.flatMap((r:any)=>{const p=people.find((p:any)=>p.id===r.personnel_id);return p?[{id:r.id,name:p.name}]:[];});
}
export async function rfidProfile(c:any,device:number){
 try{
 const r=result(await c.from("kitchen_rfid_readers").select("active").eq("tablet_id",device).maybeSingle());
 if(!r?.active)return null;
 const ev=result(await c.from("kitchen_rfid_events").select("event_id,staff_id,badge_hash,observed_at").eq("tablet_id",device).not("staff_id","is",null).gte("observed_at",new Date(Date.now()-120000).toISOString()).order("observed_at",{ascending:false}).limit(1).maybeSingle());
 if(!ev)return null;
 const b=result(await c.from("kitchen_rfid_badges").select("staff_id").eq("badge_hash",ev.badge_hash).maybeSingle());
 if(b?.staff_id!==ev.staff_id)return null;
 const s=(await roster(c)).find((p:any)=>p.id===ev.staff_id);
 return s?{...s,event_id:ev.event_id,expires_at:new Date(Date.parse(ev.observed_at)+120000).toISOString()}:null;
 }catch{return null;}
}
export async function handleRFID(c:any,req:Request,action:string,helpers:any){
 const {answer,user}=helpers;
 const deny=()=>answer({error:"Accès non autorisé"},403);
 let x:any={};
 if(action==="rfid-reader"){
  if(req.method!=="POST")return answer({error:"Méthode invalide"},405);
  const key=req.headers.get("x-admin-session")||"";
  if(!/^[a-f0-9]{64}$/.test(key))return deny();
  const token=await digest(key);
  const r=result(await c.from("kitchen_rfid_readers").select("tablet_id,active").eq("token_hash",token).maybeSingle());
  if(!r?.active)return deny();
  try{const raw=await req.text();if(raw.length>1024)throw Error();x=JSON.parse(raw);}catch{return answer({error:"Requête invalide"},400);}
  if(x?.operation!=="heartbeat"&&!(x?.operation==="scan"&&uidOK(x.uid)&&eventOK(x.event_id)))return answer({error:"Badge invalide"},400);
  // A product label is never treated as an employee badge, even when invalid.
  if(x.operation==="scan"&&x.ndef_kind!==undefined&&x.ndef_kind!=="empty"){
    if(x.ndef_kind==="uri"&&typeof x.ndef_url==="string"){
      const product=await resolveStockLabel(c,x.ndef_url);
      if(!product)return answer({status:"invalid_label"});
      const status=result(await c.rpc("kitchen_rfid_product_scan",{p_token:token,p_event:x.event_id,p_product:product.product_id,p_version:product.version,p_legacy:product.legacy}));
      return status==="denied"?deny():answer({status});
    }
    if(x.ndef_kind!=="other"&&x.ndef_kind!=="unreadable")return answer({error:"Lecture NFC invalide"},400);
    // Existing badges may contain unrelated data; never enroll an unreadable or foreign tag.
    const known=result(await c.from("kitchen_rfid_badges").select("staff_id").eq("badge_hash",await badgeHash(c,x.uid)).maybeSingle());
    if(!known)return answer({status:"invalid_label"});
  }
  const status=result(await c.rpc("kitchen_rfid_scan",{p_token:token,p_badge:x.operation==="scan"?await badgeHash(c,x.uid):null,p_event:x.operation==="scan"?x.event_id:null}));
  return status==="denied"?deny():answer({status});
 }
 if((await user(c,req))?.scope!=="admin")return deny();
 const device=Number(new URL(req.url).searchParams.get("device")||1);
 if(!Number.isInteger(device)||device<1||device>999)return answer({error:"Tablette invalide"},400);
 const tablet=result(await c.from("kitchen_tablet_settings").select("id").eq("id",device).maybeSingle());
 if(!tablet)return answer({error:"Tablette inconnue"},404);
 if(req.method==="POST"){
  try{const raw=await req.text();if(raw.length>1024)throw Error();x=JSON.parse(raw);}catch{return answer({error:"Requête invalide"},400);}
  if(x?.operation==="pair"){
    const key=hex(crypto.getRandomValues(new Uint8Array(32)));
    result(await c.from("kitchen_rfid_readers").upsert({tablet_id:device,token_hash:await digest(key),active:true,last_seen_at:null,candidate_hash:null,candidate_event:null,candidate_at:null},{onConflict:"tablet_id"}));
    return answer({key});
  }
  if(x?.operation==="revoke"){
    result(await c.from("kitchen_rfid_readers").update({active:false,candidate_hash:null,candidate_event:null,candidate_at:null}).eq("tablet_id",device)); return answer({ok:true});
  }
  if(x?.operation==="assign"&&eventOK(x.event_id)&&staffOK(x.staff_id)){
    const ok=result(await c.rpc("kitchen_rfid_assign",{p_tablet:device,p_event:x.event_id,p_staff:x.staff_id}));
    return ok?answer({ok:true}):answer({error:"Badge expiré, déjà associé ou salarié inactif. Scannez de nouveau."},409);
  }
  if(x?.operation==="remove"&&staffOK(x.staff_id)){
    result(await c.from("kitchen_rfid_badges").delete().eq("staff_id",x.staff_id));return answer({ok:true});
  }
  return answer({error:"Opération invalide"},400);
 }
 if(req.method!=="GET")return answer({error:"Méthode invalide"},405);
 const [reader,staff,badges,events]=await Promise.all([
 c.from("kitchen_rfid_readers").select("active,last_seen_at,candidate_event,candidate_at").eq("tablet_id",device).maybeSingle(),
 roster(c),c.from("kitchen_rfid_badges").select("staff_id"),c.from("kitchen_rfid_events").select("staff_id,observed_at").eq("tablet_id",device).not("staff_id","is",null).gte("observed_at",new Date(Date.now()-30*86400000).toISOString()).order("observed_at",{ascending:false}).limit(100)]);
 const r=result(reader),bs=result(badges)||[],es=result(events)||[];
 // Dedicated latest-per-employee query, so a busy reader cannot hide today's observations.
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"});
 const day=today.format(new Date());
 const people=await Promise.all(staff.map(async(s:any)=>{
  const last=result(await c.from("kitchen_rfid_events").select("observed_at").eq("tablet_id",device).eq("staff_id",s.id).gte("observed_at",new Date(Date.now()-30*86400000).toISOString()).order("observed_at",{ascending:false}).limit(1).maybeSingle());
  return {...s,badges:bs.filter((b:any)=>b.staff_id===s.id).length,last_seen:last?.observed_at||null,seen_today:!!last&&today.format(new Date(last.observed_at))===day};
 }));
 return answer({reader:r?{active:r.active,last_seen_at:r.last_seen_at,candidate_event:r.active&&Date.parse(r.candidate_at)>Date.now()-120000?r.candidate_event:null}:null,staff:people,events:es.flatMap((v:any)=>{const s=staff.find((s:any)=>s.id===v.staff_id);return s?[{name:s.name,observed_at:v.observed_at}]:[];})});
}
