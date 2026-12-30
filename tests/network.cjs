// Exercise the shipped callback API using synthetic replies and a deterministic clock.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createHash,createCipheriv,createDecipheriv}=require('node:crypto');
const md5=s=>createHash('md5').update(s).digest('hex');
const fakeCrypto={enc:{Utf8:{parse:v=>v}},mode:{ECB:1},AES:{decrypt(cipher,key){
  const c=createDecipheriv('aes-256-ecb',Buffer.from(key),null);
  return {toString:()=>Buffer.concat([c.update(cipher,'base64'),c.final()]).toString()};
}}};
const app={api_host:'one.test',api_data:{Server:['one.test','two.test'],Setting:['cfg.test']}};
const samples=[],health={order:v=>v,record:(...args)=>samples.push(args),fallback:()=>{}};
const api={API_COMBIC_PROMOTE:'https://upstream.test/promote',token:'fixture-key'},deps=[{version:'1.8.2'},api,md5,fakeCrypto,health],out={};
let now=1000000;const requests=[];
// 模拟底层请求一直没有终态事件，取消时又同步触发 onerror 的情况。
const timers=new Map();
let nextTimer=0;
function setTimeout(fn,ms){const key=++nextTimer;timers.set(key,{fn,ms});return key;}
function clearTimeout(key){timers.delete(key);}
function expire(ms){
  assert.equal(timers.size,1);
  const [key,timer]=timers.entries().next().value;
  assert.equal(timer.ms,ms);now+=ms;timers.delete(key);timer.fn();
}
class Transport {
  constructor(){this.headers={};requests.push(this);}
  open(method,url){this.method=method;this.url=url;}
  setRequestHeader(key,value){this.headers[key]=value;}
  send(body){this.body=body;}
  abort(){this.cancelled=true;}
  reply(status,data){this.status=status;this.responseText=JSON.stringify(data);this.onload();}
}
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/network.js'),'utf8'),{Date:{now:()=>now},XMLHttpRequest:Transport,setTimeout,clearTimeout,
  __d(factory){factory(app,n=>deps[n],null,null,null,out,[0,1,2,3,4]);}});
function cipher(data,stamp,key) {
  const c=createCipheriv('aes-256-ecb',Buffer.from(md5(stamp+key)),null);
  return Buffer.concat([c.update(JSON.stringify(data)),c.final()]).toString('base64');
}
const client=out.default, seen=[],bad=[];
const collect=x=>seen.push(x),failed=x=>bad.push(x),latest=()=>requests.at(-1);
const url='https://upstream.test/chapter', q={id:7,search_query:'A&B'};
client.fetchGet(url,q,collect,failed);const first=latest();
now+=64000;client.fetchGet(url,{id:8},collect,failed);const second=latest();
second.reply(200,{code:200,data:cipher({id:8,images:['p']},'1064',api.token)});
first.reply(200,{code:200,data:cipher({id:7,images:['p']},'1000','18comicAPPContent')});
assert.equal(seen[0].data.id,8);assert.equal(seen[1].data.id,7);assert.deepEqual(bad,[]);
client.fetchGet(url,q,collect,failed);latest().ontimeout();
assert.equal(latest().url,'https://two.test/chapter?id=7&search_query=A%26B');latest().onerror();
assert.equal(bad.length,1);
const total=requests.length;client.fetchPost('https://upstream.test/comment',{text:'A&B'},collect,failed);
assert.equal(latest().body,'text=A%26B&');latest().ontimeout();assert.equal(requests.length,total+1);
const pending=client.fetchGet(url,q,collect,failed);pending.abort();assert(latest().cancelled);latest().onerror();assert.equal(bad.length,2);
client.fetchSkipEc('https://upstream.test/plain',{a:1},collect,failed);assert.equal(latest().url,'https://one.test/plain?skipec=1&a=1');
latest().reply(200,{code:200,data:[1,2]});assert.equal(seen.at(-1).data.length,2);
client.fetchGet(url,{},collect,failed);latest().reply(200,{code:200,data:'invalid'});latest().reply(200,{code:200,data:'invalid'});
assert.equal(bad.length,3);const previousURL=app.current_url,baseline=requests.length;
client.probe('two.test');assert.equal(latest().url,'https://two.test/promote?page=0');assert.equal(latest().withCredentials,false);
latest().reply(200,{data:{unexpected:true}});assert.equal(requests.length,baseline+1);assert.equal(app.current_url,previousURL);
assert.deepEqual(samples.at(-1).slice(0,3),['two.test','probe',false]);
client.probe('one.test');latest().reply(200,{code:200,data:[{content:[]}]});assert.deepEqual(samples.at(-1).slice(0,3),['one.test','probe',true]);
const lines={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/line-health.js'),'utf8'),{Date:{now:()=>now},
  __d(fn){fn(app,()=>({AsyncStorage:{getItem:async()=>null,setItem:async()=>{}}}),null,null,null,lines,[0]);}});
Object.assign(health,lines);
lines.configure({Server:['one.test','two.test','three.test','four.test'],Setting:['cfg.test']});
for(const path of ['album','search']){
  client.fetchGet('https://one.test/'+path,{},collect,failed);
  // 首次失败后，下一次读请求仍尊重当前线路，但优先回退到已验证可用的线路。
  for(const host of path==='album'?['one.test','two.test']:['one.test']){
    assert(latest().url.startsWith('https://'+host+'/'));assert.equal(latest().timeout,6000);
    now+=latest().timeout;latest().ontimeout();
  }
  assert(latest().url.startsWith('https://three.test/'));assert.equal(latest().timeout,6000);
  assert.equal(requests.slice(-1)[0].method,'GET');
  latest().reply(200,{code:200,data:{content:[]}});
  assert.equal(app.api_host,path==='album'?'one.test':'three.test');
}
const count=requests.length;
client.fetchGet('https://three.test/forum',{},collect,failed);
now+=18000;latest().ontimeout();assert.equal(requests.length,count+1);
client.fetchGet('https://three.test/album',{},collect,failed);
latest().reply(404,{});assert.equal(requests.length,count+2);
console.log('Network contracts, three-line retry budget and automatic switching passed');
app.api_data.Setting=['cfg1.test','cfg2.test','cfg3.test'];app.setting_host='cfg1.test';
client.fetchGet('https://upstream.test/setting',{},collect,failed);
assert.equal(latest().timeout,4000);latest().reply(200,{code:200,data:{}});
assert.equal(latest().url,'https://cfg2.test/setting');latest().reply(200,{code:503});
assert.equal(latest().url,'https://cfg3.test/setting');latest().reply(200,{code:200,data:{img_host:'img.test'}});
assert.equal(app.setting_host,'cfg3.test');assert.equal(app.api_host,'three.test');
const beforeLogin=requests.length;
client.fetchPost('https://upstream.test/login',{},collect,failed);latest().ontimeout();
assert.equal(requests.length,beforeLogin+1);
console.log('PASS 设置服务空响应和 503 切换，保留用户 API 线路，登录请求不重发');

// 原生 XHR 没有按时发事件时，三次尝试共用 18 秒。旧的成功和失败通知都不能覆盖新请求。
const hits=[],misses=[],chapter=()=>client.fetchGet(url,q,x=>hits.push(x),x=>misses.push(x));
assert.equal(timers.size,0);
const begin=requests.length;
chapter();
const stale=latest();
stale.abort=function(){this.cancelled=true;this.onerror();};
expire(3000);
assert(stale.cancelled);
const alt=latest();
assert.notEqual(alt,stale);assert.notEqual(alt.url,stale.url);
stale.reply(200,{data:{id:7,images:['old']}});stale.ontimeout();
assert.equal(requests.length,begin+2);
assert.equal(hits.length,0);
alt.reply(200,{data:{id:7,images:['new']}});
assert.equal(timers.size,0);
assert.equal(hits.length,1);assert.equal(hits[0].data.images[0],'new');
const never=requests.length;
chapter();expire(3000);expire(5000);expire(10000);
assert.equal(requests.length,never+3);assert.equal(misses.length,1);
assert.equal(timers.size,0);
latest().onerror();assert.equal(misses.length,1);
const stop=chapter(),cancelled=latest(),late=timers.values().next().value.fn;
stop.abort();late();cancelled.reply(200,{data:{id:7,images:['p']}});
assert(cancelled.cancelled);assert.equal(requests.at(-1),cancelled);
assert.equal(timers.size,0);assert.equal(hits.length,1);assert.equal(misses.length,1);
chapter();latest().reply(404,{});
assert.equal(timers.size,0);assert.equal(misses.length,2);
client.fetchPost('https://upstream.test/daily_chk',{},collect,failed);
assert.equal(timers.size,0);latest().onerror();
console.log('PASS 章节无回调切线、总时间上限、迟到响应、主动取消和写入隔离');
