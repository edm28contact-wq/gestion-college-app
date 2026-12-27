import {uuid} from "./tablet-suite.ts";
const enc=new TextEncoder();
const read=(q:any)=>{if(q.error)throw q.error;return q.data;};
const b64u=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const from64=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export async function resolveStockLabel(c:any,value:unknown){
 if(typeof value!=="string"||value.length>400||!/^https:\/\//.test(value))return null;
 let u:URL;try{u=new URL(value);}catch{return null;}
 if(u.origin!=="https://edm28contact-wq.github.io"||u.username||u.password||u.hash)return null;
 const token=u.searchParams.get("t")||"";
 if(u.searchParams.getAll("t").length!==1)return null;
 if(u.pathname==="/gestion-college-app/garage/sortie/"&&u.searchParams.get("c")==="nfc"&&u.searchParams.getAll("c").length===1){
  if(!/^[A-Za-z0-9_-]{20,180}\.[A-Za-z0-9_-]{43}$/.test(token))return null;
  const [body,sig]=token.split(".");
  let p:any;try{p=JSON.parse(new TextDecoder().decode(from64(body)));}catch{return null;}
  if(!uuid(p?.p)||!Number.isInteger(p?.v)||p.v<1||p.v>1000000000)return null;
  const secret=read(await c.from("system_settings").select("admin_token").eq("id",1).single())?.admin_token;
  if(!secret)return null;
  const k=await crypto.subtle.importKey("raw",enc.encode(String(secret)+":product-exit"),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  let ok=false;try{ok=b64u(from64(sig))===sig&&await crypto.subtle.verify("HMAC",k,from64(sig),enc.encode(body));}catch{}
  return ok?{product_id:p.p,version:p.v,legacy:null}:null;
 }
 if(u.pathname==="/gestion-college-app/garage/nfc/"&&/^[A-Za-z0-9_-]{40,80}$/.test(token)){
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(token)));
  const hash=Array.from(digest,v=>v.toString(16).padStart(2,"0")).join("");
  const tag=read(await c.from("product_nfc_tags").select("id,product_id").eq("token_hash",hash).eq("active",true).maybeSingle());
  return tag&&uuid(tag.product_id)&&uuid(tag.id)?{product_id:tag.product_id,version:null,legacy:tag.id}:null;
 }
 return null;
}
export async function rfidStock(c:any,device:number){
 try{const rows=read(await c.rpc("kitchen_rfid_latest_stock",{p_device:device}));return Array.isArray(rows)?rows[0]??null:null;}catch{return null;}
}
