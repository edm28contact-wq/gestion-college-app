import test from "node:test";
import assert from "node:assert/strict";
import {extraConfig,stockInput,effectiveDays,periodBounds,makePdf,holidayPeriod,holidayDays,overlayHolidayWork,holidayDeclaration,stockMove} from "../supabase/functions/kitchen-api/tablet-suite.ts";
const staff="22222222-2222-4222-8222-222222222222",product="33333333-3333-4333-8333-333333333333",app="44444444-4444-4444-8444-444444444444",category="55555555-5555-4555-8555-555555555555",req="66666666-6666-4666-8666-666666666666";
test("validated config, mapped barcode uniqueness and quantity precision",()=>{
 assert.equal(extraConfig({pages:["Stocks"]}),null);assert.equal(extraConfig({stock_app:app,barcodes:[{code:"ABC",product_id:product},{code:"abc",product_id:product}]}),null);
 assert.deepEqual(extraConfig({stock_app:app,report_periods:["day","week","month"]}).report_periods,["day","week","month"]);
 assert.equal(stockInput({request_id:req,product_id:product,quantity:0}),null);assert.equal(stockInput({request_id:req,product_id:product,quantity:1.1234}),null);
 assert.equal(stockInput({request_id:req,product_id:product,quantity:1.125}).quantity,1.125);
});
test("working hours subtract all-day and partial absence; retain other staff; holiday remains closed",()=>{
 const r=[{id:"a",weekly_work_slots:[{day:1,start:"07:30",end:"16:30"}]},{id:"b",weekly_work_slots:[{day:1,start:"08:30",end:"12:00"}]}];
 const e=[{personnel_id:"a",event_date:"2027-01-04",event_type:"absence",all_day:false,start_time:"07:00",end_time:"10:00"}];
 assert.deepEqual(effectiveDays(r,e,"2027-01-04",1,[]),[{day:"2027-01-04",holiday:false,start:510,end:990}]);
 e[0].all_day=true;assert.equal(effectiveDays(r,e,"2027-01-04",1,[])[0].end,720);
 assert.equal(effectiveDays(r,e,"2027-01-04",1,[["2027-01-04","2027-01-05"]])[0].start,null);
});
test("PDF reports use closed calendar days/weeks/months and valid xref",()=>{
 assert.deepEqual(periodBounds("week","2027-01-04"),{start:"2026-12-28",end:"2027-01-04",end_date:"2027-01-03"});
 assert.deepEqual(periodBounds("month","2027-01-01"),{start:"2026-12-01",end:"2027-01-01",end_date:"2026-12-31"});
 const pdf=Buffer.from(makePdf(Array(90).fill("Températures (°C) – réception")));
 const body=pdf.toString("ascii"),offset=Number(body.match(/startxref\n(\d+)/)[1]);assert.equal(body.slice(offset,offset+4),"xref");assert.match(body,/\/Count 3/);
 const lines=body.slice(offset).split("\n"),count=Number(lines[1].split(" ")[1]);for(let i=1;i<count;i++){const pos=Number(lines[i+2].slice(0,10));assert.equal(body.slice(pos,pos+String(i).length+6),i+" 0 obj");}
});
test("holiday selection: exact dates, explicit empty declaration, no pending change affects approved hours",()=>{
 const now="2027-01-04",ranges=[["2027-02-06","2027-02-22"]];assert.deepEqual(holidayPeriod(ranges,now),ranges[0]);
 assert.deepEqual(holidayDays([],ranges[0]),[]);assert.equal(holidayDays([{day:"2027-02-30",start:0,end:90}],ranges[0]),null);
 const slots=[{day:"2027-02-10",start:450,end:990}];assert.deepEqual(holidayDays(slots,ranges[0]),slots);
 const day=[{day:"2027-02-10",holiday:true,start:null,end:null}],row={period_start:ranges[0][0],period_end:ranges[0][1],work_days:slots,status:"pending"};
 assert.deepEqual(overlayHolidayWork(day,[row],ranges),day);
 row.status="approved";row.change_days=[{day:"2027-02-10",start:600,end:660}];assert.equal(overlayHolidayWork(day,[row],ranges)[0].start,450);
 row.work_days=row.change_days;assert.equal(overlayHolidayWork(day,[row],ranges)[0].start,600);
});
function mock(rows,rpc){
 class Q{constructor(t){this.t=t;this.f=[];this.one=false;this.patch=null;this.inserted=null;}
 select(){return this;}eq(k,v){this.f.push(r=>r[k]===v);return this;}in(k,v){this.f.push(r=>v.includes(r[k]));return this;}gt(k,v){this.f.push(r=>r[k]>v);return this;}order(){return this;}maybeSingle(){this.one=true;return this;}single(){this.one=true;return this;}update(v){this.patch=v;return this;}insert(v){this.inserted=v;return this;}
 then(resolve,reject){try{let result=rows[this.t].filter(r=>this.f.every(f=>f(r)));if(this.patch)result.forEach(r=>Object.assign(r,this.patch));if(this.inserted){rows[this.t].push(this.inserted);result=[this.inserted];}resolve({data:this.one?result[0]??null:result,error:null});}catch(e){reject(e);}}}
 return {from:t=>new Q(t),rpc};
}
const response=(body,status=200)=>Response.json(body,{status});
test("holiday declaration without PIN is limited to paired configured tablet; approved records locked, request stored separately",async()=>{
 const today=new Date(),date=n=>new Date(today.getTime()+n*86400000).toISOString().slice(0,10),range=[date(5),date(10)],rows={kitchen_staff:[{id:staff,active:true,personnel_id:staff}],college_personnel:[{id:staff,archived:false}],kitchen_holiday_work:[]},c=mock(rows);
 const x={staff_id:staff,period_start:range[0],period_end:range[1],operation:"submit",revision:0,work_days:[{day:range[0],start:450,end:990}]},device={display_settings:{suite:{pages:["Planning"]}}};
 assert.equal((await holidayDeclaration(c,x,{},[range],response)).status,403);
 assert.equal((await holidayDeclaration(c,x,device,[range],response)).status,201);const record=rows.kitchen_holiday_work[0];assert.equal(record.status,"pending");
 record.status="approved";record.revision=2;record.change_days=null;
 assert.equal((await holidayDeclaration(c,{...x,revision:2},device,[range],response)).status,409);
 assert.equal((await holidayDeclaration(c,{...x,revision:2,operation:"request-change",work_days:[]},device,[range],response)).status,201);
 assert.equal(record.status,"approved");assert.equal(record.work_days.length,1);assert.deepEqual(record.change_days,[]);
 assert.equal((await holidayDeclaration(c,{...x,revision:3,operation:"request-change"},device,[range],response)).status,409);
});
test("stock event only once, unauthorized and excessive quantity rejected, replay wrong actor refused",async()=>{
 const token="a".repeat(64),hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("hex");
 const rows={kitchen_tablet_settings:[{id:1,session_hash:hash,session_expires_at:new Date(Date.now()+3600000).toISOString(),display_settings:{suite:{pages:["Stocks"],stock_app:app,stock_write:true}}}],applications:[{id:app,active:true,code:"food",name:"Food",category_id:category}],categories:[{id:category,active:true,code:"alimentaire",app_mode:"sortie"}],application_products:[{application_id:app,product_id:product,active:true}],products:[{id:product,category_id:category,active:true,initial_stock:20,code:"P001",name:"Riz",unit:"kg"}],stock_balances:[{product_id:product,quantity:20}],stock_events:[],stock_event_items:[]};
 let calls=0;const c=mock(rows,async(name,p)=>{assert.equal(name,"record_stock_event");calls++;rows.stock_events.push({id:"event",client_event_id:p.p_client_event_id,application_id:p.p_application_id,event_type:p.p_event_type,note:p.p_note});rows.stock_event_items.push({event_id:"event",...p.p_items[0]});return {data:"event"};});
 const x={device_token:token,request_id:req,product_id:product,quantity:2},u={scope:"staff",id:staff};
 assert.equal((await stockMove(c,{scope:"viewer"},x,response)).status,403);assert.equal((await stockMove(c,u,{...x,quantity:21},response)).status,409);
 assert.equal((await stockMove(c,u,x,response)).status,201);assert.equal((await stockMove(c,u,x,response)).status,200);assert.equal(calls,1);
 assert.equal((await stockMove(c,{...u,id:"other"},x,response)).status,409);assert.equal(calls,1);
});
