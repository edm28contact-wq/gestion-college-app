import test from "node:test";
import assert from "node:assert/strict";
import {handleTablet,staffPowerSchedule,tabletLayout,datedStaffPlan,ZONE_C_VACATIONS,vacationRanges,tabletSuite,DEFAULT_SUITE} from "../supabase/functions/kitchen-api/tablet-api.ts";
function harness(){
 const row={id:1,alarm_enabled:true,pair_hash:null,pair_expires_at:null,session_hash:null,session_expires_at:null,display_settings:{mode:"swipe",page:"A",cycle_seconds:30,show_empty:true,history:true,brightness:0,volume:0,orientation:"auto"},settings_revision:0,refresh_revision:0,last_seen_at:null,reported_status:null,power_mode:"on",power_revision:0,power_until:0,alarm_test_revision:0,alarm_test_until:null,remote_revision:0,remote_command:null,vacation_overrides:null,power_schedule:[0,1,2,3,4].map(day=>({day,start:450,end:990}))};
 const fixture={kitchen_pms_plan:[{code:"delivery",title:"Réceptions",category:"Contrôles",applicable:"yes",frequency:"Chaque livraison"}],kitchen_cold_rooms:[{id:"11111111-1111-1111-1111-111111111111",label:"Froid A",archived_at:null,deleted_at:null}],kitchen_staff:[{id:"agent1",name:"Test",active:true,personnel_id:"agent1"}],kitchen_task_checks:[],college_personnel:[{id:"agent1",archived:false,weekly_work_slots:[{day:1,start:"10:30",end:"11:50"},{day:1,start:"12:20",end:"16:00"}]}],kitchen_tablet_settings:[row],kitchen_meater_settings:[{id:1,vault_secret_id:"secret",last_ok_at:new Date().toISOString(),last_error:null}],kitchen_meater_probes:[{slot:1,label:"A1",present:true,internal_c:65.1}],kitchen_meater_paths:[{id:"old",slot:1,status:"target",finished_at:new Date(Date.now()-200000).toISOString(),reached_c:65},{id:"current",slot:1,status:"target",finished_at:new Date().toISOString(),reached_c:65.2}]};
 class Query {
  constructor(table){this.table=table;this.filters=[];this.changes=null;this.fields=null;this.one=false;}
  select(fields){this.fields=fields.split(",");return this;}
  update(changes){this.changes=changes;return this;}
  eq(key,value){this.filters.push(r=>r[key]===value);return this;}
  is(key,value){this.filters.push(r=>r[key]===value);return this;}
  in(key,values){this.filters.push(r=>values.includes(r[key]));return this;}
  gt(key,value){this.filters.push(r=>r[key]!=null&&r[key]>value);return this;}
  gte(key,value){this.filters.push(r=>r[key]!=null&&r[key]>=value);return this;}
  not(key,_op,value){this.filters.push(r=>r[key]!==value);return this;}
  order(){return this;}limit(){return this;}
  single(){this.one=true;return this;}maybeSingle(){this.one=true;return this;}
  then(resolve,reject){try{let rows=fixture[this.table].filter(r=>this.filters.every(f=>f(r)));
    if(this.changes)for(const r of rows)Object.assign(r,this.changes);
    rows=rows.map(r=>Object.fromEntries(this.fields.map(k=>[k,r[k]])));
    resolve({error:null,data:this.one?rows[0]??null:rows});}catch(e){reject(e);}}
 }
 const deps={pmsSpecs:{delivery:{fields:[{key:"lot",type:"text",label:"Lot"}]}},answer:(data,status=200)=>Response.json(data,{status}),user:async(_c,req)=>req.headers.get("x-admin-session")==="admin"?{scope:"admin"}:{scope:"viewer"},goveeLive:async()=>({now:new Date().toISOString(),rooms:[{id:"x",label:"Froid",min_c:0,max_c:3,sensor:{status:"online",temperature_c:4,checked_at:new Date().toISOString(),fresh:true,last_temperature_c:99}}]})};
 const rpcCalls=[];
 const call=async(action,token="",body,query="")=>{const response=await handleTablet({from:table=>new Query(table),rpc:async(name,params)=>{rpcCalls.push({name,params});if(name==="kitchen_meater_path_start_manual")return {data:params.p_slot===1?{id:"manual-test",slot:1,status:"running",deadline_at:new Date(Date.now()+3600000).toISOString()}: {error:"Sonde non associée",code:404}};if(name==="kitchen_task_calendar")return {data:[{id:"t1",label:"Nettoyage",scheduled:true},{id:"t2",label:"Non prévue",scheduled:false}]};return {data:{period:params.p_period,offset:params.p_offset,meater:[],govee:[]}};}},new Request("https://example.test"+query,{method:body?"POST":"GET",headers:{"x-admin-session":token},body:body?JSON.stringify(body):undefined}),action,deps);return {status:response.status,data:await response.json()};};
 return {call,row,rpcCalls,fixture};
}
test("jumelage à usage unique, accès limité, réglage distant et révocation",async()=>{
 const {call,row}=harness();
 assert.equal((await call("tablet-admin")).status,403);
 assert.equal((await call("tablet-admin","viewer",{operation:"alarm",enabled:false})).status,403);
 assert.equal((await call("tablet-state")).status,401);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 assert.match(issued.data.code,/^[A-F0-9]{12}$/);
 assert.notEqual(row.pair_hash,issued.data.code);
 const paired=await call("tablet-pair","",{code:issued.data.code});
 assert.match(paired.data.token,/^[a-f0-9]{64}$/);
 assert.notEqual(row.session_hash,paired.data.token);
 assert.equal((await call("tablet-pair","",{code:issued.data.code})).status,401);
 const token=paired.data.token;
 const state=await call("tablet-state",token);
 assert.equal(state.status,200);assert.equal(state.data.alarm_enabled,true);
 assert.deepEqual(state.data.events.map(e=>e.id),["current"]);
 assert.equal((await call("tablet-admin",token,{operation:"alarm",enabled:false})).status,403);
 assert.equal((await call("tablet-state",token,{foo:"x"})).status,403);
 assert.equal((await call("tablet-admin","admin",{operation:"alarm",enabled:false})).data.alarm_enabled,false);
 assert.equal((await call("tablet-state",token)).data.alarm_enabled,false);
 const g=await call("tablet-govee",token);assert.equal(g.data.rooms[0].sensor.temperature_c,4);assert.equal(g.data.rooms[0].sensor.last_temperature_c,undefined);
 await call("tablet-admin","admin",{operation:"revoke"});
 assert.equal((await call("tablet-state",token)).status,401);
});
test("code périmé, invalide et accès par mauvais jeton sont refusés",async()=>{
 const {call,row}=harness();
 const {data}=await call("tablet-admin","admin",{operation:"pair"});
 row.pair_expires_at=new Date(Date.now()-1000).toISOString();
 assert.equal((await call("tablet-pair","",{code:data.code})).status,401);
 assert.equal((await call("tablet-pair","",{code:"wrong"})).status,401);
 assert.equal((await call("tablet-state","a".repeat(64))).status,401);
});

test("history is read-only, scoped to a paired tablet and bounded by calendar period",async()=>{
 const {call,rpcCalls}=harness();
 assert.equal((await call("tablet-history","",undefined,"?period=day&offset=0")).status,401);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 for(const [period,offset] of [["day",365],["week",52],["month",12]]){
  const res=await call("tablet-history",token,undefined,"?period="+period+"&offset="+offset);
  assert.equal(res.status,200);assert.equal(res.data.period,period);assert.equal(res.data.offset,offset);
 }
 for(const query of ["?period=year&offset=0","?period=day&offset=-1","?period=week&offset=53","?period=month&offset=13","?period=day&offset=1.5","?period=day&offset=01"]){
  assert.equal((await call("tablet-history",token,undefined,query)).status,400);
 }
 assert.equal(rpcCalls.length,3);
 assert.equal((await call("tablet-history",token,{period:"day"})).status,403);
 await call("tablet-admin","admin",{operation:"revoke"});
 assert.equal((await call("tablet-history",token,undefined,"?period=day&offset=0")).status,401);
 assert.equal(rpcCalls.length,3);
});

test("remote management: only an admin can change settings; authenticated tablet reports receipt and refresh",async()=>{
 const {call,row}=harness();
 const initial=(await call("tablet-admin","admin")).data;
 const display={...initial.display,mode:"fixed",page:"Govee",brightness:75,volume:50,orientation:"landscape",history:false};
 assert.equal((await call("tablet-admin","viewer",{operation:"display",display,revision:0})).status,403);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display:{...display,brightness:1},revision:0})).status,400);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display: {...display,mode:"unlock"},revision:0})).status,400);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display,revision:0})).data.settings_revision,1);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display,revision:0})).status,409);
 assert.equal((await call("tablet-admin","admin",{operation:"refresh",revision:0})).status,409);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const state=await call("tablet-state",token);
 assert.deepEqual(state.data.display,display);assert.ok(row.last_seen_at);
 assert.equal((await call("tablet-admin",token,{operation:"refresh",revision:0})).status,403);
 assert.equal((await call("tablet-admin","admin",{operation:"refresh",revision:0})).data.refresh_revision,1);
 const report="?v=1.5&p=Govee&k=locked&m=live&g=live&sr=1&rr=1&res=ok";
 assert.equal((await call("tablet-state",token,undefined,report)).status,200);
 const diagnostic=(await call("tablet-admin","admin")).data.diagnostic;
 assert.equal(diagnostic.page,"Govee");assert.equal(diagnostic.kiosk,"locked");assert.equal(diagnostic.refresh_ack,1);
 assert.equal((await call("tablet-state",token,undefined,report.replace("sr=1","sr=2"))).status,400);
 assert.equal((await call("tablet-state",token,undefined,report.replace("k=locked","k=unlock"))).status,400);
 assert.equal((await call("tablet-state",token,undefined,report.replace("rr=1&res=ok","rr=0&res=idle"))).status,200);
 assert.equal(row.reported_status.refresh_ack,1);
 assert.equal(row.alarm_enabled,true);
 await call("tablet-admin","admin",{operation:"revoke"});
 assert.equal(row.reported_status,null);assert.equal((await call("tablet-state",token,undefined,report)).status,401);
});

test("screen schedule: admin-only, revisions, staff-derived hours, fail safe, limited telemetry",async()=>{
 const {call,row,fixture}=harness();
 const initial=(await call("tablet-admin","admin")).data.power;
 assert.equal(initial.mode,"on");
 assert.equal(initial.manual_schedule.length,5);
 assert.deepEqual(initial.staff_schedule,[{day:0,start:630,end:960}]);
 const schedule=initial.manual_schedule,body={operation:"power",mode:"schedule",schedule,revision:0};
 assert.equal((await call("tablet-admin","viewer",body)).status,403);
 assert.equal((await call("tablet-admin","admin",{...body,schedule:[]})).status,400);
 assert.equal((await call("tablet-admin","admin",{...body,schedule:[{day:0,start:900,end:450}]})).status,400);
 assert.equal((await call("tablet-admin","admin",{...body,schedule:[schedule[0],schedule[0]]})).status,400);
 assert.equal((await call("tablet-admin","admin",body)).status,200);
 assert.equal((await call("tablet-admin","admin",body)).status,409);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 assert.equal((await call("tablet-admin",token,{...body,mode:"on",revision:1})).status,403);
 const status="?v=1.6&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=1&ps=on";
 const p=(await call("tablet-state",token,undefined,status)).data.power;
 assert.deepEqual(p,{mode:"schedule",revision:1,until:0,schedule});
 assert.equal(row.reported_status.power_revision,1);
 assert.equal((await call("tablet-state",token,undefined,status.replace("pr=1","pr=2"))).status,400);
 assert.equal((await call("tablet-state",token,undefined,status.replace("ps=on","ps=unlock"))).status,400);
 assert.equal((await call("tablet-admin","admin",{...body,mode:"staff",revision:1})).status,200);
 let response=(await call("tablet-state",token)).data.power;
 assert.deepEqual(response.schedule,[{day:0,start:630,end:960}]);
 fixture.college_personnel[0].weekly_work_slots=[{day:3,start:"07:30",end:"15:00"}];
 response=(await call("tablet-state",token)).data.power;
 assert.deepEqual(response.schedule,[{day:2,start:450,end:900}]);
 fixture.college_personnel[0].weekly_work_slots=[];
 response=(await call("tablet-state",token)).data.power;
 assert.deepEqual(response.schedule,[]);assert.equal(response.mode,"staff");
 assert.equal((await call("tablet-admin","admin",{...body,mode:"standby",revision:2,minutes:1})).status,400);
 const off=(await call("tablet-admin","admin",{...body,mode:"standby",revision:2,minutes:15})).data.power;
 assert.equal(off.mode,"standby");assert.ok(off.until>Date.now()+14*60000);
 const on=(await call("tablet-admin","admin",{...body,mode:"on",revision:3})).data.power;
 assert.equal(on.mode,"on");assert.equal(on.until,0);
 assert.equal(row.alarm_enabled,true);
 assert.equal((await call("tablet-state",token)).status,200);
});
test("staff aggregation spans multiple people, gaps and weekdays without disclosing identity",()=>{
 assert.deepEqual(staffPowerSchedule([{weekly_work_slots:[{day:1,start:"09:00",end:"11:00"},{day:5,start:"08:00",end:"12:00"}]},{weekly_work_slots:[{day:1,start:"12:30",end:"16:15"}]}]),[{day:0,start:540,end:975},{day:4,start:480,end:720}]);
 assert.deepEqual(staffPowerSchedule([{weekly_work_slots:[{day:0,start:"09:00",end:"11:00"}]}]),[]);
 assert.deepEqual(staffPowerSchedule([{weekly_work_slots:[{day:1,start:"09:00",end:"08:00"}]}]),[]);
});

test("custom tile layout: unique bounded slots, stable room IDs, no hidden fixed page; old settings preserve layout",async()=>{
 const {call,row}=harness();
 const initial=(await call("tablet-admin","admin")).data;
 const room="11111111-1111-1111-1111-111111111111",layout={meater:{A:[1,2,3,4,5,6],B:[7,8],C:[]},govee:[room]};
 const display={...initial.display,layout};
 assert.deepEqual(initial.catalog.govee,[{id:room,label:"Froid A"}]);
 assert.deepEqual(tabletLayout(layout),layout);
 assert.equal(tabletLayout({meater:{A:[1,2,3,4,5,6,7],B:[],C:[]},govee:null}),null);
 assert.equal(tabletLayout({meater:{A:[1],B:[1],C:[]},govee:null}),null);
 assert.equal(tabletLayout({meater:{A:[],B:[],C:[]},govee:[]}),null);
 assert.equal(tabletLayout({meater:{A:[1],B:[],C:[]},govee:[room,room]}),null);
 assert.equal((await call("tablet-admin","viewer",{operation:"display",display,revision:0})).status,403);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display:{...display,mode:"fixed",page:"C"},revision:0})).status,400);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display,revision:0})).status,200);
 assert.deepEqual(row.display_settings.layout,layout);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display:{...initial.display,brightness:50},revision:1})).status,200);
 assert.deepEqual(row.display_settings.layout,layout);
 assert.equal((await call("tablet-admin","admin",{operation:"display",display:{...initial.display,layout:null},revision:2})).status,200);
 assert.equal(row.display_settings.layout,undefined);
});
test("manual power and sound tests require fresh 1.7 administrator-authorized contact and expire",async()=>{
 const {call,row}=harness();
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const report="?v=1.7&p=A&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=0&ps=on&ar=0&ats=idle";
 const test={operation:"test-alarm",revision:0};
 assert.equal((await call("tablet-admin","admin",test)).status,409);
 assert.equal((await call("tablet-state",token,undefined,report)).status,200);
 assert.equal((await call("tablet-admin",token,test)).status,403);
 assert.equal((await call("tablet-admin","admin",test)).status,200);
 assert.equal(row.alarm_test_revision,1);assert.ok(Date.parse(row.alarm_test_until)>Date.now());
 assert.equal((await call("tablet-admin","admin",test)).status,409);
 let res=await call("tablet-state",token,undefined,report);
 assert.equal(res.data.alarm_test.revision,1);
 assert.equal((await call("tablet-state",token,undefined,report.replace("ar=0&ats=idle","ar=2&ats=ok"))).status,400);
 assert.equal((await call("tablet-state",token,undefined,report.replace("ar=0&ats=idle","ar=1&ats=ok"))).status,200);
 assert.equal(row.reported_status.alarm_test_ack,1);
 const schedule=row.power_schedule,body={operation:"power-test",mode:"standby",minutes:2,schedule,revision:0};
 assert.equal((await call("tablet-admin",token,body)).status,403);
 assert.equal((await call("tablet-admin","admin",{...body,minutes:1})).status,400);
 assert.equal((await call("tablet-admin","admin",body)).status,200);
 assert.ok(row.power_until>Date.now()+110000);
 assert.equal(row.alarm_enabled,true);
 await call("tablet-admin","admin",{operation:"revoke"});
 assert.equal(row.alarm_test_until,null);
});

test("Zone C calendar skips holidays, Wednesdays, and handles Paris DST",()=>{
 const slots=[0,1,3,4].map(day=>({day,start:630,end:960}));
 const plan=datedStaffPlan(slots,ZONE_C_VACATIONS,Date.parse("2026-12-25T10:00:00Z"));
 assert.equal(new Date(plan.windows[0][0]).toISOString(),"2027-01-04T09:30:00.000Z");
 assert.ok(!plan.windows.some(w=>new Date(w[0]).toISOString().startsWith("2027-02-08")));
 assert.ok(!plan.windows.some(w=>new Date(w[0]).toISOString().startsWith("2027-01-06")));
 assert.ok(plan.windows.some(w=>new Date(w[0]).toISOString()==="2027-03-29T08:30:00.000Z"));
 assert.equal(vacationRanges([["2027-02-30","2027-03-02"]]),null);
 const missing=Date.parse("2027-01-03T23:15:00Z");assert.ok(datedStaffPlan([],ZONE_C_VACATIONS,missing).valid_until<=missing);
});
test("maintenance and history commands are admin-only and require fresh 1.8 telemetry",async()=>{
 const {call,row}=harness();
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const cmd={operation:"command",revision:0,command:"maintenance30"};
 assert.equal((await call("tablet-admin","admin",cmd)).status,409);
 const report="?v=1.8&p=Tasks&k=locked&m=live&g=live&sr=0&rr=0&res=idle&pr=0&ps=on&ar=0&ats=idle&cr=0&cs=idle";
 assert.equal((await call("tablet-state",token,undefined,report)).status,200);
 assert.equal((await call("tablet-admin","viewer",cmd)).status,403);
 assert.equal((await call("tablet-admin","admin",cmd)).status,200);
 const next=await call("tablet-state",token,undefined,report);
 assert.equal(next.data.command.kind,"maintenance30");assert.equal(next.data.command.revision,1);
 assert.equal((await call("tablet-admin","admin",cmd)).status,409);
 assert.equal((await call("tablet-admin","admin",{operation:"vacations",revision:0,ranges:[["2027-01-04","2027-01-05"]]})).status,200);
 assert.deepEqual(row.vacation_overrides,[["2027-01-04","2027-01-05"]]);
});

test("2.0 telemetry is accepted with Tasks page",async()=>{
 const {call,row}=harness();
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const report="?v=2.0&p=Tasks&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=0&ps=on&ar=0&ats=idle&cr=0&cs=idle";
 const result=await call("tablet-state",token,undefined,report);
 assert.equal(result.status,200);assert.equal(row.reported_status.version,"2.0");
});
test("2.1 telemetry is accepted with Tasks page",async()=>{
 const {call,row}=harness();
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const report="?v=2.1&p=Tasks&k=locked&m=live&g=waiting&sr=0&rr=0&res=idle&pr=0&ps=on&ar=0&ats=idle&cr=0&cs=idle";
 const result=await call("tablet-state",token,undefined,report);
 assert.equal(result.status,200);assert.equal(row.reported_status.version,"2.1");
});
test("task page only exposes scheduled tasks to an authenticated paired tablet",async()=>{
 const {call,row}=harness();
 assert.equal((await call("tablet-tasks")).status,401);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 const list=await call("tablet-tasks",token);
 assert.equal(list.status,200);assert.deepEqual(list.data.tasks.map(t=>t.id),["t1"]);
 assert.equal((await call("tablet-tasks",token,{photo_jpeg:"fake"})).status,403);
 row.display_settings.tasks_enabled=false;
 assert.equal((await call("tablet-tasks",token)).status,403);
});

test("manual start is scoped to a paired tablet, exact slot payload and current session hash",async()=>{
 const {call,row,rpcCalls}=harness();
 assert.equal((await call("tablet-reheat-start","",{slot:1})).status,401);
 const issued=await call("tablet-admin","admin",{operation:"pair"});
 const token=(await call("tablet-pair","",{code:issued.data.code})).data.token;
 for(const body of [{slot:0},{slot:13},{slot:"1"},{slot:1,deadline_at:"fake"},{slot:1,actor:"admin"}]){
   assert.equal((await call("tablet-reheat-start",token,body)).status,400);
 }
 assert.equal((await call("tablet-reheat-start",token)).status,403);
 assert.equal(rpcCalls.length,0);
 const start=await call("tablet-reheat-start",token,{slot:1});
 assert.equal(start.status,200);assert.equal(start.data.status,"running");
 assert.deepEqual(rpcCalls[0],{name:"kitchen_meater_path_start_manual",params:{p_slot:1,p_actor:"tablet-meater",p_session_hash:row.session_hash}});
 assert.equal((await call("tablet-reheat-start",token,{slot:12})).status,404);
 await call("tablet-admin","admin",{operation:"revoke"});
 assert.equal((await call("tablet-reheat-start",token,{slot:1})).status,401);
 assert.equal(rpcCalls.length,2);
});

test("2.2 suite is admin-only, bounded and revisioned; legacy display changes preserve configuration",async()=>{
 const {call,row}=harness();
 const suite={...DEFAULT_SUITE,pages:["Menu","A","Tasks","Planning","Reception","PMS"],start:"Menu",photo_seconds:5,clean_seconds:30,menus:[{day:"2099-01-03",menu:"Menu de test",notes:""}]};
 assert.equal(tabletSuite({...suite,photo_seconds:11}),null);
 assert.equal(tabletSuite({...suite,pages:["A","A"]}),null);
 assert.equal(tabletSuite({...suite,menus:[...suite.menus,...suite.menus]}),null);
 assert.equal((await call("tablet-admin","viewer",{operation:"suite",revision:0,suite})).status,403);
 assert.equal((await call("tablet-admin","admin",{operation:"suite",revision:0,suite})).status,200);
 assert.equal((await call("tablet-admin","admin",{operation:"suite",revision:0,suite})).status,409);
 const {suite:_ignored,...display}=row.display_settings;
 assert.equal((await call("tablet-admin","admin",{operation:"display",revision:1,display:{...display,volume:70}})).status,200);
 assert.deepEqual(row.display_settings.suite,suite);
 const token=(await call("tablet-pair","",{code:(await call("tablet-admin","admin",{operation:"pair"})).data.code})).data.token;
 assert.equal((await call("tablet-overview","")).status,401);
 let result=await call("tablet-overview",token);
 assert.equal(result.status,200);assert.equal(result.data.menus[0].menu,"Menu de test");assert.equal(result.data.plan[0].code,"delivery");assert.deepEqual(Object.keys(result.data.staff[0]).sort(),["id","name"]);
 const q="?v=2.2&p=Menu&k=locked&m=live&g=live&sr=2&rr=0&res=idle&pr=-1&ps=on&ar=0&ats=idle&cr=0&cs=idle&bat=42&plug=yes&ca=2&pending=1";
 assert.equal((await call("tablet-state",token,undefined,q)).status,200);
 assert.equal(row.reported_status.battery,42);assert.equal(row.reported_status.photo_pending,true);
 assert.equal((await call("tablet-state",token,undefined,q.replace("bat=42","bat=101"))).status,400);
 await call("tablet-admin","admin",{operation:"suite",revision:2,suite:DEFAULT_SUITE});
 assert.equal((await call("tablet-overview",token)).status,403);
});
test("2.3 two paired tablets have independent alarms, revisions and revoke",async()=>{
 const {call,row,fixture}=harness();fixture.kitchen_tablet_settings.push({...structuredClone(row),id:2,device_name:"Cuisine 2"});
 const one=(await call("tablet-admin","admin",{operation:"pair"})).data;
 const two=(await call("tablet-admin","admin",{operation:"pair"},"?device=2")).data;
 const t1=(await call("tablet-pair","",{code:one.code})).data.token,t2=(await call("tablet-pair","",{code:two.code})).data.token;
 assert.notEqual(t1,t2);
 await call("tablet-admin","admin",{operation:"alarm",enabled:false},"?device=2");
 assert.equal((await call("tablet-state",t1)).data.alarm_enabled,true);
 assert.equal((await call("tablet-state",t2)).data.alarm_enabled,false);
 await call("tablet-admin","admin",{operation:"revoke"},"?device=2");
 assert.equal((await call("tablet-state",t2)).status,401);assert.equal((await call("tablet-state",t1)).status,200);
});
