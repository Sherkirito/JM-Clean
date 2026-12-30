// 计时器和网络事件使用同一模拟时钟，测试时不访问外部服务。
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../src/line-bootstrap.js'),'utf8');
async function run(samples,preferred=null,cancel=false){
  let now=0,starts=0,aborts=0,saved=null;
  const timers=new Set(),exports={};
  function later(fn,ms){const t={at:now+ms,fn};timers.add(t);return t;}
  class XHR{
    open(method,url){assert.equal(method,'GET');this.index=Number(url);}
    send(){
      starts++;assert.equal(this.withCredentials,false);
      const row=samples[this.index];
      if(row.throws)throw Error('模拟连接失败');
      this.job=later(()=>{
        if(row.total>this.timeout)return this.ontimeout();
        this.status=row.status;this.responseText=row.parsed?'ok':'bad';this.onload();this.onerror();
      },Math.min(row.total,this.timeout));
    }
    abort(){aborts++;timers.delete(this.job);this.onabort();}
  }
  const storage={getItem:async()=>preferred,setItem:async(k,v)=>{saved=v;}};
  vm.runInNewContext(source,{XMLHttpRequest:XHR,setTimeout:later,clearTimeout:t=>timers.delete(t),
    __d(fn,i,deps){fn({},()=>({AsyncStorage:storage}),0,0,{},exports,deps);}});
  const task=exports.start(['0','1','2'],s=>s==='ok'?{Server:['a']}:null,await exports.preferred());
  if(cancel)task.abort();
  while(timers.size){const t=Array.from(timers).sort((a,b)=>a.at-b.at)[0];timers.delete(t);now=t.at;t.fn();}
  const result=await task;
  return {index:result?result.index:null,ms:now,starts,aborts,saved};
}
const ok=total=>({status:200,parsed:true,total});
async function test(){
  const slow=ok(9000),invalid={status:200,total:30};
  assert.deepEqual(await run([ok(910),ok(300),ok(135)]),{index:2,ms:135,starts:2,aborts:1,saved:'2'});
  assert.equal((await run([ok(400),slow,ok(300)],'2')).starts,1);
  assert.equal((await run([slow,slow,ok(180)],'0')).ms,680);
  assert.equal((await run([invalid,ok(140),slow])).ms,170);
  assert.equal((await run([{throws:true},ok(300),ok(90)])).index,2);
  assert.equal((await run([slow,slow,slow])).ms,3500);
  assert.equal((await run([slow,slow,slow],'1')).ms,4000);
  assert.deepEqual(await run([invalid,invalid,invalid],null,true),{index:null,ms:0,starts:2,aborts:2,saved:null});
  console.log('PASS 配置冷启动、上次线路、竞速、超时、坏响应、同步异常与卸载取消');
}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1;});
module.exports=run;
