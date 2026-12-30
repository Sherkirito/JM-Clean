// 阅读页的进度与记录逻辑：缺失章节、存储读取失败、过期事件、首图显示后才记进度、从头开始、合页保存。
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const data=new Map(),requests=[],globalApp={api_host:'offline.invalid'};
const storage={getItem:async k=>data.get(k)??null,multiGet:async keys=>keys.map(k=>[k,data.get(k)??null]),
  multiSet:async entries=>entries.forEach(([k,v])=>data.set(k,v)),multiRemove:async keys=>keys.forEach(k=>data.delete(k)),
  setItem:async(k,v)=>{data.set(k,v);}};
class Component{
  constructor(props){this.props=props;}
  setState(value,cb){Object.assign(this.state,typeof value==='function'?value(this.state):value);if(cb)cb();}
}
const RN={AsyncStorage:storage,StyleSheet:{create:x=>x},ToastAndroid:{show(){},SHORT:0},
  Animated:{Value:class{constructor(v){this.value=v;}},timing:(value,config)=>({start(){value.value=config.toValue;value.runs=(value.runs||0)+1;}})},
  Easing:{out:x=>x,cubic:x=>x}};
const modules={2:RN,55:{Component},410:{connect:()=>x=>x},
  648:{default:{fetchGet(url,params,ok,fail){requests.push({ok,fail});return {abort(){}};},headers:()=>({})}},
  650:{},729:{colors:{}},2158:{record(){}},651:{lang:x=>x},647:{setting(){}},
  2183:{defaults:{keep:6,ahead:2},valid:n=>Number.isInteger(n)&&n>=2&&n<=30,validCache:c=>!!c}};
function load(name){
  let out={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),{
    __d(factory,id,deps){factory(globalApp,k=>modules[k]||{},null,null,null,out,deps);modules[id]=out;},
    __READER_LAYOUT__:'function(){}',__READER_PROTECTION__:'',setTimeout,clearTimeout,requestAnimationFrame:f=>setTimeout(f,0),cancelAnimationFrame:clearTimeout
  });
  return out;
}
(async()=>{
  const preferences=load('preferences');
  const history=load('history-store'),Reader=load('reader').default;
  for(const id of ['9','11'])await history.open({id,chapter:id,title:'本机书 '+id,total:8});
  history.save('9',5);await history.flush();
  const saved=[...data],tick=()=>new Promise(resolve=>setImmediate(resolve));
  let focused=true;
  const view=new Reader({route:{params:{id:'9',fromHistory:true}},navigation:{isFocused:()=>focused}});
  view.active=true;
  for(const status of [404,410,503]){
    view.fetchChapter();requests.at(-1).fail({status});
    assert.equal(view.state.error.includes('已下架'),status!==503);
    view.commitBook();await tick();assert.deepEqual([...data],saved);
  }
  for(const reply of [{code:410,data:null},{code:200,data:null},{code:200,data:{id:'9',images:[]}}]){
    view.fetchChapter();requests.at(-1).ok(reply);await tick();assert(view.state.error);
    assert.deepEqual([...data],saved);
  }
  // 旧版“从第 2 页起配对”的设置迁移为第 1 页单独显示。
  data.set('jm2clean.reader.pairOffset.9','1');
  view.fetchChapter();requests.at(-1).ok({code:200,data:{id:'9',images:Array(8).fill('a')}});
  await tick();
  const session=view.session;assert.equal(view.state.page,5);assert.equal(JSON.stringify(view.state.singles),'[0]');
  const received=(payload,s)=>view.onMessage({nativeEvent:{data:JSON.stringify(payload)}},s);
  view.failWeb(session,view.missingChapter(),true);
  received({session,type:'jm2Shown',page:0},session);
  view.commitBook();await tick();
  assert.equal((await history.list()).find(row=>row.id==='9').page,5);
  view.state.mode='spread-rtl';view.reload(5);
  const current=view.session,commands=[];
  view.web={injectJavaScript:code=>commands.push(code)};
  view.scrub(0,true);view.openPanel('chapters');
  assert.deepEqual(commands,[],'nothing is sent before the engine mounts');assert.equal(view.state.panel,null);
  await preferences.set('tap','paged');
  const fullscreen=[];
  view.setImmersive=on=>fullscreen.push(on);
  received({session:current,type:'jm2Mounted',page:4},current);
  assert.deepEqual(fullscreen,[true],'阅读内容就绪后恢复全屏，避免状态栏挡住首个返回按钮');
  assert(commands.some(c=>c.includes('setTapTurn("paged")')),'加载期间偏好已变化，挂载时补发');
  await preferences.set('tap','0');view.onFocus();
  assert(commands.some(c=>c.includes('setTapTurn("0")')),'回到阅读器时使用最新偏好');
  assert.equal(view.state.positioned,true);
  received({session:current,type:'jm2Page',page:4,end:5},current);
  assert.equal(view.state.end,5);
  assert.equal(await history.position('9'),5,'restoring the spread must retain the exact saved page until it is shown');
  received({session,type:'jm2Shown',page:0},session);
  received({session:session,type:'jm2Shown',page:0},current);
  assert.equal(await history.position('9'),5,'stale sessions are ignored');
  received({session:current,type:'jm2Shown',page:4,end:5},current);
  assert.equal(await history.position('9'),4);
  received({session:current,type:'jm2Page',page:6,end:7},current);
  assert.equal(await history.position('9'),6);assert.equal(view.state.page,6);
  view.scrub(2,true);assert(commands.some(c=>c.includes('jm2Pager.go(2)')));
  fullscreen.length=0;
  received({session:current,type:'jm2Menu'},current);assert.equal(view.state.chrome,true);
  assert.deepEqual(fullscreen,[true],'第一次展开菜单就要确保返回键可点');
  assert(commands.some(c=>c.includes('setChrome(true)')));
  received({session:current,type:'jm2Menu'},current);assert.equal(view.state.chrome,false);
  assert.deepEqual(fullscreen,[true,true]);
  focused=false;view.setChrome(true);view.setChrome(false);focused=true;
  view.background=true;view.setChrome(true);view.setChrome(false);view.background=false;
  assert.deepEqual(fullscreen,[true,true],'离开阅读页或进入后台时不能抢回全屏');
  received({session:current,type:'jm2Pairs',singles:[2]},current);await tick();
  assert.equal(data.get('jm2clean.reader.pairs.9'),'[2]');
  received({session:current,type:'jm2Pairs',singles:[]},current);await tick();
  assert(!data.has('jm2clean.reader.pairs.9') && !data.has('jm2clean.reader.pairOffset.9'),'default pairing removes the saved entry');
  received({session:current,type:'jm2Pairs',customPairs:[[7,0]],pages:[7,0],custom:true,page:7,end:0},current);await tick();
  assert.equal(data.get('jm2clean.reader.customPairs.9'),'[[7,0]]');
  assert.equal(view.state.custom,true);
  received({session:current,type:'jm2Pairs',customPairs:[],pages:[0],custom:false,page:0,end:0},current);await tick();
  assert(!data.has('jm2clean.reader.customPairs.9'),'empty custom pairs removes storage entry');
  received({session:current,type:'jm2Page',page:6,end:7},current);
  assert.equal(view.pillAnim.value,1,'双页继续显示原生页码');
  const runs=view.pillAnim.runs, firstTimer=view.pillTimer;
  received({session:current,type:'jm2Page',page:6,end:7},current);
  assert.equal(view.pillAnim.runs,runs,'页码已经显示，连翻不应重复淡入');
  assert.notEqual(view.pillTimer,firstTimer,'每次翻页要给足页码停留时间');
  const oldMode=view.state.mode;
  view.state.mode='rtl';
  view.componentDidUpdate(view.props,{...view.state,mode:oldMode});
  assert.equal(view.pillTimer,0);
  view.flashPill();
  assert.equal(view.pillAnim.value,0,'单页由阅读页更新页码，原生层不叠加');
  const next={...view.state,page:4,end:4,pages:[4]};
  assert.equal(view.shouldComponentUpdate(view.props,next),false);
  for(const patch of [{chrome:true},{mode:'vertical'},{mode:oldMode},{session:current+1},{sheet:'settings'},{panel:'comments'},{positioned:false}])
    assert.equal(view.shouldComponentUpdate(view.props,{...next,...patch}),true);
  assert.equal(view.shouldComponentUpdate({...view.props},next),true);
  assert.equal(view.state.page,6);
  view.state.mode=oldMode;view.flashPill();
  received({session:current,type:'jm2Menu'},current);
  assert.equal(view.pillAnim.value,0,'opening chrome hides pill immediately');
  received({session:current,type:'jm2Menu'},current);
  const originalPosition=history.position;history.position=async()=>{throw Error('temporary read failure')};
  view.fetchChapter();requests.at(-1).ok({code:200,data:{id:'9',images:Array(8).fill('a')}});await tick();
  assert.match(view.state.error,/阅读进度/);assert.equal(view.state.source,null);
  history.position=originalPosition;assert.equal(await history.position('9'),6);
  // 旧桥可能将批量读异常包装成空行。不能把原来的手动合页当作空配置再写回。
  const readPairs=storage.multiGet,customKey='jm2clean.reader.customPairs.9';
  data.set(customKey,'[[5,4]]');
  const requestPairs=async()=>{
    view.fetchChapter();await tick();
    requests.at(-1).ok({code:200,data:{id:'9',images:Array(8).fill('a')}});await tick();
  };
  for(const broken of [keys=>keys.map(k=>[k,undefined]),keys=>keys.slice(0,2).map(k=>[k,null]),()=>{throw Error('read failed');}]){
    storage.multiGet=async keys=>broken(keys);
    await requestPairs();
    assert.match(view.state.error,/合页/);assert.equal(view.state.source,null);
    assert.equal(view.state.chapter,null);assert.equal(data.get(customKey),'[[5,4]]');
  }
  storage.multiGet=async keys=>(await readPairs(keys)).reverse();
  await requestPairs();
  assert.equal(view.state.error,null);assert.equal(JSON.stringify(view.state.customPairs),'[[5,4]]');
  assert.equal(view.state.page,6);
  storage.multiGet=readPairs;data.delete(customKey);
  view.props.route.params.restartChapter='9';
  view.props.navigation.setParams=patch=>Object.assign(view.props.route.params,patch);
  view.fetchChapter();requests.at(-1).ok({code:200,data:{id:'9',images:Array(8).fill('a')}});await tick();
  assert.equal(view.state.page,0);assert.equal(await history.position('9'),6);
  const abandoned=view.session;view.failWeb(abandoned,'slow image');
  received({session:abandoned,type:'jm2Shown',page:0},abandoned);assert.equal(await history.position('9'),6);
  view.reload(0);
  received({session:view.session,type:'jm2Mounted',page:0},view.session);
  received({session:view.session,type:'jm2Page',page:0,end:0},view.session);
  assert.equal(await history.position('9'),6,'restart keeps the old page until the first image shows');
  received({session:view.session,type:'jm2Shown',page:0,end:0},view.session);
  assert.equal(await history.position('9'),0);assert.equal(view.props.route.params.restartChapter,undefined);
  // 启动脚本已生成但 WebView 未就绪时，连续旋转只补发最后模式。
  const portrait={isLandscape:false},landscape={isLandscape:true};
  view.baseMode='horizontal';view.state.autoSpread=true;view.state.mode='horizontal';
  view.reload(2);
  commands.length=0;
  view.onLayoutChange(landscape);view.onLayoutChange(portrait);view.onLayoutChange(landscape);
  assert.deepEqual(commands,[]);
  received({session:view.session,type:'jm2Mounted',mode:'horizontal'},view.session);
  assert.equal(commands.filter(s=>s.includes('setMode("spread-ltr"')).length,1);
  view.onLayoutChange(portrait);view.changeMode('rtl');view.onLayoutChange(landscape);
  assert.equal(view.state.mode,'spread-rtl');
  received({session:view.session,type:'jm2Mode',request:1,mode:'horizontal',ok:true},view.session);
  assert.equal(view.state.mode,'spread-rtl');
  view.onLayoutChange(portrait);view.changeMode('spread-rtl');view.onLayoutChange(portrait);
  assert.equal(view.state.mode,'spread-rtl');
  view.onLayoutChange(landscape);view.onLayoutChange(portrait);
  assert.equal(view.state.mode,'rtl');
  view.changeMode('vertical');view.onLayoutChange(landscape);
  assert.equal(view.state.mode,'vertical');
  assert.equal(view.stripRTL,true);assert.equal(data.get('jm2clean.reader.stripRTL'),'1');
  view.changeMode('spread-ltr');view.changeMode('vertical');
  assert.equal(view.stripRTL,false);assert.equal(data.get('jm2clean.reader.stripRTL'),'0');
  view.onInset(0,440);
  view.componentDidUpdate(view.props,{panel:'chapters'});
  assert(commands.at(-1).includes('setInset(0,0)'));
  // 模板和章节资料可能按任意顺序返回，只有两者都有效时才能启动阅读。
  const validChapter={code:200,data:{id:'9',images:['p0','p1','p2']}};
  // 合页配置读取故意挂起。进度一旦返回即可发起模板请求，不能在资料齐备前提交章节。
  const getMany=storage.multiGet;
  let finishPairs;
  storage.multiGet=keys=>keys.some(k=>k.includes('reader.pairs.'))?new Promise(resolve=>{finishPairs=()=>resolve(keys.map(k=>[k,null]));}):getMany(keys);
  view.fetchChapter();await tick();
  const pendingSource=view.state.source, pendingSession=view.session;
  assert(pendingSource && pendingSource.uri.includes('chapter_view_template?id=9'));
  received({session:pendingSession,type:'jm2Template'},pendingSession);
  requests.at(-1).ok(validChapter);await tick();
  assert(!view.state.positioned && !view.state.chapter && !view.opened);
  storage.multiGet=getMany;finishPairs();await tick();
  assert.equal(view.state.source,pendingSource);
  assert.equal(view.session,pendingSession);
  assert.equal(view.state.chapter.images.length,3);
  view.fetchChapter();await tick();
  const early=view.session,source=view.state.source;
  assert(source.uri.includes('chapter_view_template?id=9'));
  assert(!view.state.positioned && !view.state.chapter && view.injected.includes('"waiting":true'));
  received({session:early,type:'jm2Template'},early);
  received({session:early,type:'jm2Shown',page:2},early);
  assert(!view.opened);assert.equal(await history.position('9'),0);
  commands.length=0;requests.at(-1).ok(validChapter);await tick();
  assert.equal(view.state.source,source);assert.equal(view.session,early);
  assert.equal(commands.length,1);assert(commands[0].includes('"count":3'));
  received({session:early,type:'jm2Mounted'},early);
  view.fetchChapter();await tick();
  const late=view.session;
  commands.length=0;requests.at(-1).ok(validChapter);await tick();
  assert.equal(0,commands.length);
  received({session:late,type:'jm2Template'},late);
  assert.equal(commands.length,1);
  received({session:late,type:'jm2Mounted'},late);
  view.fetchChapter();await tick();
  const abandonedPage=view.session;
  requests.at(-1).ok(validChapter,{host:'other.test'});await tick();
  assert.notEqual(view.session,abandonedPage);
  assert(view.state.source.uri.startsWith('https://other.test/'));
  received({session:abandonedPage,type:'jm2Mounted'},abandonedPage);
  assert(!view.mounted);
  view.fetchChapter();await tick();
  view.failWeb(view.session,'连接失败');assert.equal(view.state.source,null);
  requests.at(-1).ok(validChapter);await tick();
  assert(view.state.source && !view.state.webError);
  view.fetchChapter();await tick();
  const gone=view.session;requests.at(-1).fail({status:404});
  received({session:gone,type:'jm2Mounted'},gone);
  assert(view.state.error && !view.state.source && !view.mounted);
  // 章节请求在重置之前发出，首图和翻页消息在重置之后才送达。
  const openReader=()=>{
    const reader=new Reader({route:{params:{id:'102'}},navigation:{isFocused:()=>true}});
    reader.active=true;reader.fetchChapter();
    return reader;
  };
  const show=async reader=>{
    requests.at(-1).ok({code:200,data:{id:'102',series_id:'100',images:['a','b','c']}});
    await tick();
    const session=reader.session;
    const send=(type,page)=>reader.onMessage({nativeEvent:{data:JSON.stringify({session,type,page})}},session);
    send('jm2Mounted',0);send('jm2Shown',0);send('jm2Page',2);
    await history.flush();
  };
  const slow=openReader();
  await history.resetBook('100',['101','102']);
  await show(slow);
  assert.equal(await history.position('102'),0);
  assert(!(await history.list()).some(row=>row.id==='100'));
  const currentReader=openReader();
  await show(currentReader);
  slow.saveProgress(1);await history.flush();
  assert.equal(await history.position('102'),2);
  assert.equal((await history.list()).find(row=>row.id==='100').chapter,'102');
  console.log('PASS 重置前发出的章节请求迟到后不会重建记录，新阅读器仍可保存进度');
  console.log('PASS 切章并行加载、模板先到或后到、失效章节、模板失败回退、切线和旧会话隔离');
  console.log('Unavailable chapters, failed storage read, stale events, shown-before-save, restart, pairing storage, rotation and menu passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
