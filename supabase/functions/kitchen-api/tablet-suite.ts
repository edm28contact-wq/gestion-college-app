const read=(r:any)=>{if(r.error)throw r.error;return r.data??[]};
export const uuid=(x:any)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
export const parisDay=(t=Date.now())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));
export const dayAdd=(d:string,n:number)=>new Date(Date.parse(d+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
export const periods=["day","week","month"];
export const cleanCode=(x:any)=>typeof x==="string"&&x.length<=120&&/^[0-9A-Za-z._-]+$/.test(x.trim())?x.trim():null;
export function extraConfig(x:any){
 const stock_app=x.stock_app??null,stock_write=x.stock_write??false,receipt_photo=x.receipt_photo??false,staff_absences=x.staff_absences??false,report_periods=x.report_periods??[],barcodes=x.barcodes??[];
 if(!(stock_app===null||uuid(stock_app))||typeof stock_write!=="boolean"||typeof receipt_photo!=="boolean"||typeof staff_absences!=="boolean"||!Array.isArray(report_periods)||report_periods.length>3||new Set(report_periods).size!==report_periods.length||report_periods.some(p=>!periods.includes(p))||!Array.isArray(barcodes)||barcodes.length>500)return null;
 if(x.pages?.includes("Stocks")&&!stock_app)return null;
 const seen=new Set(),mapped=[];
 for(const a of barcodes){const code=cleanCode(a?.code);if(!code||seen.has(code.toUpperCase())||!uuid(a?.product_id))return null;seen.add(code.toUpperCase());mapped.push({code,product_id:a.product_id});}
 // Preserve the exact old display representation when extra options are absent.
 return {...(x.stock_app!==undefined?{stock_app}:{}),...(x.stock_write!==undefined?{stock_write}:{}),...(x.receipt_photo!==undefined?{receipt_photo}:{}),...(x.staff_absences!==undefined?{staff_absences}:{}),...(x.report_periods!==undefined?{report_periods}:{}),...(x.barcodes!==undefined?{barcodes:mapped}:{})};
}
export async function stockApps(c:any){
 const [a,k]=await Promise.all([c.from("applications").select("id,code,name,category_id,active").eq("active",true),c.from("categories").select("id,code,app_mode,active").eq("active",true)]);
 const cats=read(k);return read(a).filter((v:any)=>cats.some((s:any)=>s.id===v.category_id&&["alimentaire","entretien","vaisselle"].includes(s.code)&&["sortie","sortie_inventaire"].includes(s.app_mode))).map((v:any)=>({id:v.id,name:v.name,code:v.code,category_id:v.category_id})).sort((a:any,b:any)=>a.name.localeCompare(b.name));
}
export async function stockCatalog(c:any,appId:string){
 const app=(await stockApps(c)).find((v:any)=>v.id===appId);if(!app)return null;
 const ids=read(await c.from("application_products").select("product_id").eq("application_id",app.id).eq("active",true)).map((r:any)=>r.product_id);
 if(!ids.length)return {app,products:[]};
 // The existing application is the authorization boundary, not a supplier catalogue.
 const [p,b]=await Promise.all([c.from("products").select("id,code,name,unit,min_stock,initial_stock,category_id,active").in("id",ids).eq("active",true).eq("category_id",app.category_id).order("name"),c.from("stock_balances").select("product_id,quantity").in("product_id",ids)]);
 const balances=new Map(read(b).map((r:any)=>[r.product_id,Number(r.quantity)]));
 return {app,products:read(p).map((v:any)=>({id:v.id,code:v.code,name:v.name,unit:v.unit,quantity:balances.get(v.id)??Number(v.initial_stock),min_stock:Number(v.min_stock)}))};
}
export function stockInput(x:any){
 if(!x||!uuid(x.request_id)||!uuid(x.product_id)||!Number.isFinite(x.quantity)||x.quantity<=0||x.quantity>100000||Math.round(x.quantity*1000)/1000!==x.quantity)return null;
 return {request_id:x.request_id,product_id:x.product_id,quantity:x.quantity};
}
const minute=(v:any)=>typeof v==="string"&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9](?::00)?$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3,5)):null;
export function effectiveDays(rows:any[],events:any[],start:string,count:number,vacations:any[]){
 if(!rows.length||rows.some(r=>!Array.isArray(r.weekly_work_slots)||!r.weekly_work_slots.length||r.weekly_work_slots.some(s=>!Number.isInteger(s.day)||s.day<1||s.day>7||minute(s.start)===null||minute(s.end)===null||minute(s.start)!>=minute(s.end)!)))return null;
 const out=[];
 for(let i=0;i<count;i++){
  const day=dayAdd(start,i),dow=(new Date(day+"T12:00:00Z").getUTCDay()+6)%7+1,holiday=vacations.some(r=>r[0]<=day&&day<r[1]);
  const intervals:number[][]=[];
  if(!holiday)for(const r of rows){
   const conflicts=events.filter(e=>e.personnel_id===r.id&&e.event_date===day&&e.event_type==="absence");
   if(conflicts.some(e=>e.all_day===true))continue;
   for(const s of r.weekly_work_slots.filter(s=>s.day===dow)){
    let parts=[[minute(s.start)!,minute(s.end)!]];
    for(const ev of conflicts){const a=minute(ev.start_time),b=minute(ev.end_time);if(a===null||b===null||a>=b)continue;parts=parts.flatMap(([l,h])=>b<=l||a>=h?[[l,h]]:[[l,Math.min(a,h)],[Math.max(b,l),h]].filter(([x,y])=>y>x));}
    intervals.push(...parts);
   }
  }
  out.push({day,holiday,start:intervals.length?Math.min(...intervals.map(a=>a[0])):null,end:intervals.length?Math.max(...intervals.map(a=>a[1])):null});
 }
 return out;
}
export async function readEffectiveDays(c:any,start:string,count:number,ranges:any[]){
 // No individual identities, reasons, absences or payroll data leave the server.
 const roster=read(await c.from("kitchen_staff").select("personnel_id").not("personnel_id","is",null)),ids=[...new Set(roster.map((r:any)=>r.personnel_id))];
 if(!ids.length)return null;
 const [r,e]=await Promise.all([c.from("college_personnel").select("id,weekly_work_slots").in("id",ids).eq("archived",false),c.from("personnel_events").select("personnel_id,event_date,event_type,all_day,start_time,end_time").in("personnel_id",ids).eq("event_type","absence").gte("event_date",start).lte("event_date",dayAdd(start,count-1))]);
 return effectiveDays(read(r),read(e),start,count,ranges);
}
function pdfEscape(value:any){
 // Base-14 Helvetica / WinAnsi. Octal escapes keep the PDF byte offsets ASCII.
 const s=String(value??"").replace(/[\r\n\t]/g," ").replace(/[’‘]/g,"'").replace(/[–—]/g,"-").replace(/œ/g,"oe");
 return Array.from(s).map(c=>{const n=c.charCodeAt(0);if(c==="("||c===")"||c==="\\")return "\\"+c;return n>=32&&n<=126?c:n>=160&&n<=255?"\\"+n.toString(8).padStart(3,"0"):"?";}).join("");
}
export function makePdf(lines:string[]){
 const wrapped=lines.flatMap(v=>{const s=String(v).replace(/[\r\n\t]/g," ");const result=[];for(let i=0;i<s.length;i+=88)result.push(s.slice(i,i+88));return result.length?result:[""];});
 const pages=[];for(let i=0;i<wrapped.length;i+=41)pages.push(wrapped.slice(i,i+41));if(!pages.length)pages.push(["Aucune donnée"]);
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids ["+pages.map((_,i)=>(4+2*i)+" 0 R").join(" ")+"] /Count "+pages.length+" >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
 for(let i=0;i<pages.length;i++){const stream="BT /F1 11 Tf 42 790 Td 17 TL\n"+pages[i].map(l=>"("+pdfEscape(l)+") Tj T*").join("\n")+"\nET";
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents "+(5+i*2)+" 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream");}
 let doc="%PDF-1.4\n",offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(doc.length);doc+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
 const xref=doc.length;doc+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 return new TextEncoder().encode(doc);
}
export function periodBounds(period:string,day:string){
 let end=day;if(period==="week"){const dow=(new Date(day+"T12:00:00Z").getUTCDay()+6)%7;end=dayAdd(day,-dow);}else if(period==="month")end=day.slice(0,7)+"-01";
 let start=dayAdd(end,period==="week"?-7:-1);if(period==="month")start=new Date(Date.UTC(+end.slice(0,4),+end.slice(5,7)-2,1)).toISOString().slice(0,10);
 return {start,end,end_date:dayAdd(end,-1)};
}
export async function generateReport(c:any,period:string,day=parisDay()){
 if(!periods.includes(period))throw Error("Période invalide");
 const bounds=periodBounds(period,day);
 const existing=read(await c.from("kitchen_tablet_reports").select("period,start_date,end_date,created_at").eq("period",period).eq("start_date",bounds.start).maybeSingle());
 if(existing?.period)return existing;
 const h=read(await c.rpc("kitchen_tablet_history",{p_period:period,p_offset:1}));
 if(h.start_date!==bounds.start||h.end_date!==bounds.end_date)throw Error("Période non concordante");
 const [checks,pms]=await Promise.all([c.from("kitchen_task_checks").select("id",{count:"exact",head:true}).gte("performed_on",bounds.start).lt("performed_on",bounds.end),
  c.rpc("kitchen_tablet_pms_counts",{p_start:bounds.start,p_end:bounds.end})]);
 if(checks.error||pms.error)throw checks.error||pms.error;
 const counts=pms.data||{},v=(n:any)=>n==null?"-":String(n),lines=["COURS CHAMBERTIN - RAPPORT CANTINE","Période : "+bounds.start+" au "+bounds.end_date,"Données enregistrées, pas une certification de conformité.","Généré le "+new Date().toISOString(),"","Températures MEATER - mesures / min / moy / max / cibles / dépassements"];
 for(const m of h.meater||[])lines.push(m.label+" : "+[m.readings,m.min_c,m.mean_c,m.max_c,m.targets,m.expired].map(v).join(" / "));
 lines.push("","Chambres froides GOVEE - mesures / min / moy / max / alertes");for(const g of h.govee||[])lines.push(g.label+" : "+[g.readings,g.min_c,g.mean_c,g.max_c,g.alerts].map(v).join(" / "));
 lines.push("","Tâches validées : "+v(checks.count),"Contrôles PMS : "+v(counts.total),"Écarts PMS : "+v(counts.alerts),"Contrôles avec photo : "+v(counts.photos),"","Mesure absente = indisponible. Consulter les dossiers et preuves dans Gestion Collège.");
 const pdf=makePdf(lines);const base64=btoa(Array.from(pdf,b=>String.fromCharCode(b)).join(""));
 const record={period,start_date:bounds.start,end_date:bounds.end_date,pdf_base64:base64};
 const r=await c.from("kitchen_tablet_reports").upsert(record,{onConflict:"period,start_date",ignoreDuplicates:true});if(r.error)throw r.error;
 return {period,start_date:bounds.start,end_date:bounds.end_date};
}
export async function scheduledReports(c:any,now=Date.now()){
 // Called by existing authenticated minute cron. Retry each hour; unique keys avoid duplicates.
 if(new Date(now).getUTCMinutes()!==5)return;
 const rows=read(await c.from("kitchen_tablet_settings").select("display_settings"));
 const wanted=[...new Set(rows.flatMap((r:any)=>r.display_settings?.suite?.report_periods||[]))].filter(p=>periods.includes(p));
 for(const p of wanted)try{await generateReport(c,p as string,parisDay(now));}catch(e){console.warn("tablet report generation failed",p);}
}
export async function pairedDevice(c:any,raw:any){
 if(typeof raw!=="string"||! /^[0-9a-f]{64}$/.test(raw))return null;
 const h=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,"0")).join("");
 const result=await c.from("kitchen_tablet_settings").select("id,display_settings,vacation_overrides").eq("session_hash",h).gt("session_expires_at",new Date().toISOString()).maybeSingle();
 if(result.error)throw result.error;return result.data;
}
export async function stockMove(c:any,actor:any,x:any,answer:(body:any,status?:number)=>Response){
 if(actor?.scope!=="staff"||actor.existingAccount)return answer({error:"PIN Cuisine requis"},403);
 const input=stockInput(x);if(!input)return answer({error:"Produit, quantité ou identifiant invalide"},400);
 const device=await pairedDevice(c,x.device_token),suite=device?.display_settings?.suite;
 if(!suite?.pages?.includes("Stocks")||suite.stock_write!==true||!uuid(suite.stock_app))return answer({error:"Sorties non autorisées pour cette tablette"},403);
 const cat=await stockCatalog(c,suite.stock_app),product=cat?.products.find((p:any)=>p.id===input.product_id);
 if(!product)return answer({error:"Produit hors du stock autorisé"},403);
 const note="Tablette "+device.id+" | Agent "+actor.id;
 const verifyEvent=async()=>{
  const existing=await c.from("stock_events").select("id,application_id,event_type,note").eq("client_event_id",input.request_id).maybeSingle();
  if(existing.error)throw existing.error;if(!existing.data)return null;
  const items=read(await c.from("stock_event_items").select("product_id,quantity").eq("event_id",existing.data.id));
  if(existing.data.application_id!==cat.app.id||existing.data.event_type!=="sortie"||existing.data.note!==note||items.length!==1||items[0].product_id!==product.id||Number(items[0].quantity)!==input.quantity)return {error:"Identifiant déjà utilisé par une autre opération"};
  return {id:existing.data.id};
 };
 const prior=await verifyEvent();if(prior)return answer(prior,prior.error?409:200);
 if(input.quantity>product.quantity)return answer({error:"Stock insuffisant"},409);
 const r=await c.rpc("record_stock_event",{p_application_id:cat.app.id,p_event_type:"sortie",p_event_date:parisDay(),p_service:"Cuisine",p_note:note,p_client_event_id:input.request_id,p_items:[{product_id:product.id,quantity:input.quantity}]});
 if(r.error){const retry=await verifyEvent();if(retry)return answer(retry,retry.error?409:200);return answer({error:"Sortie non confirmée. Actualisez le stock avant de réessayer."},409);}
 const saved=await verifyEvent();return saved?answer(saved,saved.error?409:201):answer({error:"Résultat incertain, réessayez avec le même identifiant"},503);
}

export function holidayPeriod(ranges:any[],day=parisDay()){
 return ranges.filter(r=>r[0]>=day&&Date.parse(r[0])-Date.parse(day)<=100*86400000&&Date.parse(r[1])-Date.parse(r[0])<=93*86400000).sort((a,b)=>a[0].localeCompare(b[0]))[0]??null;
}
export function holidayDays(x:any,range:any[]){
 if(!Array.isArray(x)||x.length>93)return null;
 const seen=new Set(),out=[];
 for(const d of x){if(!d||typeof d.day!=="string"||!/^20\d\d-\d\d-\d\d$/.test(d.day)||!Number.isFinite(Date.parse(d.day))||new Date(d.day).toISOString().slice(0,10)!==d.day||d.day<range[0]||d.day>=range[1]||seen.has(d.day)||!Number.isInteger(d.start)||!Number.isInteger(d.end)||d.start<0||d.end>1439||d.start>=d.end)return null;seen.add(d.day);out.push({day:d.day,start:d.start,end:d.end});}
 return out.sort((a,b)=>a.day.localeCompare(b.day));
}
export function overlayHolidayWork(days:any[],approved:any[],ranges:any[]){
 return days.map(d=>{
  if(!ranges.some(r=>r[0]<=d.day&&d.day<r[1]))return d;
  const slots=approved.filter(a=>a.status==="approved"&&ranges.some(r=>r[0]===a.period_start&&r[1]===a.period_end)).flatMap(a=>(holidayDays(a.work_days,[a.period_start,a.period_end])||[]).filter(s=>s.day===d.day));
  if(!slots.length)return d;
  return {...d,holiday:true,start:Math.min(...slots.map(s=>s.start)),end:Math.max(...slots.map(s=>s.end))};
 });
}
export async function activeHolidayRows(c:any,start:string,end:string,all=false){
 const roster=read(await c.from("kitchen_staff").select("id,name,personnel_id").eq("active",true).not("personnel_id","is",null));
 if(!roster.length)return [];
 const employees=read(await c.from("college_personnel").select("id").in("id",roster.map((r:any)=>r.personnel_id)).eq("archived",false));
 const valid=roster.filter((r:any)=>employees.some((p:any)=>p.id===r.personnel_id));
 if(!valid.length)return [];
 let q=c.from("kitchen_holiday_work").select("staff_id,period_start,period_end,work_days,status,revision,submitted_at,reviewed_at,change_days,change_requested_at").in("staff_id",valid.map((a:any)=>a.id)).lt("period_start",end).gt("period_end",start);
 if(!all)q=q.eq("status","approved");
 return read(await q).map((r:any)=>({...r,...(all?{staff_name:valid.find((a:any)=>a.id===r.staff_id)?.name}: {})}));
}
export async function holidayDeclaration(c:any,x:any,device:any,ranges:any[],answer:(body:any,status?:number)=>Response){
 if(!device?.display_settings?.suite?.pages?.includes("Planning")||!uuid(x?.staff_id))return answer({error:"Page Planning ou salarié invalide"},403);
 const roster=read(await c.from("kitchen_staff").select("id,personnel_id").eq("id",x.staff_id).eq("active",true).maybeSingle());
 if(!roster?.personnel_id)return answer({error:"Salarié inactif"},403);
 const employee=read(await c.from("college_personnel").select("id").eq("id",roster.personnel_id).eq("archived",false).maybeSingle());
 if(!employee?.id)return answer({error:"Salarié inactif"},403);
 const range=holidayPeriod(ranges);
 if(!range||x.period_start!==range[0]||x.period_end!==range[1])return answer({error:"Période de déclaration fermée ou modifiée. Actualisez le planning."},409);
 const filter=(q:any)=>q.eq("staff_id",x.staff_id).eq("period_start",range[0]).eq("period_end",range[1]);
 const fields="work_days,status,revision,change_days,change_requested_at";
 const previous=await filter(c.from("kitchen_holiday_work").select(fields)).maybeSingle();if(previous.error)throw previous.error;
 if(x.operation==="read")return answer({declaration:previous.data});
 const work=holidayDays(x.work_days,range);
 if(!work||!Number.isInteger(x.revision)||x.revision<0)return answer({error:"Jours ou heures invalides"},400);
 if((previous.data?.revision||0)!==x.revision)return answer({error:"Déclaration modifiée ailleurs. Rechargez-la."},409);
 let data:any;
 if(previous.data?.status==="approved"){
   if(x.operation!=="request-change"||previous.data.change_days!==null&&previous.data.change_days!==undefined)return answer({error:"Planning verrouillé ou demande déjà en attente"},409);
   data={change_days:work,change_requested_at:new Date().toISOString(),revision:x.revision+1};
 }else{
   if(x.operation!=="submit")return answer({error:"Opération invalide"},400);
   data={work_days:work,status:"pending",revision:x.revision+1,submitted_at:new Date().toISOString(),reviewed_at:null};
 }
 const saved=previous.data?await filter(c.from("kitchen_holiday_work").update(data)).eq("revision",x.revision).select(fields).maybeSingle():await c.from("kitchen_holiday_work").insert({...data,staff_id:x.staff_id,period_start:range[0],period_end:range[1]}).select(fields).single();
 if(saved.error?.code==="23505"||!saved.data)return answer({error:"Déclaration non confirmée. Rechargez-la."},409);
 if(saved.error)throw saved.error;
 return answer({declaration:saved.data},201);
}
