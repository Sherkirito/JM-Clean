// 从项目外的 NODE_PATH 加载 react@16.13.1 和 react-test-renderer@16.13.1。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const React=require('react'),renderer=require('react-test-renderer'),{create,act}=renderer,el=React.createElement;

const db=new Map();
const pulses=new Set();
function advanceBridge(){for(const callback of [...pulses])callback();}
let failWrite=false,failRead=false,waitForWrite=null,waitForRead=null;
const alerts=[],toasts=[],navigates=[];
const storage={
  async getItem(k){
    if(failRead && k==='series_latest_view_100'){failRead=false;throw Error('read failed');}
    const value=db.has(k)?db.get(k):null;
    if(waitForRead && k==='series_history_100')await waitForRead;
    return value;
  },
  async setItem(k,v){db.set(k,v);},
  async removeItem(k){db.delete(k);},
  async multiGet(keys){return keys.map(k=>[k,db.has(k)?db.get(k):null]);},
  async multiSet(items){
    if(failWrite){failWrite=false;throw Error('write failed');}
    if(waitForWrite)await waitForWrite;
    items.forEach(([k,v])=>db.set(k,v));
  },
  async multiRemove(keys){keys.forEach(k=>db.delete(k));}
};
const RN={
  View:'View',Text:'Text',Image:'Image',ImageBackground:'ImageBackground',ScrollView:'ScrollView',
  TouchableOpacity:'Button',TouchableHighlight:'Highlight',Button:'NativeButton',Platform:{OS:'android'},
  AsyncStorage:storage,
  StyleSheet:{create:x=>x},
  Animated:{Value:class{constructor(v){this.value=v;}}},
  Alert:{alert(title,message,buttons,options){alerts.push({title,message,buttons,options});}},
  ToastAndroid:{SHORT:0,show(msg){toasts.push(msg);}}
};
function Picker(){return null;}
Picker.Item='Option';
const modules={
  1:x=>x && x.__esModule?x:{default:x},
  155:()=>{},
  156:(C,methods)=>{methods.forEach(m=>C.prototype[m.key]=m.value);return C;},
  157:(C,P)=>{C.prototype=Object.create(P.prototype,{constructor:{value:C}});Object.setPrototypeOf(C,P);},
  159:(obj,ret)=>ret || obj,
  162:Object.getPrototypeOf,
  410:{connect:()=>C=>C},
  440:{
    awrap:v=>v,
    async(gen){
      const ctx={prev:0,next:0,sent:undefined,stop(){this._done=true;return this.result;}};
      return (async()=>{
        while(!ctx._done){
          const res=gen(ctx);
          if(res && typeof res.then==='function')ctx.sent=await res;
          else if(!ctx._done)ctx.sent=res;
        }
        return ctx.sent;
      })();
    }
  },
  55:React,
  2:RN,
  648:{default:{}},
  650:{API_COIN_BUY_COMICS:'buy'},
  651:{lang:x=>x},
  718:{window:{width:390,height:844}},
  729:{colors:{secondary:'#ff7a00',primary:'#ffffff',backgroundDark:'#121212',textPrimaryDark:'#ffffff',tertiary:'#777',main:'#222'}},
  810:'Icon',
  825:{navigate:(name,params)=>navigates.push({name,params}),push:(name,params)=>navigates.push({name,params})},
  827:'CardModal',
  1425:{},
  1426:{},
  1429:{Picker,Form:'Form'},
  1636:'LinearGradient',
  2062:{default:{open(){}}},
  2180:{Controls:()=>el('Controls')},
  2184:{status:()=>''},
  2186:{useLayout:()=>({width:390,detailSplit:false,readerSideDrawer:false}),shelfMetrics:()=>({cardWidth:120}),tabAvailWidth:()=>390}
};
function load(name){
  const out={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),{
    setInterval(fn,ms){assert(ms>0 && ms<=200);pulses.add(fn);return fn;},
    clearInterval(fn){pulses.delete(fn);},
    __d(factory,id,deps){factory({},k=>modules[k]||{},null,null,null,out,deps);modules[id]=out;}
  });
  return out;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const flush=async()=>{await act(async()=>{await tick();await tick();await tick();});};

(async()=>{
  const history=load('history-store');
  const DetailHistory=load('detail-history').default;
  const DetailDirectory=load('detail-directory').default;
  const ReaderChapters=load('reader-chapters').default;
  const AlbumCard=load('album-card').default;

  const book={
    id:'100',series_id:'100',name:'测试连载',author:['作者'],
    series:[{id:'101',sort:1,name:'第1话'},{id:'102',sort:2,name:'第2话'},{id:'103',sort:3,name:'第3话'}]
  };
  await history.open({id:'100',chapter:'101',title:'测试连载',total:20,episode:1});
  await history.open({id:'100',chapter:'102',title:'测试连载',total:20,episode:2});
  await history.open({id:'100',chapter:'103',title:'测试连载',total:20,episode:3});
  history.save('101',19);history.save('102',18);history.save('103',7);
  await history.flush();

  const routeParams={historyChapter:'103'};
  const navigation={setParams:patch=>Object.assign(routeParams,patch)};
  const viewFor=(splitPane,historyChapter,data=book)=>el(RN.View,null,
    el(DetailHistory,{data,preview_image:'',Setting:{info:{}},backgroundHeight:260,splitPane,historyChapter,navigation}),
    el(DetailDirectory,{data,navigation:modules[825],showDefault:false}),
    el(ReaderChapters,{chapter:{id:'101',series_id:'100',series:book.series},onSelect(){}}),
    el(AlbumCard,{item:{id:'100',title:'测试连载',latest_ep:'3'},is_favorite:true,Favorite:{},History:{},Setting:{info:{img_host:''}}})
  );

  let tree;
  await act(async()=>{tree=create(viewFor(false,routeParams.historyChapter));});
  await flush();

  const findBtn=label=>tree.root.findAllByType('Button').find(b=>b.props.accessibilityLabel===label);
  const textStyle=(node)=>{const s=node.props.style;return Array.isArray(s)?Object.assign({},...s.filter(Boolean)):(s||{});};
  const orangeChapters=()=>{
    const dir=tree.root.findByType(DetailDirectory);
    return dir.findAllByType('Text').filter(t=>textStyle(t).color==='#ff7a00' && /第\d+话/.test(String(t.props.children))).length;
  };
  const readerOrange=()=>{
    const rc=tree.root.findByType(ReaderChapters);
    return rc.findAllByType('Text').filter(t=>textStyle(t).color==='#ff7a00').length;
  };
  const favText=()=>{
    const card=tree.root.findByType(AlbumCard);
    return card.findAllByType('Text').map(t=>Array.isArray(t.props.children)?t.props.children.join(''):String(t.props.children)).join('|');
  };

  failRead=true;
  await act(async()=>{history.notify();await tick();});
  assert.equal(findBtn('重置进度'),undefined);
  await act(async()=>{await findBtn('读取进度失败，点此重试').props.onPress();});
  assert(findBtn('继续阅读'));
  assert(findBtn('重置进度'));
  assert.equal(findBtn('从头开始'),undefined);
  assert.equal(orangeChapters(),3,'重置前 3 话均应显示橘红色已读标记');
  assert.equal(readerOrange(),2,'阅读器目录未选中的 2 话应显示橘红色已读标记');
  assert(favText().includes('3/3'),'收藏卡片应显示上次看到第 3 话');

  // 点击重置进度先弹二次确认；点取消不修改任何数据。
  act(()=>{
    findBtn('重置进度').props.onPress();
    findBtn('重置进度').props.onPress();
  });
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].title,'重置进度');
  assert.match(alerts[0].message,/收藏和已下载的内容会保留/);
  assert.equal(alerts[0].buttons[0].text,'取消');
  assert.equal(alerts[0].buttons[1].text,'确认重置');
  act(()=>alerts[0].buttons[0].onPress());
  await act(async()=>{await alerts[0].buttons[1].onPress();});
  act(()=>findBtn('重置进度').props.onPress());
  assert.equal(alerts.length,2);
  act(()=>alerts.at(-1).options.onDismiss());
  assert.equal(await history.position('102'),18,'未确认前不得清除进度');
  assert.equal(pulses.size,0,'取消不应启动定时器');
  assert.equal(orangeChapters(),3);

  // 模拟事务写入失败，旧记录仍能继续阅读，按钮恢复可重试。
  failWrite=true;
  act(()=>findBtn('重置进度').props.onPress());
  await act(async()=>{await alerts.at(-1).buttons[1].onPress();await tick();});
  assert.equal(alerts.at(-1).title,'重置失败');
  advanceBridge();assert.equal(pulses.size,0,'失败后应停止唤醒');
  assert.equal(findBtn('重置进度').props.disabled,false);
  assert.equal(findBtn('继续阅读').props.disabled,false);
  assert.equal(await history.position('102'),18);
  assert.equal(toasts.length,0);

  // 重置期间即使触发旧事件，主入口和目录也不能进入阅读器。
  let releaseWrite;
  waitForWrite=new Promise(resolve=>{releaseWrite=resolve;});
  const oldRead=findBtn('继续阅读').props.onPress,oldChapter=findBtn('第2话  第2话').props.onPress;
  act(()=>findBtn('重置进度').props.onPress());
  const confirm=alerts.at(-1).buttons[1].onPress;
  let completed;
  await act(async()=>{completed=confirm();await confirm();await tick();});
  advanceBridge();assert.equal(pulses.size,1,'静止等待写入期间只保留一个桥接定时器');
  assert.equal(findBtn('继续阅读').props.disabled,true);
  assert.equal(findBtn('正在重置').props.disabled,true);
  assert.equal(findBtn('第2话  第2话').props.disabled,true);
  act(()=>{oldRead();oldChapter();});
  assert.equal(navigates.length,0);
  // 双栏重排后重新挂载的按钮同样要阻止进入阅读器。
  await act(async()=>{tree.update(viewFor(true,routeParams.historyChapter));await tick();});
  assert.equal(findBtn('正在重置').props.disabled,true);
  await act(async()=>{releaseWrite();await completed;await tick();});
  advanceBridge();assert.equal(pulses.size,0,'提交后应停止唤醒');
  waitForWrite=null;
  await flush();

  for(const ch of ['101','102','103'])assert.equal(await history.position(ch),0,'第 '+ch+' 话页码应清零');
  assert.equal(db.has('series_history_100'),false);
  assert.equal(db.has('series_latest_view_100'),false);
  assert.equal(db.has('last_viewed_chapter_100'),false);
  assert.equal(routeParams.historyChapter,undefined,'应清除路由中的 historyChapter 防止回魂');
  assert.equal((await history.list()).length,0,'本机观看记录应移除本书');
  assert(findBtn('开始阅读'));
  assert.equal(findBtn('重置进度'),undefined,'重置后应隐藏重置进度按钮');
  assert.equal(orangeChapters(),0,'目录橘红色已读标记应全部清除');
  assert.equal(readerOrange(),0,'阅读器目录已读标记应全部清除');
  assert(favText().includes('未讀/'),'收藏卡片应恢复为未读状态');
  assert.equal(toasts.at(-1),'已重置本书阅读进度');
  assert.equal(toasts.length,1);
  assert.equal(findBtn('第2话  第2话').props.disabled,false);
  act(()=>oldRead());
  assert.equal(navigates.length,0);

  // 从系统保留的旧路由重新挂载，不得用旧参数覆盖已经清空的进度。
  await act(async()=>{tree.update(viewFor(false,'103'));await tick();});
  assert(findBtn('开始阅读'));
  assert.equal(findBtn('重置进度'),undefined);

  // 点击开始阅读应从第 1 话打开，且不带 restartChapter / fromHistory。
  act(()=>findBtn('开始阅读').props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(navigates.at(-1))),{name:'Chapter',params:{id:'101'}});

  // 平板双栏 splitPane 同样渲染「重置进度」并能清空。
  await history.open({id:'100',chapter:'102',title:'测试连载',total:20,episode:2});
  history.save('102',9);await history.flush();
  db.delete('series_latest_view_100');
  await act(async()=>{tree.update(viewFor(true,'102'));});
  await flush();
  assert(findBtn('继续阅读'),'旧格式只有本机索引时仍能从正确章节继续');
  act(()=>findBtn('继续阅读').props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(navigates.at(-1))),{name:'Chapter',params:{id:'102',fromHistory:true}});
  assert(findBtn('重置进度'));
  // 同一实例中延迟返回的旧读取不能恢复已读标记或「继续阅读」。
  assert.equal(orangeChapters(),1);
  let releaseRead;
  waitForRead=new Promise(resolve=>{releaseRead=resolve;});
  act(()=>history.notify());
  waitForRead=null;
  act(()=>findBtn('重置进度').props.onPress());
  await act(async()=>{await alerts.at(-1).buttons[1].onPress();releaseRead();});
  await flush();
  assert.equal(await history.position('102'),0);
  assert.equal(orangeChapters(),0);
  assert(findBtn('开始阅读'));
  assert.equal(findBtn('重置进度'),undefined);

  // 离线部分下载：只下载第 1 话，但 latestViewId 是未下载的第 5 话，仍应显示重置进度并清掉全部历史。
  const offlineBook={
    id:'500',series_id:'500',offline:true,name:'离线书',
    series:[{id:'501',sort:1,name:'第1话',localRow:{state:'ready'}}]
  };
  db.set('series_history_500',JSON.stringify({0:[501,505]}));
  db.set('series_latest_view_500','505');
  db.set('jm2clean.history.page.501','4');
  db.set('jm2clean.history.page.505','12');
  const openLocalCalls=[];
  const openLocalChapter=(item,restart)=>openLocalCalls.push({id:item.id,restart});
  await act(async()=>{
    tree.update(el(RN.View,null,
      el(DetailHistory,{data:offlineBook,preview_image:'',Setting:{info:{}},backgroundHeight:260,splitPane:false,openLocalChapter}),
      el(DetailDirectory,{data:offlineBook,openLocalChapter,showDefault:false})));
  });
  await flush();
  assert(findBtn('开始阅读'));
  assert(findBtn('重置进度'),'离线书虽未下载最新话但有已读记录，仍应显示重置进度');
  const oldOffline=findBtn('第1话  第1话').props.onPress;
  act(()=>findBtn('重置进度').props.onPress());
  waitForWrite=new Promise(resolve=>{releaseWrite=resolve;});
  await act(async()=>{completed=alerts.at(-1).buttons[1].onPress();await tick();});
  assert.equal(findBtn('第1话  第1话').props.disabled,true);
  act(()=>oldOffline());
  assert.equal(openLocalCalls.length,0);
  await act(async()=>{releaseWrite();await completed;});
  waitForWrite=null;
  await flush();
  assert.equal(await history.position('501'),0);
  assert.equal(await history.position('505'),0);
  assert.equal(db.has('series_history_500'),false);
  assert.equal(db.has('series_latest_view_500'),false);
  assert.equal(findBtn('重置进度'),undefined);
  act(()=>findBtn('开始阅读').props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(openLocalCalls)),[{id:'501',restart:false}]);
  act(()=>findBtn('第1话  第1话').props.onPress());
  assert.equal(openLocalCalls.length,2);
  assert.equal(openLocalCalls.at(-1).id,'501');

  // 单话漫画重置测试
  const single={id:'700',series_id:'0',name:'单篇',series:[]};
  await history.open({id:'700',chapter:'700',title:'单篇',total:10});
  history.save('700',6);await history.flush();
  await act(async()=>{
    tree.update(el(DetailHistory,{data:single,preview_image:'',Setting:{info:{}},backgroundHeight:260,splitPane:false}));
  });
  await flush();
  assert(findBtn('继续阅读'));
  assert(findBtn('重置进度'));
  // 切换详情后旧弹窗不能清除新书或旧书的进度，路由参数更新失败也不能误报重置失败。
  act(()=>findBtn('重置进度').props.onPress());
  const stale=alerts.at(-1).buttons[1].onPress;
  await history.open({id:'800',chapter:'801',title:'另一书',total:20});
  history.save('801',7);await history.flush();
  await act(async()=>{tree.update(el(DetailHistory,{data:{id:'800',series:[{id:'801'}]}}));await tick();});
  await act(async()=>{await stale();});
  assert.equal(await history.position('700'),6);
  assert.equal(await history.position('801'),7);
  await act(async()=>{tree.update(el(DetailHistory,{data:single,historyChapter:'700',navigation:{setParams(){throw Error('route gone');}}}));await tick();});
  act(()=>findBtn('重置进度').props.onPress());
  const before=alerts.length;
  await act(async()=>{alerts.at(-1).buttons[1].onPress();await tick();await tick();await tick();});
  await flush();
  assert.equal(alerts.length,before);
  assert.equal(await history.position('801'),7);
  assert.equal(await history.position('700'),0);
  assert.equal(db.has('series_history_700'),false);
  assert.equal(findBtn('重置进度'),undefined);

  act(()=>tree.unmount());
  advanceBridge();assert.equal(pulses.size,0);
  console.log('PASS detail-history 重置进度二次确认、取消/失败重试、全章页码清零、目录与阅读器橘红高亮清除、historyChapter 防回魂、收藏卡片同步、平板双栏、离线部分下载与单话漫画');
})().catch(err=>{console.error(err);process.exitCode=1;});
