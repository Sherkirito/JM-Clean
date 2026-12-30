// 无真实账号和外网。用原接口的周数组和回调模拟查询、提交及切线。
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const React=require('react'),renderer=require('react-test-renderer'),{act}=renderer,el=React.createElement;
const records=new Map(),events={},tick=()=>new Promise(resolve=>setImmediate(resolve));
const storage={setItem:async(k,v)=>records.set(k,v),getItem:async k=>records.get(k),
  multiGet:async keys=>keys.map(k=>[k,records.get(k)??null])};
const app={api_host:'a.test'};
const RN={AsyncStorage:storage,StyleSheet:{hairlineWidth:1},View:'View',Text:'Text',ScrollView:'Scroll',Modal:'Modal',
  Animated:{View:'AnimatedView',Value:class{setValue(v){this.value=v;}},ValueXY:class{setValue(v){Object.assign(this,v);}}},
  TouchableOpacity:'Button',TouchableWithoutFeedback:'Shade',Switch:'Switch',ActivityIndicator:'Progress',
  AppState:{currentState:'active',addEventListener:(e,f)=>events[e]=f,removeEventListener:e=>delete events[e]},
  InteractionManager:{runAfterInteractions(f){f();}}};
const api={API_DAILY:'daily',API_DAILY_CHECK:'post',API_DAILY_LIST:'years',API_DAILY_LIST_FILTER:'filter',API_MEMBER_LOGIN:'member'};
const client={},mods={2:RN,55:React,648:{default:client},650:api,651:{lang:x=>x},729:{colors:{secondary:'#ff7a00'}},
  662:{GET_MEMBER_INFO:'GET_MEMBER_INFO'},730:'Image',2158:{subscribe:fn=>{events.line=fn;return ()=>delete events.line;}},
  2186:{useLayout:()=>({width:390,height:340,availWidth:390})}};
function load(name){
  const out={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),{
    __d(fn,id,deps){fn(app,k=>mods[k],null,null,null,out,deps);mods[id]=out;},setTimeout,clearTimeout});
  return out;
}
const prefs=load('preferences'),core=load('daily-core'),media=load('daily-images'),ui=load('daily-sign'),Activity=load('daily-activity').default;
const profile=load('member-balance');
const now=Date.parse('2026-12-25T15:59:59Z'),day=core.dayAt(now);
function fixture(signed=false,date=25){
  return {daily_id:'112',record:[[{date:'00',signed:null},{date:date===1?'02':'01',signed:true}], [{date:String(date),signed,bonus:true}]],
    bonus:'/gift.jpg',event_name:'冬日',background_phone:'/bg.jpg',currentProgress:'33%'};
}
function setup(auto=true,popup=false){
  let time=now;
  const options={auto,popup},calls=[],answers=[];
  const svc=core.create({storage,now:()=>time,prefs:{read:()=>options},call:async(method,url,p)=>{
    calls.push([url,p.user_id,p.daily_id]);
    assert(answers.length,'unexpected '+url);
    const a=answers.shift();if(a instanceof Error)throw a;return a;
  }});
  svc.bind('1','a');
  return {svc,calls,answers,options,advance:()=>time+=1500};
}
function delayed(){let done;return {value:new Promise(r=>done=r),send:x=>done(x)};}
async function checkPreferences(){
  const original=storage.multiGet,autoKey='jm2clean.dailySign.auto';
  const rows=(keys,value)=>keys.map(k=>[k,k===autoKey?value:null]);
  function service(settings){
    const calls=[];
    const svc=core.create({storage,now:()=>now,prefs:settings,call:async(method,url)=>{
      calls.push(url);return method==='fetchGet'?fixture():{msg:'成功'};
    }});
    svc.bind('1','a');
    return {svc,calls};
  }
  // Android 正常缺键是 null。读取失败时不仅检查开关，也检查实际会不会提交。
  records.clear();
  const fresh=load('preferences');
  const first=service(fresh);
  await fresh.load();await first.svc.run('auto');await first.svc.flush();
  assert.deepEqual(first.calls,['daily','post']);
  records.clear();
  for(const read of [
    ()=>{throw Error('读取错误');},
    async keys=>keys.map(k=>[k,undefined]),
    async keys=>rows(keys,null).filter(([k])=>k!==autoKey),
    async keys=>rows(keys,'1').slice(0,2),
    ...['','false','2',true,0,{},undefined].map(v=>async keys=>rows(keys,v))
  ]){
    storage.multiGet=read;
    const settings=load('preferences'),{svc,calls}=service(settings);
    await settings.load();
    assert(!settings.read().ready && !settings.read().auto);
    await svc.run('auto');await svc.run('view');
    assert.deepEqual(calls,['daily']);
    storage.multiGet=async keys=>rows(keys,'0').reverse();
    await settings.load();
    assert(settings.read().ready && !settings.read().auto);
    await svc.run('auto');
    assert.deepEqual(calls,['daily']);
  }
  // 读取期间打开日历只查状态。读错后重试，仍以用户刚修改的选项为准。
  const wait=delayed();
  storage.multiGet=()=>wait.value;
  const settings=load('preferences'),{svc,calls}=service(settings);
  const pending=settings.load();
  await svc.run('view');
  assert.deepEqual(calls,['daily']);
  await settings.set('auto',false);await settings.set('tap','paged');await settings.set('popup',true);
  wait.send([]);await pending;
  storage.multiGet=async keys=>rows(keys,'1');
  await settings.load();await svc.run('auto');
  assert(settings.read().ready && !settings.read().auto && settings.read().popup);
  assert.equal(settings.read().tap,'paged');
  assert(!calls.includes('post'));
  await settings.set('auto',true);await svc.run('auto');await svc.flush();
  assert.equal(calls.filter(x=>x==='post').length,1);
  storage.multiGet=original;records.clear();mods[2188]=prefs;
}
async function exercise(){
  const title=(event_name,month='2026-12')=>ui.calendarTitle({data:{event_name},month});
  assert.equal(title('12月 圣诞月'),'12月 圣诞月');
  assert.equal(title('2026年12月活动'),'2026年12月活动');
  assert.equal(title(' １２ 月限定 '),'１２ 月限定');
  assert.equal(title('02月开春','2026-02'),'02月开春');
  assert.equal(title('12月回顾','2026-02'),'2月 · 12月回顾');
  assert.equal(title('冬日'),'12月 · 冬日');
  assert.equal(title(null),'12月 · 每日签到');
  assert.equal(ui.calendarTitle(null),'每日签到');
  console.log('PASS 活动名称自带月份、补零、全角、年份、缺标题和月份边界');
  assert.equal(core.dayAt(now+1000),'2026-12-26');assert.equal(core.nextDay(now),1250);
  assert.equal(core.user({isLogin:true,memberInfo:{uid:123}}),'123');
  assert.equal(core.calendar(fixture(true),day).cells.length,14);
  assert.equal(core.calendar(fixture(true),day).count,2);
  assert.equal(core.calendar(fixture(false,26),day),null);
  assert.equal(core.calendar({record:[{date:'25',signed:false}]},day),null);
  assert.equal(media.url('a.jpg?token=x','https://img.test/'),'https://img.test/a.jpg?token=x');
  assert.equal(media.url('/bonus','site.test'),'https://site.test/bonus');
  assert.equal(media.url('//cdn.test/a.png'),'https://cdn.test/a.png');
  for(const u of ['javascript:b','file:///sdcard/a','intent://abc','https://a@b/x'])assert.equal(media.url(u,'a.test'),'');
  await prefs.load();assert(prefs.read().auto && !prefs.read().popup);assert.equal(prefs.read().tap,'1');
  const saved=[];const off=prefs.subscribe(v=>saved.push(v.tap));
  await Promise.all(['0','paged','1'].map(v=>prefs.set('tap',v)));off();
  assert.deepEqual(saved,['1','0','paged','1']);assert.equal(records.get('jm2clean.reader.tapTurn'),'1');
  await checkPreferences();
  console.log('PASS 日期、周数组、链接、三档偏好、读取失败保护');
  {
    records.clear();const {svc,calls,answers}=setup();
    answers.push(fixture(),{msg:'成功'});await Promise.all([svc.run(),svc.run(),svc.run()]);
    assert.deepEqual(calls,[['daily','1',undefined],['post','1','112']]);assert(svc.read().signed && !svc.read().dialog);
    await svc.flush();const cold=setup();await cold.svc.run();assert.equal(cold.calls.length,0);
    svc.bind('','a');await svc.run('view');assert(!svc.read().dialog);assert.equal(calls.length,2);
  }
  {
    records.clear();const {svc,calls,answers}=setup(true,true);
    answers.push(fixture(),{msg:'全签奖励'},fixture(true));await svc.run();
    assert.equal(calls.length,3);assert(svc.read().signed);assert(svc.read().calendar.today.signed);
    svc.present(false);assert(!svc.read().dialog);assert(svc.read().pending);
    svc.present(true);assert.equal(svc.read().dialog,'auto');await svc.flush();
    const cached=()=>JSON.parse(records.get('jm2clean.dailySign.state.1'));
    assert(!cached().popupDay);svc.shown(day,'1');svc.close();await svc.flush();
    assert.equal(cached().popupDay,day);await svc.run();assert.equal(calls.length,3);
  }
  for(const auto of [false,true]){
    records.clear();const {svc,answers,calls}=setup(auto,true);
    answers.push(fixture(true));await svc.run();svc.present(true);assert.equal(svc.read().dialog,'auto');assert.equal(calls.length,1);
  }
  {
    records.clear();const {svc,answers,calls,options}=setup(false,false);
    await svc.run();assert.equal(calls.length,0);
    options.popup=true;answers.push(fixture());await svc.run();svc.present(true);
    assert(!svc.read().signed);assert.equal(calls.length,1);
    answers.push(fixture(),{msg:'已签'},fixture(true));await Promise.all([svc.run('sign'),svc.run('sign')]);
    assert.equal(calls.filter(c=>c[0]==='post').length,1);assert(svc.read().signed && !svc.read().automatic);
  }
  console.log('PASS 四种模式、首开补弹、他处已签、同日冷启动零请求、手动防连点');
  {
    records.clear();const {svc,answers,calls}=setup();
    answers.push(new Error('timeout'));await svc.run();assert(svc.read().error);assert.equal(records.size,0);
    svc.bind('1','b');answers.push(fixture(),new Error('timeout'),fixture(true));await svc.run();
    assert.equal(calls.length,4);assert(svc.read().signed);
  }
  for(const mode of ['uid','line','off','sleep','day']){
    records.clear();const {svc,answers,calls,options,advance}=setup();
    const wait=delayed();answers.push(wait.value);
    const job=svc.run();await tick();
    if(mode==='off')options.auto=false;
    if(mode==='sleep')svc.active(false);
    if(mode==='uid')svc.bind('2','a');
    if(mode==='line')svc.bind('1','b');
    if(mode==='day')advance();
    wait.send(fixture());await job;assert.equal(calls.length,1);assert(!svc.read().signed);
    if(mode==='day'){answers.push(fixture(true,26));await svc.run();assert.equal(svc.read().day,'2026-12-26');}
  }
  {
    records.clear();const {svc,answers,calls}=setup();
    answers.push(fixture(),new Error('timeout'),fixture(),fixture());await svc.run();await svc.run();
    assert.equal(calls.filter(c=>c[0]==='post').length,1);assert(!svc.read().signed);
  }
  {
    records.clear();const {svc,answers,calls}=setup();
    const wait=delayed();answers.push(wait.value,{msg:'success'},fixture(true));
    const job=svc.run();await tick();const manual=svc.run('view');wait.send(fixture());
    await Promise.all([job,manual]);assert.equal(calls.length,3);assert.equal(svc.read().dialog,'manual');assert(svc.read().signed);
  }
  {
    records.clear();const {svc,answers,calls}=setup(true,true);
    const wait=delayed();answers.push(fixture(),wait.value);
    const a=svc.run();await tick();assert.equal(calls.length,2);
    svc.bind('2','a');wait.send({msg:'账号一的奖励'});await a;
    assert(!svc.read().signed && !svc.read().msg && !svc.read().dialog && !svc.read().pending);
    answers.push(fixture(true));await svc.run();await svc.flush();
    assert.deepEqual([...records.keys()],['jm2clean.dailySign.state.2']);
  }
  {
    records.clear();const {svc,answers,calls}=setup(false,false);
    answers.push(fixture(),Object.assign(fixture(),{daily_id:'new'}));
    await svc.run('view');await svc.run('sign');assert.equal(calls.length,2);assert.match(svc.read().error,/活动已更新/);
  }
  {
    records.clear();const {svc,answers}=setup();
    const incomplete=fixture();delete incomplete.record[1][0].signed;
    answers.push(incomplete);await svc.run();assert(svc.read().error && !svc.read().signed);
    answers.push(fixture(null),{msg:'成功'});await svc.run();assert(svc.read().signed);
    svc.bind('2','a');answers.push(Object.assign(new Error('登录失效'),{auth:true}));await svc.run();await svc.run();
    assert(!svc.read().signed);
  }
  console.log('PASS 断网、切线、切号、关闭自动、后台、跨日、超时核查、手动并发与不确定状态');
}
async function balanceChecks(){
  records.clear();
  const initial={uid:1,username:'sample',coin:50,exp:15,photo:'old'};
  let member={isLogin:true,memberInfo:initial},count=0,updates=0,response;
  const getState=()=>({Member:member});
  const dispatch=a=>{
    assert.equal(a.type,'GET_MEMBER_INFO');assert.equal(a.memberInfo.code,200);
    member={isLogin:true,memberInfo:a.memberInfo.data};updates++;
  };
  const query=(...args)=>profile.refresh(...args)(dispatch,getState);
  const saved=JSON.stringify({username:'Sample',password:'fixture'});
  records.set('loginInfo',saved);
  const good={uid:'1',coin:'150',exp:65,level:2};
  client.fetchPost=(url,p,ok,fail)=>{
    assert.equal(url,'member');count++;
    Promise.resolve(response).then(v=>v?ok({code:200,data:v}):fail());
  };
  const {svc,answers,calls}=setup();
  svc.bind('1',app.api_host,query,initial.coin);
  response=initial;answers.push(fixture(),{msg:'Jcoin:100 EXP:50'});
  await svc.run();await tick();await svc.flush();
  assert.equal(svc.read().balance.coin,50);assert.equal(count,1);assert.equal(updates,1);
  assert.equal(svc.read().balance.delta,0,'有奖励回执时仍以会员余额净变化为准');
  assert.equal(member.memberInfo.exp,15);assert.equal(calls.length,2);
  assert.deepEqual(Object.keys(JSON.parse(records.get('jm2clean.dailySign.state.1'))).sort(),['automatic','lastMsg','signedDay']);
  await svc.run();assert.equal(count,1);
  const wait=delayed();response=wait.value;
  const first=svc.refreshBalance();assert.equal(first,svc.refreshBalance());assert(svc.read().checking);
  wait.send(good);await first;
  assert.equal(count,2);assert.equal(updates,2);assert.equal(member.memberInfo.coin,'150');
  assert.equal(svc.read().balance.delta,100,'延迟增加时继续和签到前的同一基准比较');
  assert.equal(member.memberInfo.photo,'old');assert.equal(member.memberInfo.exp,65);
  for(const invalid of [null,{uid:2,coin:0,exp:1},{uid:1,coin:0},{uid:1,coin:[],exp:0}]){
    response=invalid;await svc.refreshBalance();
    assert(svc.read().balanceError && !svc.read().balance && svc.read().signed && !svc.read().error);
    assert.equal(member.memberInfo.coin,'150');assert.equal(updates,2);
  }
  const before=count;records.set('loginInfo',JSON.stringify({username:'someone',password:'test'}));
  await svc.refreshBalance();assert.equal(count,before);records.set('loginInfo',saved);
  for(const change of ['line','replace','logout','day']){
    const slow=delayed();response=slow.value;
    const work=svc.refreshBalance();await tick();
    const savedMember=member;
    if(change==='line')app.api_host='b.test';
    if(change==='replace')member={isLogin:true,memberInfo:{...initial}};
    if(change==='logout')member={isLogin:false};
    if(change==='day')svc.bind('2',app.api_host);
    slow.send(good);await work;assert.equal(updates,2);
    member=savedMember;app.api_host='a.test';
  }
  assert(!svc.read().balance && !svc.read().signed);
  assert.equal(calls.length,2);
  const cold=setup();cold.svc.bind('1',app.api_host,query);
  const n=count;await cold.svc.run();assert.equal(count,n);assert.equal(cold.calls.length,0);
  response={uid:1,coin:0,exp:'0'};await cold.svc.refreshBalance();
  assert.equal(cold.svc.read().balance.coin,0);assert.equal(cold.calls.length,0);
  assert.equal(cold.svc.read().balance.delta,null,'旧回执不能当成本次的余额基准');
  console.log('PASS 签到后同步会员资料、余额未变、延迟入账、零余额、重复点击、断网、错误账号与旧响应保护');
}
async function mounted(){
  records.clear();await prefs.set('auto',true);await prefs.set('popup',true);
  const calls=[];let signed=false,focused=false;
  const date=Number(core.dayAt(Date.now()).slice(8));
  client.fetchGet=(url,p,ok)=>{calls.push(url);ok({code:200,data:url==='daily'?fixture(signed,date):{list:[{title:'2025'},{title:'2026'}]}});};
  client.fetchPost=(url,p,ok)=>{calls.push(url);if(url==='post')signed=true;ok({code:200,data:url==='post'?{msg:'已签到'}:{list:[{month:'12',img:'/1.jpg'},{month:'11',img:''}]}});};
  const nav={isFocused:()=>focused,addListener:(e,f)=>{events['nav'+e]=f;return ()=>delete events['nav'+e];}};
  const info={img_host:'https://img.test',main_web_host:'example.test'};
  let tree,queries=0;
  const queryBalance=async uid=>{assert.equal(uid,'42');queries++;return {coin:123,exp:45,at:now};};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  await act(async()=>{tree=renderer.create(el(React.Fragment,null,
    el(ui.default,{navigation:nav,uid:'42',coin:123,info,dark:true,loginReady:true,queryBalance}),
    el(Activity,{uid:'42',info,active:false,dark:true}),el(prefs.Switches,{dark:true})));await tick();});
  assert(!calls.length);core.finishHome();await act(async()=>{await wait(710);});
  assert.deepEqual(calls,['daily','post','daily']);assert.equal(tree.root.findAllByType('Modal').length,0);
  await act(async()=>{focused=true;events.navfocus();await tick();});
  await act(async()=>{await wait(300);});
  const modal=()=>tree.root.findByType('Modal');act(()=>modal().props.onShow());
  assert(tree.root.findAllByType('Text').some(t=>String(t.props.children).includes('自动签到')));
  const press=label=>act(()=>{tree.root.findAllByType('Button').find(n=>n.props.accessibilityLabel===label).props.onPress();});
  assert.equal(queries,1);
  assert(tree.root.findAllByType('Text').some(t=>t.props.children==='余额 123 J币 · 经验 45'));
  assert(tree.root.findAllByType('Text').some(t=>t.props.children==='与签到前相比，J币余额未变'));
  await act(async()=>{await tree.root.findAllByType('Button').find(n=>n.props.accessibilityLabel==='刷新余额').props.onPress();});
  assert.equal(queries,2);assert.deepEqual(calls,['daily','post','daily']);
  press('查看立绘');assert.equal(tree.root.findByType(media.Preview).props.uri,'https://img.test/bg.jpg');
  const pad=tree.root.findAllByType('View').find(n=>n.props.onResponderMove);
  const touches=(a,b)=>({nativeEvent:{touches:[a,b].map(x=>({pageX:x,pageY:150}))}});
  pad.props.onResponderGrant(touches(120,220));pad.props.onResponderMove(touches(70,270));
  assert.equal(tree.root.findByType('AnimatedView').props.style[1].transform[2].scale.value,2);
  act(()=>modal().props.onRequestClose());assert.equal(tree.root.findAllByType(media.Preview).length,0);
  press('查看本月全签奖励');assert.equal(tree.root.findByType(media.Preview).props.uri,'https://example.test/gift.jpg');
  press('关闭');
  act(()=>modal().props.onRequestClose());assert.equal(tree.root.findAllByType('Modal').length,0);
  const switches=()=>tree.root.findAllByType('Switch');
  await act(async()=>{await switches()[0].props.onValueChange(false);});assert(!switches()[2].props.value);
  await act(async()=>{events.line();events.line();await tick();});
  assert.equal(calls.length,3);act(()=>tree.unmount());
  await act(async()=>{tree=renderer.create(el(Activity,{uid:'42',info,active:true}));await tick();});
  assert.deepEqual(calls.slice(3),['years','filter']);assert(tree.root.findAllByType('Text').some(t=>t.props.children==='未解锁'));
  press('12月全签礼');assert.equal(tree.root.findByType(media.Preview).props.uri,'https://img.test/1.jpg');
  act(()=>modal().props.onRequestClose());
  console.log('PASS 主题立绘、奖励图、双指缩放、逐层返回与已解锁月份预览');
  act(()=>tree.unmount());console.log('PASS 首屏调度、阅读页挂起、回主界面补弹、双入口同步和历史奖励按需加载');
}
exercise().then(balanceChecks).then(mounted).catch(e=>{console.error(e);process.exitCode=1;});
