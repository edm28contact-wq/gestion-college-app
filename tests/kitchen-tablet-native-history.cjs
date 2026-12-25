const vm=require('vm'),fs=require('fs'),assert=require('assert/strict');
const els={},listeners={},store={},reqs=[],timers=[];
let temp=20,now=Date.now(),enabled=true,events=[],alarms=0;
function get(id){return els[id]||(els[id]={hidden:id==='monitor',disabled:id==='pairButton',textContent:'',value:'',className:'',dataset:{},lastElementChild:{textContent:''},classList:{toggle(){}},querySelectorAll(){return[]},setAttribute(){},addEventListener(e,fn){listeners[id+':'+e]=fn},pause(){},play(){if(!this.muted)alarms++},muted:false})}
const token='a'.repeat(64),ctx={document:{getElementById:get,hidden:false,addEventListener(){}},navigator:{},localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},matchMedia:()=>({matches:false}),setTimeout:(fn,delay)=>{const t={fn,delay};timers.push(t);return t;},clearTimeout:t=>{let i=timers.indexOf(t);if(i>=0)timers.splice(i,1)},setInterval(){},Date,Number,JSON,Promise,console,addEventListener(){},ChambertinNative:{request(id,action,body,auth){reqs.push(action);assert.equal(auth,action==='tablet-pair'?'':token);let data,status=200;
if(action==='tablet-pair'){assert.deepEqual(JSON.parse(body),{code:'ABCD123456EF'});data={token}}
else if(action==='tablet-state'){let stamp=new Date(now).toISOString();data={now:stamp,last_ok_at:stamp,probes:[{slot:1,label:'MEATER 1',present:true,internal_c:temp,measured_at:stamp}],events,alarm_enabled:enabled,target_c:65}}
else if(action==='tablet-govee'){data={rooms:[{label:'Froid test',min_c:0,max_c:3,sensor:{status:'online',fresh:true,temperature_c:2,checked_at:new Date(now).toISOString()}}]}}
else if(action==='tablet-history'){const args=new URLSearchParams(body);data={period:args.get('period'),offset:Number(args.get('offset')),start_date:'2026-12-01',end_date:'2026-12-31',meater:[{slot:1,label:'MEATER 1',readings:2,min_c:3,mean_c:34,max_c:65,targets:1,expired:0},{slot:5,label:'MEATER 5',readings:0,min_c:null,mean_c:null,max_c:null,targets:0,expired:0}],govee:[{label:'Froid test',readings:12,min_c:-2,mean_c:1,max_c:4,alerts:1}]}}
else throw Error(action);
ctx.ChambertinNativeResult(id,status,JSON.stringify(data))
}}};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(fs.readFileSync('cuisine/tablette/core.js','utf8'),ctx);vm.runInContext(fs.readFileSync('android-kiosk/app-native.js','utf8'),ctx);
const flush=()=>new Promise(r=>setImmediate(r));
async function poll(){const i=timers.findIndex(t=>t.delay===5000);assert.notEqual(i,-1);const t=timers.splice(i,1)[0];now+=5000;t.fn();await flush()}
(async()=>{assert.equal(get('pairButton').disabled,false);assert.equal(get('pairing').hidden,false);get('pairCode').value='ABCD-1234-56EF';listeners['pairForm:submit']({preventDefault(){}});await flush();
assert.equal(get('monitor').hidden,false);assert.match(get('tiles').innerHTML,/MEATER 1/);assert.match(get('tiles').innerHTML,/20,0/);assert.equal(alarms,0);
temp=65.5;events=[{id:'one',reached_c:65.5,finished_at:new Date(now).toISOString()}];await poll();assert.equal(alarms,1);await poll();assert.equal(alarms,1);
enabled=false;events.push({id:'muted',reached_c:65.5,finished_at:new Date(now).toISOString()});await poll();assert.equal(get('alarmState').textContent,'Sonnerie désactivée');enabled=true;await poll();assert.equal(alarms,1);
listeners['historyOpen:click']();await flush();assert.equal(get('historyPanel').hidden,false);assert.match(get('historyCards').innerHTML,/MEATER 1/);assert.match(get('historyCards').innerHTML,/Moyenne/);assert.match(get('historyCards').innerHTML,/34,0/);
listeners['historyWeek:click']();await flush();assert.equal(get('historyWeek').className,'active');
listeners['historyPrev:click']();await flush();assert.equal(get('historyNext').disabled,false);
listeners['historyNext:click']();await flush();assert.equal(get('historyNext').disabled,true);
listeners['historyMonth:click']();await flush();assert.equal(get('historyMonth').className,'active');
events.push({id:'while-history',reached_c:66,finished_at:new Date(now).toISOString()});await poll();assert.equal(alarms,2);assert.equal(get('historyPanel').hidden,false);
listeners['historyClose:click']();assert.equal(get('historyPanel').hidden,true);
listeners['next:click']();listeners['historyOpen:click']();await flush();assert.match(get('historyCards').innerHTML,/MEATER 5/);assert.match(get('historyCards').innerHTML,/Aucun relevé enregistré/);assert.doesNotMatch(get('historyCards').innerHTML,/MEATER 1/);
listeners['historyClose:click']();listeners['next:click']();assert.match(get('tiles').innerHTML,/Froid test/);listeners['historyOpen:click']();await flush();assert.match(get('historyCards').innerHTML,/Froid test/);assert.match(get('historyCards').innerHTML,/12 relevés/);assert.match(get('historyCards').innerHTML,/1 hors seuil/);assert.equal(alarms,2);
console.log('Native API simulated: local pairing form, normalization, real-time reads, Govee, alarm and remote mute PASS');})().catch(e=>{console.error(e);process.exitCode=1});
