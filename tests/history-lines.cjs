// Use an isolated AsyncStorage for restart and write-order regression tests.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const db=new Map();
let fail=false,failRemove=false;
const storage={
  async getItem(key){return db.get(key)||null;},
  async setItem(key,value){db.set(key,value);},
  async removeItem(key){if(failRemove){failRemove=false;throw Error('remove failed');}db.delete(key);},
  async multiGet(keys){return keys.map(key=>[key,db.get(key)||null]);},
  async multiSet(items){await Promise.resolve();if(fail){fail=false;throw Error('write failed');}items.forEach(([k,v])=>db.set(k,v));},
  async multiRemove(keys){await Promise.resolve();if(failRemove){failRemove=false;throw Error('remove failed');}keys.forEach(k=>db.delete(k));}
};
function load(file,g={}){
  const out={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',file+'.js'),'utf8'),{
    __d(factory){factory(g,()=>({AsyncStorage:storage}),null,null,null,out,[2]);}
  });return out;
}
(async()=>{
  const history=load('history-store');
  db.set('series_history_11',JSON.stringify({0:[8]}));
  const first=history.info({id:10,series_id:11,name:'Book',images:Array(7),series:[{id:10,sort:3}]},{});
  const second=Object.assign({},first,{chapter:'12',episode:4});
  const one=history.info({id:99,series_id:0,name:'Single',images:[1,2]},{});
  await Promise.all([history.open(first),history.open(second),history.open(one)]);
  history.save('10',2);history.save('10',4);history.save('10',6);history.save('12',1);await history.flush();
  const cold=load('history-store');assert.equal(await cold.position('10'),6);assert.equal(await cold.position('12'),1);
  const rows=await cold.list();assert.deepEqual(Array.from(rows,r=>r.chapter),['99','12']);assert.equal(rows[1].page,1);
  const readPages=storage.multiGet;
  storage.multiGet=async keys=>keys.map(key=>[key,undefined]);
  await assert.rejects(cold.list(),/阅读进度/);
  storage.multiGet=async keys=>(await readPages(keys)).slice(1);
  await assert.rejects(cold.list(),/阅读进度/);
  storage.multiGet=readPages;
  assert.equal((await cold.list())[1].page,1);
  assert.equal(db.get('series_latest_view_11'),'12');assert.deepEqual(JSON.parse(db.get('series_history_11'))[0],[8,10,12]);
  assert.equal(db.get('last_viewed_chapter_11'),'4');
  fail=true;history.save('10',1);await history.flush();await history.flush();assert.equal(await cold.position('10'),1);
  const edition=history.info({id:10,series_id:11,name:'chapter',images:[1]},{},{id:11,name:'album',image:'/covers/11.png',update_at:70});
  assert.equal(edition.title,'album');assert.equal(edition.image,'/covers/11.png');
  const mismatched=history.info({id:12,series_id:11,name:'other',images:[1]},{},{id:10,image:'/wrong.png'});
  assert.equal(mismatched.image,undefined);
  await history.open(edition);await history.open(mismatched);
  assert.equal((await load('history-store').list())[0].image,'/covers/11.png');
  const covers=load('history-cover').candidates;
  assert.deepEqual(Array.from(covers({id:'71'},'https://host.test/')),['https://host.test/media/albums/71_3x4.jpg']);
  assert.deepEqual(Array.from(covers(edition,'https://host.test')),['https://host.test/covers/11.png','https://host.test/media/albums/11_3x4.jpg?v=70']);
  assert.equal(covers({id:11,image:'https://cdn.test/i.jpg'},'')[0],'https://cdn.test/i.jpg');
  assert.equal(covers({id:11,image:'//cdn.test/i.jpg'},'')[0],'https://cdn.test/i.jpg');
  assert.equal(covers({id:11},'').length,0);
  const g={};const health=load('line-health',g);
  await health.ready;const config={Server:['a.test','b.test'],Setting:['cfg.test']};health.configure(config);
  health.record('b.test','probe',true,100);health.record('a.test','home',true,200);health.record('a.test','chapter',true,500);
  assert.equal(health.order(config.Server)[0],'a.test');
  health.choose('a.test');health.record('a.test','home',false,1000);health.fallback('a.test','b.test');assert.equal(g.api_host,'a.test');
  health.record('a.test','chapter',false,1100);health.fallback('a.test','b.test');assert.equal(g.api_host,'b.test');
  await new Promise(resolve=>setImmediate(resolve));const next={};const again=load('line-health',next);await again.ready;again.configure(config);
  assert.equal(next.api_host,'b.test');
  const rowsLong=Array.from({length:1024},(_,i)=>({id:String(i+1),chapter:String(i+2001),title:'合成记录 '+i,total:15,episode:i+1}));
  const legacy=JSON.stringify(rowsLong),indexKey='jm2clean.history.books';
  db.set(indexKey,legacy);
  const large=load('history-store');
  assert.equal((await large.list()).length,1024);
  fail=true;await assert.rejects(large.open(rowsLong[800]));
  assert.equal(db.get(indexKey),legacy);
  await large.open(rowsLong[800]);
  const manifest=JSON.parse(db.get(indexKey));assert.equal(manifest.parts,8);
  const bytes=Buffer.byteLength(db.get(indexKey))+Array.from({length:8},(_,i)=>Buffer.byteLength(db.get(indexKey+'.'+i))).reduce((a,b)=>a+b);
  assert(bytes<Buffer.byteLength(legacy));
  const reload=load('history-store'),reopened=await reload.list();
  assert.equal(reopened.length,1024);assert.equal(reopened[0].id,rowsLong[800].id);assert.equal(reopened.at(-1).title,rowsLong.at(-1).title);
  db.set('jm2clean.lines.v1',JSON.stringify({hosts:{'a.test':{home:'broken',probe:[null,{}]}}}));
  const partial=load('line-health',{});await partial.ready;
  partial.configure({Server:'a.test',Setting:null});assert.equal(partial.hosts().length,0);assert.equal(partial.order({}).length,0);
  partial.configure(config);assert.equal(partial.summary('a.test').good,0);
  // 整书重置只动目标书，保留未知字段和其他书的分片、页码及观看记录。
  const resetDb=new Map();
  let rFailSet=false,rFailRemove=false,rFailRead=false;
  const rStore={
    async getItem(k){
      if(rFailRead){rFailRead=false;throw Error('read failed');}
      return resetDb.has(k)?resetDb.get(k):null;
    },
    async setItem(k,v){resetDb.set(k,v);},
    async removeItem(k){if(rFailRemove){rFailRemove=false;throw Error('remove failed');}resetDb.delete(k);},
    async multiGet(keys){return keys.map(k=>[k,resetDb.has(k)?resetDb.get(k):null]).reverse();},
    async multiSet(items){await Promise.resolve();if(rFailSet){rFailSet=false;throw Error('set failed');}items.forEach(([k,v])=>resetDb.set(k,v));},
    async multiRemove(keys){await Promise.resolve();if(rFailRemove){rFailRemove=false;throw Error('remove failed');}keys.forEach(k=>resetDb.delete(k));}
  };
  const makeResetHistory=()=>{const out={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/history-store.js'),'utf8'),{__d(factory){factory({},()=>({AsyncStorage:rStore}),null,null,null,out,[2]);}});return out;};
  const rh=makeResetHistory();
  await rh.open({id:'100',chapter:'101',title:'Series A',total:20,episode:1});
  await rh.open({id:'100',chapter:'102',title:'Series A',total:20,episode:2});
  await rh.open({id:'100',chapter:'103',title:'Series A',total:20,episode:3});
  await rh.open({id:'200',chapter:'201',title:'Other Book',total:15,episode:1});
  await rh.open({id:'300',chapter:'300',title:'Single Book',total:12});
  rh.save('101',19);rh.save('102',15);rh.save('103',8);rh.save('201',9);rh.save('300',11);
  await rh.flush();
  // 第 99 话已从目录移除，仍应根据历史记录找到并清空。
  resetDb.set('series_history_100',JSON.stringify({0:[99,101,102,103],other:42}));
  resetDb.set('jm2clean.history.page.99','7');
  // 读失败或原子提交失败须保留全部进度，含内存缓存。重试不得漏删目录外历史章节。
  await assert.rejects(rh.resetBook('bad'));
  const before=[...resetDb],revision=rh.session();
  assert.equal(await rh.latestChapter(100),'103');
  const events=[];
  const off=rh.subscribeReset((book,busy,ok)=>events.push([book,busy,ok]));
  rFailRead=true;
  await assert.rejects(rh.resetBook('100',['101','102','103'],'100'),/read failed/);
  assert.deepEqual([...resetDb],before);
  rFailSet=true;
  await assert.rejects(rh.resetBook('100',['101','102','103'],'100'),/set failed/);
  assert.deepEqual([...resetDb],before);
  assert.equal(rh.session(),revision);
  assert.equal(await rh.position('102'),15);
  assert.equal(await makeResetHistory().position('102'),15);
  assert.equal(await makeResetHistory().latestChapter(100),'103');
  assert(!rh.isResetting(100));

  // 在实际移除键之前卡住事务尾部，模拟旧阅读器延迟回调及不同书同时保存。
  const watchdog=setTimeout(()=>{throw Error('重置队列未能完成');},5000);
  const remove=rStore.multiRemove;
  let entered,resume;
  const started=new Promise(resolve=>{entered=resolve;});
  const gate=new Promise(resolve=>{resume=resolve;});
  rStore.multiRemove=async keys=>{entered();await gate;return remove(keys);};
  rh.save('102',17);
  const reset=rh.resetBook('100',['101','102','103'],'100');
  assert(rh.isResetting(100));
  assert.equal(rh.resetBook('100',[]),reset);
  await started;
  // 如在此处进程退出，冷启动读取的也必须是完整的已重置状态。
  const interrupted=makeResetHistory();
  assert.equal(await interrupted.latestChapter(100),null);
  assert.equal(await interrupted.position(99),0);
  assert.equal(await interrupted.position(102),0);
  assert.deepEqual(JSON.parse(resetDb.get('series_history_100')),{other:42});
  assert.equal(resetDb.get('last_viewed_chapter_100'),'');
  const oldEntry={id:'100',chapter:'102',title:'Series A',total:25,episode:2};
  rh.save('102',21);
  rh.save('103',23,revision,'100');
  rh.save('201',10,revision,'200');
  const lateOpen=rh.open(oldEntry,revision),readDuring=rh.position(102);
  resume();
  await Promise.all([reset,lateOpen,rh.flush()]);
  assert.equal(await readDuring,0);
  rStore.multiRemove=remove;
  assert.deepEqual(events,[['100',true,false],['100',false,false],['100',true,false],['100',false,false],
    ['100',true,false],['100',false,true]]);
  off();
  assert(!rh.isResetting(100));
  assert.equal(await rh.latestChapter(100),null);
  // 旧阅读器卸载时提交的记录、页码都不应回写。其他书的旧会话仍可保存。
  rh.save('102',13,revision,'100');
  await rh.open(oldEntry,revision);
  await rh.flush();
  for(const ch of ['99','101','102','103']){
    assert.equal(resetDb.has('jm2clean.history.page.'+ch),false);
    assert.equal(await rh.position(ch),0);
    assert.equal(await makeResetHistory().position(ch),0);
  }
  assert.equal(resetDb.has('series_latest_view_100'),false);
  assert.equal(resetDb.has('last_viewed_chapter_100'),false);
  assert.deepEqual(JSON.parse(resetDb.get('series_history_100')),{other:42});
  assert.deepEqual(Array.from(await rh.list(),r=>r.id),['300','200']);
  assert.equal(await rh.position('201'),10);
  assert.equal(await makeResetHistory().position(201),10);
  assert.equal(resetDb.get('series_latest_view_200'),'201');
  // 重置后新会话可以正常阅读并保存，旧会话的迟到回调不能覆盖新进度。
  await rh.open(oldEntry,rh.session());
  rh.save('102',3,rh.session(),'100');
  rh.save('102',18,revision,'100');
  await rh.flush();
  assert.equal(await makeResetHistory().position(102),3);
  assert.equal(await makeResetHistory().latestChapter(100),'102');
  assert.deepEqual(JSON.parse(resetDb.get('series_history_100')),{0:[102],other:42});

  // 多批次清理异常不应令已提交的事务变成失败，即使重启也不能读到旧进度。
  rFailRemove=true;
  const largeSeries=Array.from({length:310},(_,n)=>String(n+700));
  resetDb.set('jm2clean.history.page.1009','7');
  // 旧的存储读请求已拿到旧值，却在重置成功后才回调，也必须以新状态为准。
  const get=rStore.getItem,multiGet=rStore.multiGet;
  let release,arrived;
  const delayed=new Promise(resolve=>{release=resolve;});
  const reading=new Promise(resolve=>{arrived=resolve;});
  rStore.getItem=async key=>{
    const raw=await get(key);
    if(key==='jm2clean.history.page.1009')await delayed;
    return raw;
  };
  rStore.multiGet=async keys=>{
    const rows=await multiGet(keys);
    if(keys.includes('jm2clean.history.page.102')){arrived();await delayed;}
    return rows;
  };
  const oldPage=rh.position(1009),oldList=rh.list();
  await reading;
  await rh.resetBook('100',largeSeries,'100');
  rStore.getItem=get;rStore.multiGet=multiGet;release();
  assert.equal(await oldPage,0);
  assert.deepEqual(Array.from(await oldList,r=>r.id),['300','200']);
  clearTimeout(watchdog);
  assert.equal(await makeResetHistory().position(1009),0);
  assert.equal(await makeResetHistory().position(102),0);
  assert.equal(await makeResetHistory().latestChapter(100),null);
  assert.equal(resetDb.get('series_latest_view_100'),'');
  await rh.resetBook('100',largeSeries.concat('102'),'100');
  assert(!resetDb.has('jm2clean.history.page.1009'));
  assert(!resetDb.has('jm2clean.history.page.102'));

  // 单话重置不留已读、页码及索引记录。
  await rh.resetBook('300',[],'300');
  assert.equal(events.length,6);
  assert.equal(resetDb.has('series_history_300'),false);
  assert.equal(resetDb.has('series_latest_view_300'),false);
  assert.equal(resetDb.has('jm2clean.history.page.300'),false);
  assert.equal(await rh.position('300'),0);
  // 分片乱序返回时也须按编号拼接，缩容后清理尾片且不能改变其余记录顺序。
  resetDb.clear();
  const many=Array.from({length:129},(_,i)=>({id:String(i+1),chapter:String(i+5001),title:'B'+i,total:10,episode:1}));
  resetDb.set('jm2clean.history.books',JSON.stringify({v:2,parts:2}));
  resetDb.set('jm2clean.history.books.0',JSON.stringify(many.slice(0,128).map(r=>[r.id,r.chapter,r.title,r.total,r.episode])));
  resetDb.set('jm2clean.history.books.1',JSON.stringify(many.slice(128).map(r=>[r.id,r.chapter,r.title,r.total,r.episode])));
  const chunked=makeResetHistory();
  assert.equal((await chunked.list()).length,129);
  await chunked.resetBook('5',['5005'],'5');
  assert.equal(JSON.parse(resetDb.get('jm2clean.history.books')).parts,1);
  assert.equal(resetDb.has('jm2clean.history.books.1'),false);
  assert.deepEqual(Array.from(await makeResetHistory().list(),r=>r.id),many.filter(r=>r.id!=='5').map(r=>r.id));
  console.log('Passed history retry, migration, reload, malformed routes, line selection and resetBook. Synthetic index bytes:',Buffer.byteLength(legacy),'->',bytes);
})().catch(e=>{console.error(e);process.exitCode=1;});
