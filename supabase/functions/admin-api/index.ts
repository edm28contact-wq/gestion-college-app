import { createClient } from "npm:@supabase/supabase-js@2.112.4";
const cors={"Access-Control-Allow-Origin":"https://edm28contact-wq.github.io","Access-Control-Allow-Headers":"content-type, authorization, x-admin-session, x-sensitive-session, apikey","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});const enc=new TextEncoder();
function db(){const keys=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}") as Record<string,string>;const key=keys.default??Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),url=Deno.env.get("SUPABASE_URL");if(!url||!key)throw new Error("Configuration serveur indisponible");return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})}
function b64u(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}function fromB64(s:string){const raw=atob(s);return Uint8Array.from(raw,c=>c.charCodeAt(0))}function fromB64u(s:string){const p=s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4);return fromB64(p)}
async function hmac(key:string,data:string){const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode(data)))}async function serverSecret(c:any){const q=await c.from("system_settings").select("admin_token").eq("id",1).single();if(q.error||!q.data?.admin_token)throw new Error("Secret admin indisponible");return String(q.data.admin_token)}
async function issueToken(c:any,u:string,v:number){const payload={u,v,exp:Date.now()+4*60*60*1000,n:crypto.randomUUID()},body=b64u(enc.encode(JSON.stringify(payload))),sig=b64u(await hmac(await serverSecret(c),body));return `${body}.${sig}`}async function issueSensitiveToken(c:any,u:string,v:number){const payload={u,v,scope:"accounting-reader-settings",exp:Date.now()+10*60*1000,n:crypto.randomUUID()},body=b64u(enc.encode(JSON.stringify(payload))),sig=b64u(await hmac((await serverSecret(c))+":sensitive",body));return `${body}.${sig}`}
async function verifySensitiveToken(c:any,req:Request,a:any){const t=req.headers.get("x-sensitive-session")||"",parts=t.split(".");if(parts.length!==2)return false;const [body,sig]=parts;if(b64u(await hmac((await serverSecret(c))+":sensitive",body))!==sig)return false;let p:any;try{p=JSON.parse(new TextDecoder().decode(fromB64u(body)))}catch{return false}return p?.scope==="accounting-reader-settings"&&p?.u===a.username&&Number(p?.v)===Number(a.session_version)&&Date.now()<=Number(p?.exp||0)&&a.role==="admin"}
async function verifyToken(c:any,req:Request){const a=req.headers.get("authorization")||"",t=a.startsWith("Bearer ")?a.slice(7):req.headers.get("x-admin-session")||"",parts=t.split(".");if(t.length>4096||parts.length!==2)return null;const [body,sig]=parts;if(!body||!sig)return null;if(b64u(await hmac(await serverSecret(c),body))!==sig)return null;let p:any;try{p=JSON.parse(new TextDecoder().decode(fromB64u(body)))}catch{return null}if(typeof p?.u!=="string"||!p.u||p.u.length>80||(p.scope!==undefined&&p.scope!=="central-admin")||p.r!==undefined||!Number.isFinite(Number(p.exp))||Number(p.exp)<=Date.now()||!Number.isFinite(Number(p.v)))return null;const q=await c.from("admin_accounts").select("username,active,central_active,must_change_password,session_version,role,display_name,permissions").eq("username",p.u).maybeSingle(),d=q.data;if(q.error||!d?.active||d.central_active===false||Number(d.session_version)!==Number(p.v))return null;return {...d,permissions:d.permissions||{}}}
async function verifyPassword(password:string,saltB64:string,hashB64:string,iters:number){const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]),bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:fromB64(saltB64),iterations:iters},key,256)),expected=fromB64(hashB64);if(bits.length!==expected.length)return false;let diff=0;for(let i=0;i<bits.length;i++)diff|=bits[i]^expected[i];return diff===0}
async function audit(c:any,u:string,a:string,et?:string,eid?:string,d:any={}){await c.from("admin_audit_log").insert({username:u,action:a,entity_type:et||null,entity_id:eid||null,details:d})}function ip(req:Request){return (req.headers.get("x-forwarded-for")||"").split(",")[0].trim()||"unknown"}function ro(a:any){return a.role!=="admin"&&a.permissions?.readonly===true}function collegeEditor(a:any){return a.role==="admin"||(a.role==="admin_limited"&&a.permissions?.college_admin===true&&!ro(a))}function forbidden(msg="Accès non autorisé pour ce compte"){return json({error:msg},403)}
async function loadOrders(c:any){const [o,i]=await Promise.all([c.from("stock_orders").select("id,order_no,source_invoice_id,supplier,order_date,expected_date,status,note,created_by,updated_by,received_by,received_at,created_at,updated_at").order("created_at",{ascending:false}).limit(500),c.from("stock_order_items").select("id,order_id,product_id,quantity,created_at")]);if(o.error)throw o.error;if(i.error)throw i.error;return {orders:o.data??[],order_items:i.data??[]}}
async function loadAll(c:any,a:any){const [cats,p,b,ord]=await Promise.all([c.from("categories").select("id,code,name,app_mode,color,active,updated_at").order("name"),c.from("products").select("id,code,category_id,subcategory_id,name,unit,unit_price,initial_stock,min_stock,target_stock,conditionnement,colisage,purchase_to_stock_factor,inventory_unit_label,inventory_to_stock_factor,stock_count_mode,image_path,garage_location,nfc_exit_quantity,exit_link_version,qr_label_generated_at,nfc_label_generated_at,nfc_programmed_at,active,updated_at").order("name"),c.from("stock_balances").select("product_id,quantity,updated_at"),loadOrders(c)]);for(const q of [cats,p,b])if(q.error)throw q.error;const tags=await c.from("product_nfc_tags").select("id,product_id,label,active,created_at,last_used_at").eq("active",true);if(tags.error)throw tags.error;
const base={current_user:{username:a.username,role:a.role,display_name:a.display_name,permissions:a.permissions||{},read_only:ro(a)},categories:cats.data??[],products:p.data??[],balances:b.data??[],nfc_tags:tags.data??[],...ord,server_time:new Date().toISOString()};if(a.role==="secretariat")return base;const [apps,ap,pu,e]=await Promise.all([c.from("applications").select("id,public_id,code,name,active,color,services,description,category_id,updated_at").order("code"),c.from("application_products").select("application_id,product_id,active,sort_order,updated_at").order("sort_order"),c.from("purchases").select("id,product_id,purchase_date,quantity,unit_price,supplier,note,cancelled,created_at,updated_at,order_id").order("purchase_date",{ascending:false}).limit(500),c.from("stock_events").select("id,application_id,event_type,event_date,service,note,source,created_at").order("created_at",{ascending:false}).limit(300)]);for(const q of [apps,ap,pu,e])if(q.error)throw q.error;const ids=(e.data??[]).map((x:any)=>x.id);let items:any[]=[];if(ids.length){const q=await c.from("stock_event_items").select("id,event_id,product_id,product_name_snapshot,quantity,unit_price_snapshot,created_at").in("event_id",ids).order("created_at",{ascending:false});if(q.error)throw q.error;items=q.data??[]}const valuation=await c.rpc("college_stock_valuation_snapshot");if(valuation.error)throw valuation.error;return {...base,applications:apps.data??[],application_products:ap.data??[],purchases:pu.data??[],events:e.data??[],event_items:items,stock_valuation:valuation.data}}
async function passwordPayload(password:string){if(password.length<10||password.length>128)throw new Error("Le mot de passe doit contenir entre 10 et 128 caractères");const salt=crypto.getRandomValues(new Uint8Array(16)),iterations=310000,key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]),bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations},key,256));return {password_salt:btoa(String.fromCharCode(...salt)),password_hash:btoa(String.fromCharCode(...bits)),password_iterations:iterations}}
Deno.serve(async req=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});try{const c=db(),url=new URL(req.url),action=url.searchParams.get("action")||"data";
if(action==="login"&&req.method==="POST"){const addr=ip(req),since=new Date(Date.now()-15*60*1000).toISOString(),countQ=await c.from("admin_login_attempts").select("id",{count:"exact",head:true}).eq("ip",addr).eq("success",false).gte("attempted_at",since);if((countQ.count??0)>=10)return json({error:"Trop de tentatives. Réessayez plus tard."},429);const x=await req.json(),requested=String(x.username??"").trim().toLowerCase(),username=requested==="holding-admin"?"admin":requested,password=String(x.password??"");const q=await c.from("admin_accounts").select("username,password_salt,password_hash,password_iterations,active,central_active,session_version,role,display_name,permissions,must_change_password,failed_login_count,locked_until").eq("login_identifier",username).maybeSingle(),a=q.data,locked=!!a?.locked_until&&new Date(a.locked_until).getTime()>Date.now(),ok=!!a?.active&&a.central_active!==false&&!locked&&await verifyPassword(password,String(a.password_salt),String(a.password_hash),Number(a.password_iterations));await c.from("admin_login_attempts").insert({ip:addr,success:ok});if(!ok){if(a){const fails=Number(a.failed_login_count||0)+1;await c.from("admin_accounts").update({failed_login_count:fails>=5?0:fails,locked_until:fails>=5?new Date(Date.now()+15*60*1000).toISOString():a.locked_until,updated_at:new Date().toISOString()}).eq("username",a.username)}return json({error:"Identifiants incorrects ou compte temporairement verrouillé"},401)}await c.from("admin_accounts").update({last_login_at:new Date().toISOString(),failed_login_count:0,locked_until:null}).eq("username",a.username);await audit(c,a.username,"login",undefined,undefined,{role:a.role,requested_username:requested});return json({ok:true,token:await issueToken(c,a.username,Number(a.session_version)),expires_in:14400,role:a.role,display_name:a.display_name||a.username,username:requested==="holding-admin"?"holding-admin":a.username,permissions:a.permissions||{},must_change_password:a.must_change_password===true,read_only:a.role!=="admin"&&a.permissions?.readonly===true})}
const a=await verifyToken(c,req);if(!a)return json({error:"Session expirée ou invalide"},401);
if(a.must_change_password===true&&!(action==="change-password"&&req.method==="POST"))return json({error:"Vous devez changer votre mot de passe avant d’accéder à l’application.",code:"PASSWORD_CHANGE_REQUIRED"},403);

if(action==="students-list"&&req.method==="GET"){
  if(!(a.role==="admin"||a.permissions?.college_admin===true||a.permissions?.["college.students.read"]===true||a.permissions?.["college.students.write"]===true))return forbidden();
  const q=await c.from("college_students").select("id,last_name,first_name,class_name,active,created_at,updated_at").order("last_name").order("first_name").limit(1000);
  if(q.error)throw q.error;
  return json({ok:true,students:q.data??[]});
}
if(action==="student-badges-status"&&req.method==="GET"){
  if(!(a.role==="admin"||a.permissions?.college_admin===true||a.permissions?.["college.students.read"]===true||a.permissions?.["college.students.write"]===true))return forbidden();
  const q=await c.from("college_student_badges").select("student_id,badge_number,status,verified_at,uhf_epc").eq("status","active").limit(1000);
  if(q.error)throw q.error;
  return json({ok:true,badges:(q.data??[]).map((b:any)=>({student_id:b.student_id,badge_number:b.badge_number,status:b.status,verified_at:b.verified_at,uhf_ready:!!b.uhf_epc}))});
}
if(action==="save-student"&&req.method==="POST"){
  if(ro(a)||!(a.role==="admin"||a.permissions?.college_admin===true||a.permissions?.["college.students.write"]===true))return forbidden();
  const x=await req.json();
  const last_name=String(x.last_name??"").trim(),first_name=String(x.first_name??"").trim(),class_name=String(x.class_name??"").trim();
  if(!last_name||last_name.length>120||!first_name||first_name.length>120||class_name.length>80)return json({error:"Nom, prénom ou classe invalide."},400);
  const input={last_name,first_name,class_name,updated_at:new Date().toISOString()};
  const existingId=typeof x.id==="string"&&/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(x.id)?x.id:null;
  if(x.id&&!existingId)return json({error:"Identifiant élève invalide."},400);
  const q=existingId
    ?await c.from("college_students").update(input).eq("id",existingId).select("id").maybeSingle()
    :await c.from("college_students").insert(input).select("id").single();
  if(q.error)throw q.error;
  if(!q.data)return json({error:"Élève introuvable."},404);
  await audit(c,a.username,existingId?"student-updated":"student-created","college_student",q.data.id);
  return json({ok:true,id:q.data.id});
}
if(action==="set-student-active"&&req.method==="POST"){
  if(ro(a)||!(a.role==="admin"||a.permissions?.college_admin===true||a.permissions?.["college.students.write"]===true))return forbidden();
  const x=await req.json();
  if(typeof x.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(x.id)||typeof x.active!=="boolean")return json({error:"Paramètres invalides."},400);
  const q=await c.from("college_students").update({active:x.active,updated_at:new Date().toISOString()}).eq("id",x.id).select("id").maybeSingle();
  if(q.error)throw q.error;
  if(!q.data)return json({error:"Élève introuvable."},404);
  await audit(c,a.username,x.active?"student-activated":"student-archived","college_student",x.id);
  return json({ok:true});
}
if(action==="reauth-reader-settings"&&req.method==="POST"){
  if(a.role!=="admin")return forbidden("Accès réservé à l’administrateur global.");
  const x=await req.json(),password=String(x.password??"");
  const q=await c.from("admin_accounts").select("username,password_salt,password_hash,password_iterations,session_version,active").eq("username",a.username).maybeSingle(),d=q.data;
  const ok=!!d?.active&&await verifyPassword(password,String(d.password_salt||""),String(d.password_hash||""),Number(d.password_iterations||0));
  await audit(c,a.username,ok?"reader-settings-reauth-ok":"reader-settings-reauth-failed","accounting_reader_settings","1",{ip:ip(req)});
  if(!ok)return json({error:"Mot de passe incorrect"},401);
  return json({ok:true,sensitive_token:await issueSensitiveToken(c,a.username,Number(d.session_version)),expires_in:600});
}
if(action==="get-reader-settings"&&req.method==="GET"){
  if(!await verifySensitiveToken(c,req,a))return json({error:"Reconnexion requise pour accéder aux réglages sensibles."},401);
  const q=await c.from("accounting_reader_settings").select("*").eq("id",1).single();if(q.error)throw q.error;
  return json({ok:true,settings:q.data});
}
if(action==="save-reader-settings"&&req.method==="POST"){
  if(!await verifySensitiveToken(c,req,a))return json({error:"Reconnexion requise pour modifier les réglages sensibles."},401);
  const x=await req.json(),models=new Set(["gemini-3.5-flash-lite","gemini-3.1-flash-lite","gemini-3.7-flash"]);
  const lineGreen=Math.round(Number(x.line_agreement_green)),lineOrange=Math.round(Number(x.line_agreement_orange)),confGreen=Number(x.confidence_green),confOrange=Number(x.confidence_orange),productMin=Number(x.product_confidence_min),tol=Number(x.arithmetic_tolerance),fullScale=Number(x.ocr_full_scale),zoneScale=Number(x.ocr_zone_scale),minReads=Math.round(Number(x.gemini_min_reads));
  if(!Number.isFinite(lineGreen)||!Number.isFinite(lineOrange)||lineGreen<80||lineGreen>100||lineOrange<50||lineOrange>=lineGreen)return json({error:"Seuils de concordance invalides."},400);
  if(!Number.isFinite(confGreen)||!Number.isFinite(confOrange)||confGreen<.5||confGreen>1||confOrange<.3||confOrange>=confGreen)return json({error:"Seuils de confiance invalides."},400);
  if(!Number.isFinite(productMin)||productMin<.5||productMin>1||!Number.isFinite(tol)||tol<0||tol>1)return json({error:"Seuils comptables invalides."},400);
  if(!Number.isFinite(fullScale)||fullScale<2||fullScale>6||!Number.isFinite(zoneScale)||zoneScale<4||zoneScale>10||zoneScale<fullScale)return json({error:"Résolutions OCR invalides."},400);
  if(![2,3].includes(minReads))return json({error:"Le nombre minimum de lectures Gemini doit être 2 ou 3."},400);
  for(const k of ["gemini_model_read_1","gemini_model_read_2","gemini_model_read_3"])if(!models.has(String(x[k]||"")))return json({error:"Modèle Gemini non autorisé."},400);
  const cur=await c.from("accounting_reader_settings").select("settings_version").eq("id",1).single();if(cur.error)throw cur.error;
  const patch={
    native_pdf_text_enabled:x.native_pdf_text_enabled!==false,
    local_ocr_enabled:x.local_ocr_enabled!==false,
    ocr_full_scale:fullScale,ocr_zone_scale:zoneScale,
    targeted_reread_enabled:x.targeted_reread_enabled!==false,
    gemini_min_reads:minReads,third_read_on_disagreement:x.third_read_on_disagreement!==false,
    gemini_model_read_1:String(x.gemini_model_read_1),gemini_model_read_2:String(x.gemini_model_read_2),gemini_model_read_3:String(x.gemini_model_read_3),
    line_agreement_green:lineGreen,line_agreement_orange:lineOrange,
    confidence_green:confGreen,confidence_orange:confOrange,
    arithmetic_tolerance:tol,product_confidence_min:productMin,
    gpt_final_review_required:x.gpt_final_review_required!==false,
    human_validation_required:x.human_validation_required!==false,
    block_on_unresolved:x.block_on_unresolved!==false,
    settings_version:Number(cur.data.settings_version||1)+1,updated_by:a.username,updated_at:new Date().toISOString()
  };
  const q=await c.from("accounting_reader_settings").update(patch).eq("id",1).select("*").single();if(q.error)throw q.error;
  await audit(c,a.username,"reader-settings-updated","accounting_reader_settings","1",{settings_version:q.data.settings_version});
  return json({ok:true,settings:q.data});
}
if(action==="historical-stock-documents"&&req.method==="GET"){if(!collegeEditor(a)&&a.role!=="holding_admin"&&a.permissions?.["stock.read"]!==true)return forbidden("Inventaires historiques réservés à l'administration du Cours Chambertin.");const q=await c.from("college_historical_stock_documents").select("document_key,kind,document_date,title,supplier,status,source_name,items,created_at").order("document_date",{ascending:false});if(q.error)throw q.error;return json({ok:true,documents:q.data??[]})}
if(action==="data"&&req.method==="GET"){
  const p=a.permissions||{},all=a.role==="admin"||p.college_admin===true,secretary=p.secretariat===true||p["secretariat.read"]===true;
  const allowed=all||secretary||["dashboard.read","products.read","stock.read","apps.read","purchases.read","analytics.read","secretariat.orders.write","products.write","stock.write","apps.write","purchases.write","college.salaires.read","college.salaires.write","cuisine.read","cuisine.manage","college.students.read","college.students.write"].some(k=>p[k]===true);
  if(!allowed)return forbidden("Aucune autorisation de consultation Administration Cours Chambertin");
  const result=await loadAll(c,a);
  if(all)return json(result);
  const products=secretary||p["products.read"]===true||p["products.write"]===true||p["stock.read"]===true||p["stock.write"]===true;
  const stock=secretary||p["stock.read"]===true||p["stock.write"]===true;
  const orders=secretary||p["secretariat.orders.write"]===true||p["purchases.read"]===true||p["purchases.write"]===true;
  const apps=p["apps.read"]===true||p["apps.write"]===true;
  const purchases=p["purchases.read"]===true||p["purchases.write"]===true;
  const activity=p["activity.read"]===true||stock;
  const anyWrite=["products.write","stock.write","secretariat.orders.write","apps.write","purchases.write"].some(k=>p[k]===true)||(secretary&&p.readonly!==true);
  return json({...result,
    current_user:{...result.current_user,read_only:ro(a)||!anyWrite},
    categories:products||apps?result.categories:[],
    products:products?result.products:[],
    balances:stock?result.balances:[],
    nfc_tags:stock?result.nfc_tags:[],
    orders:orders?result.orders:[],
    order_items:orders?result.order_items:[],
    applications:apps?result.applications:[],
    application_products:apps?result.application_products:[],
    purchases:purchases?result.purchases:[],
    events:activity?result.events:[],
    event_items:activity?result.event_items:[],
    stock_valuation:stock?result.stock_valuation:null
  });
}
if(action==="change-password"&&req.method==="POST"){const x=await req.json(),pp=await passwordPayload(String(x.password??"")),row=await c.from("admin_accounts").select("session_version").eq("username",a.username).single();if(row.error)throw row.error;const q=await c.from("admin_accounts").update({...pp,must_change_password:false,session_version:Number(row.data.session_version)+1,updated_at:new Date().toISOString()}).eq("username",a.username);if(q.error)throw q.error;await audit(c,a.username,"change-password");return json({ok:true})}
if(action==="save-order"&&req.method==="POST"){if(!(a.role==="admin"||a.permissions?.["secretariat.orders.write"]===true||collegeEditor(a))||ro(a))return forbidden(ro(a)?"Compte visiteur : modification interdite":"Accès non autorisé");const x=await req.json(),status=["brouillon","commandee"].includes(String(x.status))?String(x.status):"brouillon",items=Array.isArray(x.items)?x.items.map((v:any)=>({product_id:String(v.product_id||""),quantity:Number(v.quantity||0)})).filter((v:any)=>v.quantity>0):[],r=await c.rpc("save_stock_order",{p_order_id:x.id?String(x.id):null,p_supplier:String(x.supplier??"").slice(0,200),p_order_date:String(x.order_date||new Date().toISOString().slice(0,10)),p_expected_date:x.expected_date?String(x.expected_date):null,p_note:String(x.note??"").slice(0,500),p_status:status,p_username:a.username,p_items:items});if(r.error)throw r.error;return json({ok:true,id:r.data})}
if(action==="receive-order"&&req.method==="POST"){if(!(a.role==="admin"||a.permissions?.["secretariat.orders.write"]===true||collegeEditor(a))||ro(a))return forbidden(ro(a)?"Compte visiteur : modification interdite":"Accès non autorisé");const x=await req.json(),r=await c.rpc("receive_stock_order",{p_order_id:String(x.id??""),p_username:a.username});if(r.error)throw r.error;return json({ok:true,id:r.data})}
if(!collegeEditor(a)){
  const required=(/^(save-category|delete-category|save-product-packaging|save-product|delete-product|upload-product-image|get-product-exit-link|renew-product-exit-link|mark-product-label|create-product-nfc|disable-product-nfc)$/.test(action)?"products.write":(/^(set-stock|reset-category)$/.test(action)?"stock.write":(action==="save-application"?"apps.write":(action==="save-purchase"?"purchases.write":null))));
  if(ro(a)||!required||a.permissions?.[required]!==true)return forbidden(ro(a)?"Compte visiteur : modification interdite":"Action non autorisée pour ce compte");
}
if(action==="save-category"&&req.method==="POST"){const x=await req.json(),id=String(x.id??""),payload={code:String(x.code??"").trim().toLowerCase(),name:String(x.name??"").trim(),app_mode:["sortie","inventaire","sortie_inventaire"].includes(String(x.app_mode))?String(x.app_mode):"sortie_inventaire",color:/^#[0-9a-f]{6}$/i.test(String(x.color??""))?String(x.color):"#243447",active:x.active!==false,updated_at:new Date().toISOString()};if(!payload.code||!payload.name)return json({error:"Code et nom obligatoires"},400);const q=id?await c.from("categories").update(payload).eq("id",id).select().single():await c.from("categories").insert(payload).select().single();if(q.error)throw q.error;return json({ok:true,item:q.data})}
if(action==="delete-category"&&req.method==="POST"){
  const x=await req.json(),categoryId=String(x.category_id??""),confirmation=String(x.confirmation??"");
  if(!categoryId||confirmation!=="SUPPRIMER")return json({error:"Confirmation de suppression invalide"},400);
  const cat=await c.from("categories").select("id,name,code").eq("id",categoryId).maybeSingle();if(cat.error)throw cat.error;if(!cat.data)return json({error:"Catégorie introuvable"},404);
  const [pq,aq]=await Promise.all([
    c.from("products").select("id",{count:"exact",head:true}).eq("category_id",categoryId),
    c.from("applications").select("id",{count:"exact",head:true}).eq("category_id",categoryId)
  ]);
  if(pq.error)throw pq.error;if(aq.error)throw aq.error;
  const productCount=Number(pq.count||0),appCount=Number(aq.count||0);
  if(productCount>0||appCount>0)return json({error:"Impossible de supprimer cette catégorie : elle est encore utilisée. Déplacez/supprimez ses produits et applications, ou désactivez-la.",products:productCount,applications:appCount},409);
  const q=await c.from("categories").delete().eq("id",categoryId).select("id").maybeSingle();if(q.error)throw q.error;if(!q.data)return json({error:"Catégorie introuvable"},404);
  await audit(c,a.username,"category-deleted","category",categoryId,{name:cat.data.name,code:cat.data.code});
  return json({ok:true,deleted_id:categoryId})
}
if(action==="save-product-packaging"&&req.method==="POST"){
 const x=await req.json().catch(()=>null);
 const id=String(x?.product_id??"");
 const sale=String(x?.conditionnement??"").trim();
 const stockUnit=String(x?.inventory_unit_label??"").trim();
 const factor=Number(x?.purchase_to_stock_factor);
 if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"Identifiant produit invalide"},400);
 if(!sale||!stockUnit)return json({error:"Renseignez les conditionnements de vente et de stock"},400);
 if(sale.length>160||stockUnit.length>120)return json({error:"Conditionnement trop long (160 caractères vente, 120 stock)"},400);
 if(!Number.isFinite(factor)||factor<=0||factor>1000000)return json({error:"Coefficient achat → stock invalide"},400);
 const before=await c.from("products").select("id,code,conditionnement,inventory_unit_label,purchase_to_stock_factor").eq("id",id).maybeSingle();
 if(before.error)throw before.error;
 if(!before.data)return json({error:"Produit introuvable"},404);
 const payload={conditionnement:sale,inventory_unit_label:stockUnit,purchase_to_stock_factor:factor,updated_at:new Date().toISOString()};
 const saved=await c.from("products").update(payload).eq("id",id).select("id,code,conditionnement,inventory_unit_label,purchase_to_stock_factor,unit,stock_count_mode").single();
 if(saved.error)throw saved.error;
 await audit(c,a.username,"save-product-packaging","product",id,{previous:before.data,current:saved.data});
 return json({ok:true,item:saved.data});
}
if(action==="save-product"&&req.method==="POST"){
 const x=await req.json(),id=String(x.id??"");
 const purchaseFactor=Number(x.purchase_to_stock_factor??1),inventoryFactor=Number(x.inventory_to_stock_factor??1);
 if(!Number.isFinite(purchaseFactor)||purchaseFactor<=0||purchaseFactor>1000000||!Number.isFinite(inventoryFactor)||inventoryFactor<=0||inventoryFactor>1000000)
  return json({error:"Les coefficients de conversion doivent être des nombres strictement positifs"},400);
 if(String(x.conditionnement??"").trim().length>160||String(x.inventory_unit_label??"").trim().length>120)
  return json({error:"Conditionnement de vente ou de stock trop long"},400);
 const payload={code:String(x.code??"").trim(),category_id:String(x.category_id??""),subcategory_id:x.subcategory_id?String(x.subcategory_id):null,name:String(x.name??"").trim(),unit:String(x.unit??"pièce").trim()||"pièce",unit_price:Math.max(0,Number(x.unit_price??0)||0),initial_stock:Number(x.initial_stock??0)||0,min_stock:Number(x.min_stock??0)||0,target_stock:Number(x.target_stock??0)||0,conditionnement:String(x.conditionnement??"").trim()||null,colisage:String(x.colisage??"").trim()||null,inventory_unit_label:String(x.inventory_unit_label??"").trim()||null,purchase_to_stock_factor:purchaseFactor,inventory_to_stock_factor:inventoryFactor,stock_count_mode:["unit","litre"].includes(String(x.stock_count_mode))?String(x.stock_count_mode):"unit",garage_location:String(x.garage_location??"").trim().slice(0,120)||null,nfc_exit_quantity:Math.max(0.001,Number(x.nfc_exit_quantity??1)||1),active:x.active!==false,updated_at:new Date().toISOString()};if(!payload.code||!payload.category_id||!payload.name)return json({error:"Code, catégorie et nom obligatoires"},400);const q=id?await c.from("products").update(payload).eq("id",id).select().single():await c.from("products").insert(payload).select().single();if(q.error)throw q.error;if(!id)await c.from("stock_balances").upsert({product_id:q.data.id,quantity:payload.initial_stock,updated_at:new Date().toISOString()},{onConflict:"product_id"});const cat=await c.from("categories").select("code,app_mode").eq("id",payload.category_id).single();if(cat.error)throw cat.error;await c.from("application_products").update({active:false,updated_at:new Date().toISOString()}).eq("product_id",q.data.id).in("application_id",(await c.from("applications").select("id").like("code","garage-nfc-%")).data?.map((z:any)=>z.id)||[]);if(["sortie","sortie_inventaire"].includes(String(cat.data.app_mode))&&payload.active){const ga=await c.from("applications").select("id").eq("code","garage-nfc-"+cat.data.code).eq("active",true).maybeSingle();if(ga.data?.id){const m=await c.from("application_products").upsert({application_id:ga.data.id,product_id:q.data.id,active:true,sort_order:100,updated_at:new Date().toISOString()},{onConflict:"application_id,product_id"});if(m.error)throw m.error}}return json({ok:true,item:q.data})}
if(action==="delete-product"&&req.method==="POST"){
  const x=await req.json(),productId=String(x.product_id??""),confirmation=String(x.confirmation??"");
  if(!productId||confirmation!=="SUPPRIMER")return json({error:"Confirmation de suppression invalide"},400);
  const p=await c.from("products").select("id,name,code,image_path").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data)return json({error:"Produit introuvable"},404);
  const historyTables=["purchases","stock_event_items","stock_order_items","invoice_stock_sync_items","product_exit_records","product_nfc_exits","supplier_invoice_items","supplier_stock_movements","secretariat_stock_review_items"];
  const used:any[]=[];
  for(const table of historyTables){
    const q=await c.from(table).select("product_id",{count:"exact",head:true}).eq("product_id",productId);
    if(q.error)throw q.error;
    const n=Number(q.count||0);if(n>0)used.push({table,count:n});
  }
  if(used.length){const archived=await c.from("products").update({active:false,updated_at:new Date().toISOString()}).eq("id",productId).select("id").single();if(archived.error)throw archived.error;await c.from("application_products").update({active:false,updated_at:new Date().toISOString()}).eq("product_id",productId);await c.from("product_nfc_tags").update({active:false,disabled_by:a.username,disabled_at:new Date().toISOString()}).eq("product_id",productId).eq("active",true);await audit(c,a.username,"product-archived","product",productId,{dependencies:used});return json({ok:true,archived:true,product_id:productId,dependencies:used});}
  const ap=await c.from("application_products").delete().eq("product_id",productId);if(ap.error)throw ap.error;
  const q=await c.from("products").delete().eq("id",productId).select("id").maybeSingle();if(q.error)throw q.error;if(!q.data)return json({error:"Produit introuvable"},404);
  if(p.data.image_path){const rm=await c.storage.from("product-images").remove([String(p.data.image_path)]);if(rm.error)console.error("product image cleanup failed",rm.error)}
  await audit(c,a.username,"product-deleted","product",productId,{name:p.data.name,code:p.data.code});
  return json({ok:true,deleted_id:productId})
}
if(action==="upload-product-image"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??""),dataUrl=String(x.data_url??"");const m=dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);if(!productId||!m)return json({error:"Image invalide"},400);const raw=Uint8Array.from(atob(m[2]),ch=>ch.charCodeAt(0));if(raw.length>20*1024*1024)return json({error:"Image trop volumineuse (20 Mo maximum)"},400);const ext=m[1]==="image/jpeg"?"jpg":m[1]==="image/png"?"png":"webp",path=productId+"/"+crypto.randomUUID()+"."+ext;const up=await c.storage.from("product-images").upload(path,raw,{contentType:m[1],upsert:false,cacheControl:"3600"});if(up.error)throw up.error;const old=await c.from("products").select("image_path").eq("id",productId).maybeSingle();const uq=await c.from("products").update({image_path:path,updated_at:new Date().toISOString()}).eq("id",productId).select("id").maybeSingle();if(uq.error||!uq.data){await c.storage.from("product-images").remove([path]);if(uq.error)throw uq.error;return json({error:"Produit introuvable"},404)}if(old.data?.image_path)await c.storage.from("product-images").remove([String(old.data.image_path)]);const pub=c.storage.from("product-images").getPublicUrl(path).data.publicUrl;await audit(c,a.username,"product-image-updated","product",productId);return json({ok:true,image_path:path,image_url:pub})}
if(action==="get-product-exit-link"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??"");const p=await c.from("products").select("id,name,code,active,category_id,exit_link_version").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data?.active)return json({error:"Produit inactif ou introuvable"},400);const cat=await c.from("categories").select("code,app_mode,active").eq("id",p.data.category_id).maybeSingle();if(cat.error)throw cat.error;if(!cat.data||!["sortie","sortie_inventaire"].includes(String(cat.data.app_mode)))return json({error:"Cette catégorie n'autorise pas les sorties"},400);const version=Number(p.data.exit_link_version||1),payload={p:productId,v:version},body=b64u(enc.encode(JSON.stringify(payload))),sig=b64u(await hmac((await serverSecret(c))+":product-exit",body)),token=body+"."+sig,base="https://edm28contact-wq.github.io/gestion-college-app/garage/sortie/?t="+encodeURIComponent(token);return json({ok:true,product_id:productId,product_name:p.data.name,product_code:p.data.code,exit_link_version:version,qr_url:base+"&c=qr",nfc_url:base+"&c=nfc"})}
if(action==="renew-product-exit-link"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??"");const p=await c.from("products").select("id,exit_link_version").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data)return json({error:"Produit introuvable"},404);const next=Math.min(1000000000,Number(p.data.exit_link_version||1)+1);const q=await c.from("products").update({exit_link_version:next,qr_label_generated_at:null,nfc_label_generated_at:null,nfc_programmed_at:null,updated_at:new Date().toISOString()}).eq("id",productId);if(q.error)throw q.error;await audit(c,a.username,"product-exit-link-renewed","product",productId,{version:next});return json({ok:true,exit_link_version:next})}
if(action==="mark-product-label"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??""),kind=String(x.kind??""),now=new Date().toISOString();if(!["qr","nfc","nfc_programmed"].includes(kind))return json({error:"Type d'étiquette invalide"},400);const patch:any={updated_at:now};if(kind==="qr")patch.qr_label_generated_at=now;if(kind==="nfc")patch.nfc_label_generated_at=now;if(kind==="nfc_programmed")patch.nfc_programmed_at=now;const q=await c.from("products").update(patch).eq("id",productId).select("id").maybeSingle();if(q.error)throw q.error;if(!q.data)return json({error:"Produit introuvable"},404);return json({ok:true,at:now})}
if(action==="create-product-nfc"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??""),label=String(x.label??"Garage").trim().slice(0,100)||"Garage";const p=await c.from("products").select("id,name,active,category_id").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data?.active)return json({error:"Produit inactif ou introuvable"},400);const cat=await c.from("categories").select("code,app_mode,active").eq("id",p.data.category_id).maybeSingle();if(cat.error)throw cat.error;if(!cat.data||!["sortie","sortie_inventaire"].includes(String(cat.data.app_mode)))return json({error:"Cette catégorie n'autorise pas les sorties NFC"},400);const ga=await c.from("applications").select("id").eq("code","garage-nfc-"+cat.data.code).eq("active",true).maybeSingle();if(!ga.data?.id)return json({error:"Application NFC garage non configurée"},409);await c.from("application_products").upsert({application_id:ga.data.id,product_id:productId,active:true,sort_order:100,updated_at:new Date().toISOString()},{onConflict:"application_id,product_id"});const bytes=crypto.getRandomValues(new Uint8Array(32)),token=b64u(bytes),digest=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(token))),tokenHash=Array.from(digest).map(v=>v.toString(16).padStart(2,"0")).join("");await c.from("product_nfc_tags").update({active:false,disabled_by:a.username,disabled_at:new Date().toISOString()}).eq("product_id",productId).eq("active",true);const ins=await c.from("product_nfc_tags").insert({product_id:productId,token_hash:tokenHash,label,active:true,created_by:a.username}).select("id,created_at").single();if(ins.error)throw ins.error;const nfcUrl="https://edm28contact-wq.github.io/gestion-college-app/garage/nfc/?t="+encodeURIComponent(token);await audit(c,a.username,"product-nfc-created","product",productId,{tag_id:ins.data.id});return json({ok:true,tag_id:ins.data.id,nfc_url:nfcUrl,created_at:ins.data.created_at})}
if(action==="disable-product-nfc"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??"");const q=await c.from("product_nfc_tags").update({active:false,disabled_by:a.username,disabled_at:new Date().toISOString()}).eq("product_id",productId).eq("active",true).select("id");if(q.error)throw q.error;await audit(c,a.username,"product-nfc-disabled","product",productId,{count:(q.data||[]).length});return json({ok:true,disabled:(q.data||[]).length})}
if(action==="set-stock"&&req.method==="POST"){const x=await req.json(),productId=String(x.product_id??""),quantity=Number(x.quantity);if(!productId||!Number.isFinite(quantity)||quantity<0)return json({error:"Stock invalide"},400);const p=await c.from("products").select("id,category_id").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data)return json({error:"Produit introuvable"},404);const ct=await c.from("categories").select("code").eq("id",p.data.category_id).maybeSingle();if(ct.error)throw ct.error;if(!ct.data)return json({error:"Catégorie du produit introuvable"},409);const q=await c.from("stock_balances").upsert({product_id:productId,quantity,updated_at:new Date().toISOString()},{onConflict:"product_id"}).select().single();if(q.error)throw q.error;await audit(c,a.username,"stock-set","product",productId,{quantity});return json({ok:true,item:q.data})}
if(action==="reset-category"&&req.method==="POST"){const x=await req.json(),categoryId=String(x.category_id??"");const ct=await c.from("categories").select("code").eq("id",categoryId).maybeSingle();if(ct.error)throw ct.error;if(!["entretien","secretaire"].includes(String(ct.data?.code||"")))return json({error:"La remise à zéro du stock est réservée aux catégories Produits entretien et secretaria"},409);const p=await c.from("products").select("id").eq("category_id",categoryId).eq("active",true);if(p.error)throw p.error;for(const z of p.data??[]){const q=await c.from("stock_balances").upsert({product_id:z.id,quantity:0,updated_at:new Date().toISOString()},{onConflict:"product_id"});if(q.error)throw q.error}await audit(c,a.username,"stock-category-reset","category",categoryId,{products_reset:(p.data??[]).length});return json({ok:true,products_reset:(p.data??[]).length})}
if(action==="save-application"&&req.method==="POST"){const x=await req.json(),id=String(x.id??""),payload={code:String(x.code??"").trim().toLowerCase(),name:String(x.name??"").trim(),category_id:String(x.category_id??""),active:x.active!==false,color:/^#[0-9a-f]{6}$/i.test(String(x.color??""))?String(x.color):"#243447",services:Array.isArray(x.services)?x.services.map(String):[],description:String(x.description??"").trim().slice(0,500)||null,updated_at:new Date().toISOString()};const q=id?await c.from("applications").update(payload).eq("id",id).select().single():await c.from("applications").insert(payload).select().single();if(q.error)throw q.error;return json({ok:true,item:q.data})}
if(action==="save-purchase"&&req.method==="POST"){const x=await req.json(),id=String(x.id??crypto.randomUUID()),productId=String(x.product_id??"");const p=await c.from("products").select("id,category_id").eq("id",productId).maybeSingle();if(p.error)throw p.error;if(!p.data)return json({error:"Produit introuvable"},404);const ct=await c.from("categories").select("code").eq("id",p.data.category_id).maybeSingle();if(ct.error)throw ct.error;if(!ct.data)return json({error:"Catégorie du produit introuvable"},409);const payload={id,product_id:productId,purchase_date:String(x.purchase_date??new Date().toISOString().slice(0,10)),quantity:Number(x.quantity??0),unit_price:Math.max(0,Number(x.unit_price??0)||0),supplier:String(x.supplier??"").trim().slice(0,200)||null,note:String(x.note??"").trim().slice(0,500)||null,cancelled:x.cancelled===true,updated_at:new Date().toISOString()};const q=await c.from("purchases").upsert(payload,{onConflict:"id"}).select().single();if(q.error)throw q.error;await audit(c,a.username,"stock-purchase-save","purchase",id,{product_id:productId,quantity:payload.quantity});return json({ok:true,item:q.data})}
return json({error:"Action inconnue"},404)}catch(e){console.error(e);return json({error:e instanceof Error?e.message:"Erreur serveur"},500)}});
