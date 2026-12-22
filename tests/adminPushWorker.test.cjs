const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../public/admin-web-push-sw.js'),'utf8');
function worker(windows=[]) {
 const handlers={},shown=[],opened=[],messages=[];
 const self={location:{origin:'https://admin.example.test'},addEventListener:(type,handler)=>handlers[type]=handler,skipWaiting:()=>{},registration:{showNotification:async(...args)=>shown.push(args)},clients:{claim:async()=>{},matchAll:async()=>windows,openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(source,{self,URL});
 return {shown,opened,messages,run:async(type,data)=>{let work;handlers[type]({...data,waitUntil:p=>work=p});await work;}};
}
test('push displays a persistent notification with no admin tab open',async()=>{
 const sw=worker();const id='3a77946b-0bfb-49b3-bcc7-a3740bf6c181';
 await sw.run('push',{data:{json:()=>({requestId:id,title:'untrusted title',body:'private account details'})}});
 assert.equal(sw.shown.length,1);const [title,options]=sw.shown[0];
 assert.equal(title,'Nouvelle demande d’un agent');assert.ok(!options.body.includes('private'));
 await sw.run('notificationclick',{notification:{data:options.data,close:()=>{}}});
 assert.deepEqual(sw.opened,['https://admin.example.test/demandes-agents?demande='+id]);
});
test('an open admin tab is refreshed and focused when its notification is clicked',async()=>{
 const messages=[],navigated=[];let focused=false;
 const sw=worker([{url:'https://admin.example.test/dashboard',postMessage:m=>messages.push(m),navigate:async u=>navigated.push(u),focus:async()=>{focused=true;}}]);
 await sw.run('push',{data:{json:()=>({requestId:'bad'})}});
 assert.equal(messages[0].type,'admin-field-request');
 await sw.run('notificationclick',{notification:{data:{path:'/demandes-agents'},close:()=>{}}});
 assert.equal(focused,true);assert.equal(navigated[0],'https://admin.example.test/demandes-agents');assert.equal(sw.opened.length,0);
});
test('an urgent rescue opens the ticket on this site without disclosing the passenger',async()=>{
 const messages=[],sw=worker([{url:'https://other.invalid/',postMessage:m=>messages.push(m)}]);
 const ticketId='bd0f8383-925a-4a14-9f22-08911739faae';
 await sw.run('push',{data:{json:()=>({type:'rescue_support_alert',ticketId,body:'private',requestId:'other'})}});
 const [title,options]=sw.shown[0];
 assert.match(title,/Urgent/);
 assert.equal(messages[0].type,'admin-rescue-support');
 assert.ok(!JSON.stringify(options).includes('private'));
 await sw.run('notificationclick',{notification:{data:options.data,close:()=>{}}});
 assert.equal(sw.opened[0],'https://admin.example.test/support?ticket='+ticketId);
 await sw.run('push',{data:{json:()=>({type:'rescue_support_alert',ticketId:'../wrong'})}});
 assert.equal(sw.shown[1][1].data.path,'/support');
});
test('malformed payloads and forged external links always open the local inbox',async()=>{
 const sw=worker();await sw.run('push',{data:{json:()=>{throw Error('malformed');}}});
 assert.equal(sw.shown[0][1].data.path,'/demandes-agents');
 await sw.run('notificationclick',{notification:{data:{path:'https://evil.test'},close:()=>{}}});
 assert.equal(sw.opened[0],'https://admin.example.test/demandes-agents');
});
