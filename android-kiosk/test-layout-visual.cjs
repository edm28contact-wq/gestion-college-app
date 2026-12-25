const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const files={'index.html':'cuisine/tablette/index.html','style.css':'cuisine/tablette/style.css','core.js':'cuisine/tablette/core.js','app.js':'android-kiosk/app-native.js','alarme.mp3':'cuisine/tablette/alarme.mp3'};
const room=(i)=>"11111111-1111-1111-1111-11111111111"+i;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const [w,h,legacy] of [[1024,710,false],[768,966,false],[768,520,true],[1024,710,true],[768,966,true]]){
   const page=await browser.newPage({viewport:{width:w,height:h}});
   await page.route('https://tablet.test/**',async route=>{
     let file=new URL(route.request().url()).pathname.split('/').pop()||'index.html';
     if(!files[file])return route.fulfill({status:404});
     let body=fs.readFileSync(path.join(root,files[file]));
     if(legacy&&file==='style.css')body=Buffer.from(body.toString().replace('@supports not (width:clamp(1px,2px,3px))','@media all'));
     await route.fulfill({status:200,body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'application/javascript':'audio/mpeg'});
   });
   await page.addInitScript(()=>{
    localStorage.setItem('chambertin_tablet_token_v1','a'.repeat(64));
    let now=()=>new Date().toISOString();
    window.ChambertinNative={powerStatus:()=>'-1:on',deviceMode:()=>'locked',applyDisplay:()=>true,applyPower:()=>true,request(id,action){
     let data;
     if(action==='tablet-state')data={now:now(),alarm_enabled:true,last_ok_at:now(),cloud_error:false,target_c:65,events:[],settings_revision:1,display:{mode:'swipe',page:'A',cycle_seconds:30,show_empty:true,history:true,brightness:0,volume:0,orientation:'auto',layout:{meater:{A:[1,2,3,4,5,6],B:[7,8],C:[]},govee:null}},probes:Array.from({length:8},(_,i)=>({slot:i+1,label:'MEATER '+(i+1),present:true,internal_c:64.5+i,ambient_c:100,measured_at:now()}))};
     else if(action==='tablet-govee')data={rooms:Array.from({length:4},(_,i)=>({id:'11111111-1111-1111-1111-11111111111'+(i+1),label:['Chambre froide positive','Congélateur','Réfrigérateur','Chambre froide 4'][i],min_c:i===1?-20:0,max_c:i===1?-15:3,sensor:{status:'online',fresh:true,temperature_c:i===1?-18.3:2.5,checked_at:now()}}))};
     else return;
     setTimeout(()=>window.ChambertinNativeResult(id,200,JSON.stringify(data)),10);
    }};
   });
   await page.goto('https://tablet.test/index.html');await page.waitForFunction(()=>document.querySelectorAll('.tile').length===6);
   for(const count of [6,2,4]){
     await page.waitForFunction(n=>document.querySelectorAll('.tile').length===n,count);
     const metrics=await page.evaluate(()=>{let surface=document.querySelector('#surface').getBoundingClientRect();return [...document.querySelectorAll('.tile')].map(t=>{let b=t.getBoundingClientRect(),v=t.querySelector('.value');return {contained:b.top>=surface.top-1&&b.bottom<=surface.bottom+2&&b.right<=surface.right+1&&b.left>=surface.left-1,overflow:v.scrollWidth-v.clientWidth,bottomOverflow:t.scrollHeight-t.clientHeight,width:b.width,height:b.height};});});
     assert.ok(metrics.every(a=>a.contained&&a.overflow<=1&&a.bottomOverflow<=2),JSON.stringify({w,h,legacy,count,metrics}));
     await page.screenshot({path:path.join(process.env.RUNNER_TEMP||__dirname,'tiles-'+w+'x'+h+'-'+(legacy?'legacy':'modern')+'-'+count+'.png')});
     if(count!==4)await page.click('#next');
   }
   console.log(w,h,legacy?'legacy flex rules':'modern', '6/2/4 all fit');
   await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
