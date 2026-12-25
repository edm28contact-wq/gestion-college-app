const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=path.resolve(__dirname,'../cuisine/tablette');
const html=fs.readFileSync(path.join(src,'index.html'),'utf8');
const core=fs.readFileSync(path.join(src,'core.js'),'utf8');
const app=fs.readFileSync(path.resolve(__dirname,'../android-kiosk/app-native.js'),'utf8');
const IDS=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
const TOKEN='a'.repeat(64), TOKEN_KEY='chambertin_tablet_token_v1', SEEN_KEY='chambertin_tablet_alarm_seen_v1';
const BASE=Date.parse('2026-12-25T10:00:00Z');
const flush=()=>new Promise(r=>setImmediate(r));
function make(options={}){
 let now=BASE,seq=0,alarms=0,paused=0,playing=false,disposed=false,power=null,deviceMode="locked";
 const storage=options.storage||{}, requests=[], pending=[], els={}, handlers={}, windows={}, timers=new Map();
 if(options.paired)storage[TOKEN_KEY]=TOKEN;
 const applied=[];const config={remote:false,revision:0,refreshRevision:0,refreshAck:0,refreshResult:"idle",display:{mode:"swipe",page:"A",cycle_seconds:30,show_empty:true,history:true,brightness:0,volume:0,orientation:"auto"},enabled:true,cloudError:false,events:[],stateError:null,goveeError:null,historyError:null,
  pairStatus:200,hold:{},temp:20,stale:false,goveeStale:false,probes:8,goveeTemp:2,malformed:null};
 const makeEl=id=>{assert.ok(IDS.includes(id), 'ID missing from actual APK HTML: '+id);
   let hidden=/<[^>]*\bid="[^"]+"[^>]*\bhidden(?=[\s>])/.test(html.match(new RegExp('<[^>]*\\bid="'+id+'"[^>]*>'))?.[0]||'');
   return {id,hidden,disabled:id==='pairButton',textContent:'',value:'',className:'',innerHTML:'',dataset:{},lastElementChild:{textContent:''},classList:{toggle(){}},querySelectorAll(){return[]},setAttribute(){},removeAttribute(){},addEventListener(e,fn){handlers[id+':'+e]=fn;},pause(){paused++;playing=false;},play(){if(!this.muted){alarms++;playing=true;}return Promise.resolve();},muted:false};
 };
 const get=id=>els[id]||(els[id]=makeEl(id));
 const clock=class extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}};
 const doc={getElementById:get,hidden:false,addEventListener(e,fn){handlers['doc:'+e]=fn;}};
 const state=()=>({...config.command?{command:config.command}:{},...config.alarmTest?{alarm_test:config.alarmTest}:{},...config.remote?{display:config.display,settings_revision:config.revision,refresh_revision:config.refreshRevision,refresh_ack:config.refreshAck,refresh_result:config.refreshResult}:{},now:new Date(now).toISOString(),last_ok_at:new Date(now).toISOString(),cloud_error:config.cloudError,alarm_enabled:config.enabled,target_c:65,events:config.events,
  probes:Array.from({length:config.probes},(_,i)=>({slot:i+1,label:'TEST MEATER '+(i+1),present:true,internal_c:i===0?config.temp:20+i,ambient_c:70,measured_at:new Date(now-(config.stale?31000:0)).toISOString()}))});
 const govee=()=>({now:new Date(now).toISOString(),rooms:Array.from({length:4},(_,i)=>({id:"11111111-1111-1111-1111-11111111111"+(i+1),label:'TEST GOVEE '+(i+1),min_c:i===1?-20:0,max_c:i===1?-15:3,sensor:{status:'online',fresh:!config.goveeStale,temperature_c:i===1?-18:config.goveeTemp,checked_at:new Date(now-(config.goveeStale?140000:0)).toISOString()}}))});
 function history(body){let q=new URLSearchParams(body);return {period:q.get('period'),offset:Number(q.get('offset')),start_date:'2026-12-01',end_date:'2026-12-31',
  meater:Array.from({length:8},(_,i)=>({slot:i+1,label:'TEST MEATER '+(i+1),readings:i===4?0:3,min_c:i===4?null:0,mean_c:i===4?null:32,max_c:i===4?null:65,targets:i===4?0:1,expired:0})),
  govee:Array.from({length:4},(_,i)=>({room_id:'11111111-1111-1111-1111-11111111111'+(i+1),label:'TEST GOVEE '+(i+1),readings:12,min_c:-2,mean_c:1,max_c:4,alerts:1}))};}
 function setTimer(fn,delay,repeat){let id=++seq;timers.set(id,{fn,at:now+delay,delay,repeat});return id;}
 function response(req,override){let {id,action,body}=req;
  let status=200,data;
  if(override){status=override.status??200;data=override.data;}
  else if(action==='tablet-pair'){status=config.pairStatus;data=status===200?{token:TOKEN}:{error:'Code de jumelage invalide ou expiré'};}
  else if(action==='tablet-state'){status=config.stateError||200;data=status===200?state():{error:'Connexion MEATER indisponible'};}
  else if(action==='tablet-govee'){status=config.goveeError||200;data=status===200?govee():{error:'Connexion Govee indisponible'};}
  else if(action==='tablet-history'){status=config.historyError||200;data=status===200?history(body):{error:'Historique indisponible'};}
  else if(action==='tablet-tasks')data={day:"2026-12-25",tasks:[{id:"11111111-1111-1111-1111-111111111111",label:"Nettoyage",assigned_to:null}],checks:config.completed?[{task_id:"11111111-1111-1111-1111-111111111111",performed_at:new Date(now).toISOString(),performed_by:"22222222-2222-2222-2222-222222222222"}]:[],staff:[{id:"22222222-2222-2222-2222-222222222222",name:"Agent test"}]};
  else if(action==="login"){status=config.loginError||200;data=status===200?{token:"staff.test"}:{error:"PIN incorrect"};}
  else if(action==="task-check"){config.completed=true;data={check:{id:"test"}};}
  else assert.fail(action);
  const raw=config.malformed===action?'invalid JSON':JSON.stringify(data);
  ctx.ChambertinNativeResult(id,status,raw);
 }
 const ctx={document:doc,navigator:{},localStorage:{getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v,removeItem:k=>delete storage[k]},
   matchMedia:()=>({matches:false}),setTimeout:(fn,d)=>setTimer(fn,d,false),clearTimeout:id=>timers.delete(id),
   setInterval:(fn,d)=>setTimer(fn,d,true),clearInterval:id=>timers.delete(id),Date:clock,Number,JSON,Promise,console,addEventListener(e,fn){windows[e]=fn;},
   ChambertinNative:{powerStatus(){return (power?power.revision:-1)+":on";},applyPower(raw){power=JSON.parse(raw);return true;},clearPower(){power=null;},appVersion(){return options.modern?"1.8":"1.7";},deviceMode(){return deviceMode;},maintenance(kind){deviceMode=kind==="lock"?"locked":"maintenance";return true;},capturePhoto(){ctx.ChambertinPhotoResult("TESTJPEG","");},applyDisplay(brightness,volume,orientation){applied.push({brightness,volume,orientation});return true;},request(id,action,body,auth){assert.equal(auth,action==='tablet-pair'||action==='login'?'':action==='task-check'?'staff.test':TOKEN);let req={id,action,body,auth,at:now};requests.push(req);
    if(config.hold[action])pending.push(req);else response(req);}}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(core,ctx);vm.runInContext(app,ctx);
 const click=(id,evt='click',data={})=>{assert.ok(handlers[id+':'+evt],id+':'+evt+' handler');handlers[id+':'+evt](data);};
 async function advance(ms){let end=now+ms, budget=10000;
  for(;;){let next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;if(--budget<0)throw Error('timer runaway');
   let [id,t]=next;now=t.at;if(t.repeat){t.at+=t.delay;}else timers.delete(id);t.fn();await flush();
  }now=end;await flush();}
 function fireEvent(id,reached=65){config.events.push({id,reached_c:reached,finished_at:new Date(now).toISOString()});}
 function requestCount(action){return requests.filter(r=>r.action===action).length;}
 function respond(action,override){let n=pending.findIndex(r=>r.action===action);assert.notEqual(n,-1,'no pending '+action);response(pending.splice(n,1)[0],override);}
 return {get,click,config,applied,storage,advance,doc,handlers,windows,requests,pending,respond,requestCount,fireEvent,
 get alarms(){return alarms;},get playing(){return playing;},get paused(){return paused;},get now(){return now;},
 dispose(){disposed=true;timers.clear();}};
}
async function start(opts={paired:true}){let h=make(opts);await flush();return h;}
function cards(h){return (h.get('tiles').innerHTML.match(/<article\b/g)||[]).length;}
test('APK HTML IDs are unique, all local scripts/styles/audio present',()=>{
 assert.equal(IDS.length,new Set(IDS).size);
 for(const name of ['core.js','app.js','style.css','alarme.mp3','manifest.webmanifest','icon-192.png','icon-512.png'])assert.ok(fs.statSync(path.join(src,name)).size>0);
});
test('unpaired opens the local form; malformed code never reaches bridge; expired code retry; valid code saved',async()=>{
 const h=await start({paired:false});assert.equal(h.get('pairing').hidden,false);assert.equal(h.get('pairButton').disabled,false);
 h.get('pairCode').value='oops';h.click('pairForm','submit',{preventDefault(){}});await flush();assert.equal(h.requestCount('tablet-pair'),0);assert.match(h.get('pairStatus').textContent,/invalide/);
 h.config.pairStatus=401;h.get('pairCode').value='ABCD-1234-56EF';h.click('pairForm','submit',{preventDefault(){}});await flush();assert.equal(h.requestCount('tablet-pair'),1);assert.equal(h.storage[TOKEN_KEY],undefined);assert.equal(h.get('pairButton').disabled,false);
 h.config.pairStatus=200;h.click('pairForm','submit',{preventDefault(){}});await flush();assert.equal(h.storage[TOKEN_KEY],TOKEN);assert.equal(h.get('monitor').hidden,false);assert.equal(h.get('pairing').hidden,true);assert.equal(h.alarms,0);
});
test('paired start shows four per MEATER station, Govee temperatures and reverse/forward navigation',async()=>{
 const h=await start();assert.equal(cards(h),4);assert.match(h.get('tiles').innerHTML,/TEST MEATER 1/);assert.doesNotMatch(h.get('tiles').innerHTML,/TEST MEATER 5/);
 h.click('next');assert.equal(cards(h),4);assert.match(h.get('tiles').innerHTML,/TEST MEATER 5/);assert.doesNotMatch(h.get('tiles').innerHTML,/TEST MEATER 1/);
 h.click('next');assert.equal(cards(h),4);assert.match(h.get('tiles').innerHTML,/TEST GOVEE 2/);assert.match(h.get('tiles').innerHTML,/-18,0/);
 h.click('prev');assert.match(h.get('pageTitle').textContent,/Station B/);
 h.click('surface','touchstart',{touches:[{clientX:240,clientY:100,identifier:1}]});h.click('surface','touchend',{changedTouches:[{clientX:100,clientY:110,identifier:1}]});assert.match(h.get('pageTitle').textContent,/GOVEE/);
 h.click('surface','touchstart',{touches:[{clientX:100,clientY:100,identifier:1}]});h.click('surface','touchend',{changedTouches:[{clientX:240,clientY:105,identifier:1}]});assert.match(h.get('pageTitle').textContent,/Station B/);
});
test('real-time loop reads state every 5s after response, Govee 60s; zero and negative values stay valid',async()=>{
 const h=await start();assert.equal(h.requestCount('tablet-state'),1);assert.equal(h.requestCount('tablet-govee'),1);
 h.config.temp=0;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/0,0/);
 h.config.temp=43.7;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/43,7/);assert.equal(h.requestCount('tablet-state'),3);
 await h.advance(50000);assert.equal(h.requestCount('tablet-govee'),2);assert.equal(h.requestCount('tablet-state'),13);
});
test('below target, at target, duplicate, remotely muted, no replay after unmute; Govee never rings',async()=>{
 const h=await start();h.config.temp=64.99;h.fireEvent('subtarget',64.99);await h.advance(5000);assert.equal(h.alarms,0);
 h.config.temp=65;h.fireEvent('target',65);await h.advance(5000);assert.equal(h.alarms,1);assert.equal(h.playing,true);await h.advance(5000);assert.equal(h.alarms,1);
 h.config.enabled=false;h.fireEvent('mute-target',66);await h.advance(5000);assert.equal(h.alarms,1);assert.equal(h.playing,false);assert.equal(h.get('alarmState').textContent,'Sonnerie désactivée');
 h.config.enabled=true;await h.advance(5000);assert.equal(h.alarms,1);
 h.click('next');h.click('next');h.config.goveeTemp=50;await h.advance(35000);assert.match(h.get('tiles').innerHTML,/Hors seuil/);assert.equal(h.alarms,1);
});
test('alarm not triggered by historical data, removed probe, or background event; fires on later fresh event',async()=>{
 const h=await start();h.doc.hidden=true;h.handlers['doc:visibilitychange']();h.fireEvent('background',65);await h.advance(5000);assert.equal(h.alarms,0);
 h.doc.hidden=false;h.handlers['doc:visibilitychange']();await flush();assert.equal(h.alarms,0);
 h.config.probes=4;await h.advance(5000);h.click('next');assert.match(h.get('tiles').innerHTML,/Non associée|Sonde B1/);
 h.fireEvent('current',66);await h.advance(5000);assert.equal(h.alarms,1);
});
test('stale measurements and cloud errors are hidden, successful retry recovers',async()=>{
 const h=await start();h.config.stale=true;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/Valeur indisponible/);assert.doesNotMatch(h.get('tiles').innerHTML,/20,0/);
 h.config.stale=false;h.config.cloudError=true;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/Connexion MEATER indisponible/);
 h.config.cloudError=false;h.config.temp=24.2;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/24,2/);
 h.windows.offline();assert.match(h.get('tiles').innerHTML,/Valeur indisponible|Connexion MEATER indisponible/);h.windows.online();await flush();assert.match(h.get('tiles').innerHTML,/24,2/);
});
test('network state timeout, no stale reading, late response ignored, subsequent recovery',async()=>{
 const h=await start();h.config.hold['tablet-state']=true;await h.advance(5000);assert.equal(h.pending.length,1);
 await h.advance(25000);assert.match(h.get('connection').lastElementChild.textContent,/indisponible/);assert.doesNotMatch(h.get('tiles').innerHTML,/20,0/);
 h.respond('tablet-state');assert.doesNotMatch(h.get('tiles').innerHTML,/20,0/);
 h.config.hold['tablet-state']=false;h.config.temp=42.5;await h.advance(5000);assert.match(h.get('tiles').innerHTML,/42,5/);
});
test('history day/week/month per MEATER station and Govee, empty readings, previous/next, live alarm still on',async()=>{
 const h=await start();h.click('historyOpen');await flush();assert.match(h.get('historyCards').innerHTML,/TEST MEATER 1/);assert.match(h.get('historyCards').innerHTML,/Minimum/);
 h.click('historyWeek');await flush();assert.match(h.requests.at(-1).body,/period=week&offset=0/);
 h.click('historyPrev');await flush();assert.match(h.requests.at(-1).body,/period=week&offset=1/);
 h.click('historyNext');await flush();assert.equal(h.get('historyNext').disabled,true);
 h.click('historyMonth');await flush();assert.match(h.requests.at(-1).body,/period=month&offset=0/);assert.equal(h.alarms,0);
 h.fireEvent('history-target',65);await h.advance(5000);assert.equal(h.alarms,1);
 h.click('historyClose');h.click('next');h.click('historyOpen');await flush();assert.match(h.get('historyCards').innerHTML,/TEST MEATER 5/);assert.match(h.get('historyCards').innerHTML,/Aucun relevé enregistré/);assert.doesNotMatch(h.get('historyCards').innerHTML,/TEST MEATER 1/);
 h.click('historyClose');h.click('next');h.click('historyOpen');await flush();assert.match(h.get('historyCards').innerHTML,/TEST GOVEE 1/);assert.match(h.get('historyCards').innerHTML,/1 hors seuil/);assert.equal(h.alarms,1);
});
test('history rapid switching queues latest only, hides late results, handles retry',async()=>{
 const h=await start();h.config.hold['tablet-history']=true;h.click('historyOpen');h.click('historyWeek');h.click('historyMonth');assert.equal(h.requestCount('tablet-history'),1);
 h.config.hold['tablet-history']=false;h.respond('tablet-history');await flush();assert.equal(h.requestCount('tablet-history'),2);assert.match(h.requests.at(-1).body,/month/);assert.match(h.get('historyCards').innerHTML,/TEST MEATER 1/);
 h.config.hold['tablet-history']=true;h.click('historyPrev');h.click('historyClose');h.respond('tablet-history');await flush();assert.equal(h.get('historyPanel').hidden,true);
 h.config.hold['tablet-history']=false;h.config.historyError=503;h.click('historyOpen');await flush();assert.equal(h.get('historyRetry').hidden,false);assert.match(h.get('historyStatus').textContent,/indisponible/);
 h.config.historyError=null;h.click('historyRetry');await flush();assert.equal(h.get('historyRetry').hidden,true);assert.match(h.get('historyCards').innerHTML,/TEST MEATER 1/);
});
test('401 on history revokes only local session, closes history, returns to pairing',async()=>{
 const h=await start();h.config.historyError=401;h.click('historyOpen');await flush();assert.equal(h.get('historyPanel').hidden,true);assert.equal(h.get('monitor').hidden,true);assert.equal(h.get('pairing').hidden,false);assert.equal(h.storage[TOKEN_KEY],undefined);
 const count=h.requestCount('tablet-state');await h.advance(30000);assert.equal(h.requestCount('tablet-state'),count);
});
test('malformed state is rejected; Govee stale and error states do not present cached numbers',async()=>{
 const h=await start();h.config.malformed='tablet-state';await h.advance(5000);assert.match(h.get('connection').lastElementChild.textContent,/indisponible/);
 h.config.malformed=null;h.config.goveeStale=true;h.click('next');h.click('next');await h.advance(55000);assert.match(h.get('tiles').innerHTML,/Valeur indisponible/);
 h.config.goveeStale=false;h.config.goveeError=503;await h.advance(60000);assert.match(h.get('connection').lastElementChild.textContent,/Govee indisponible/);
 h.config.goveeError=null;await h.advance(60000);assert.match(h.get('tiles').innerHTML,/-18,0/);
});

test("remote settings are applied, reported, protect fixed page and disable history when requested",async()=>{
 const h=await start();h.config.remote=true;h.config.revision=1;h.config.display={...h.config.display,mode:"fixed",page:"Govee",brightness:75,volume:50,orientation:"landscape",history:false};
 await h.advance(5000);assert.match(h.get("pageTitle").textContent,/GOVEE/);assert.equal(h.get("historyOpen").hidden,true);assert.equal(h.get("prev").hidden,true);
 assert.deepEqual(h.applied.at(-1),{brightness:75,volume:50,orientation:"landscape"});
 h.click("next");assert.match(h.get("pageTitle").textContent,/GOVEE/);
 await h.advance(5000);const report=h.requests.filter(r=>r.action==="tablet-state").at(-1).body;assert.match(report,/p=Govee&k=locked/);assert.match(report,/sr=1/);
 h.config.revision=2;h.config.display={...h.config.display,mode:"swipe",page:"A",history:true};await h.advance(5000);assert.match(h.get("pageTitle").textContent,/Station A/);assert.equal(h.get("historyOpen").hidden,false);
});
test("cycle and hide empty pages retain access to Govee and alarm",async()=>{
 const h=await start();h.config.remote=true;h.config.probes=4;h.config.revision=1;h.config.display={...h.config.display,mode:"cycle",cycle_seconds:10,show_empty:false,page:"A"};
 await h.advance(5000);assert.match(h.get("pageTitle").textContent,/Station A/);await h.advance(10000);assert.match(h.get("pageTitle").textContent,/GOVEE/);
 h.fireEvent("real-cycle",65);await h.advance(5000);assert.equal(h.alarms,1);
});
test("remote refresh is executed once and acknowledged; error acknowledged without replay",async()=>{
 const h=await start();h.config.remote=true;h.config.refreshRevision=1;
 await h.advance(5000);assert.equal(h.requestCount("tablet-govee"),2);await h.advance(5000);
 assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/rr=1&res=ok/);
 await h.advance(5000);assert.equal(h.requestCount("tablet-govee"),2);
 h.config.refreshRevision=2;h.config.goveeError=503;await h.advance(5000);await h.advance(5000);
 assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/rr=2&res=error/);assert.equal(h.requestCount("tablet-govee"),3);
});

test("custom six/two/four grids, stable history selection, and masked MEATER still monitored",async()=>{
 const h=await start();h.config.remote=true;h.config.revision=1;h.config.display={...h.config.display,layout:{meater:{A:[1,2,3,4,5,6],B:[7,8],C:[]},govee:null}};
 await h.advance(5000);assert.equal(cards(h),6);assert.match(h.get("tiles").className,/count-6/);
 h.click("next");assert.equal(cards(h),2);assert.match(h.get("tiles").className,/count-2/);
 h.click("historyOpen");await flush();assert.match(h.get("historyCards").innerHTML,/TEST MEATER 7/);assert.doesNotMatch(h.get("historyCards").innerHTML,/TEST MEATER 5/);
 h.click("historyClose");h.click("next");assert.equal(cards(h),4);assert.match(h.get("tiles").className,/count-4/);
 h.config.revision=2;h.config.display={...h.config.display,page:"Govee",layout:{meater:{A:[1],B:[],C:[]},govee:["11111111-1111-1111-1111-111111111112"]}};
 await h.advance(5000);assert.equal(cards(h),1);assert.match(h.get("tiles").innerHTML,/TEST GOVEE 2/);assert.doesNotMatch(h.get("tiles").innerHTML,/TEST GOVEE 1/);
 h.click("historyOpen");await flush();assert.match(h.get("historyCards").innerHTML,/TEST GOVEE 2/);assert.doesNotMatch(h.get("historyCards").innerHTML,/TEST GOVEE 1/);
 h.fireEvent("masked-meater",65);await h.advance(5000);assert.equal(h.alarms,1);
});
test("manual sound test plays once even when normal alarm disabled, expires and acknowledges",async()=>{
 const h=await start();h.config.enabled=false;
 h.config.alarmTest={revision:1,ack:0,result:"idle",until:new Date(h.now+30000).toISOString()};
 await h.advance(5000);assert.equal(h.alarms,1);assert.equal(h.playing,true);
 await h.advance(3000);assert.equal(h.playing,false);
 await h.advance(2000);assert.equal(h.alarms,1);assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/v=1.7.*&ar=1&ats=ok/);
 h.config.alarmTest={revision:2,ack:1,result:"ok",until:new Date(h.now-1000).toISOString()};
 await h.advance(5000);await h.advance(5000);assert.equal(h.alarms,1);assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/&ar=2&ats=expired/);
});

test("1.8 third page: PIN + proof required, saved through staff API",async()=>{
 const h=await start({paired:true,modern:true});h.config.probes=4;h.config.remote=true;h.config.display.show_empty=false;h.config.revision=1;await h.advance(5000);
 h.click("next");h.click("next");await flush();
 assert.equal(h.get("taskPage").hidden,false);assert.match(h.get("taskList").innerHTML,/Nettoyage/);
 h.click("taskList","click",{target:{getAttribute:k=>k==="data-task"?"11111111-1111-1111-1111-111111111111":null}});
 h.click("taskSave");assert.match(h.get("taskProofStatus").textContent,/obligatoires/);
 h.get("taskStaff").value="22222222-2222-2222-2222-222222222222";h.get("taskPin").value="123456";
 h.click("taskCamera");h.click("taskSave");await flush();
 assert.equal(h.requestCount("login"),1);assert.equal(h.requestCount("task-check"),1);assert.equal(h.get("taskProof").hidden,true);
 assert.match(h.get("taskList").innerHTML,/Validée/);assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/v=1.8/);
});
test("1.8 remote maintenance and history are acknowledged",async()=>{
 const h=await start({paired:true,modern:true});
 h.config.command={revision:1,kind:"maintenance30",until:new Date(h.now+30000).toISOString()};await h.advance(15000);
 assert.match(h.requests.filter(r=>r.action==="tablet-state").at(-1).body,/k=maintenance.*cr=1&cs=ok/);
 h.config.command={revision:2,kind:"history",page:"A",period:"week",until:new Date(h.now+30000).toISOString()};await h.advance(10000);
 assert.equal(h.get("historyPanel").hidden,false);assert.match(h.requests.filter(r=>r.action==="tablet-history").at(-1).body,/period=week/);
});
