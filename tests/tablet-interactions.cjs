// 从项目外的 NODE_PATH 加载 react@16.13.1 和 react-test-renderer@16.13.1。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const React=require('react'),renderer=require('react-test-renderer'),{act}=renderer,el=React.createElement;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const listeners=new Set(),keyboard={},positions=[];
class Value {
  constructor(value){this.value=value;}
  interpolate(){return this.value;}
  setValue(value){this.value=value;if(this.listener)this.listener({value});}
  addListener(fn){this.listener=fn;return 'frame';}
  removeListener(){this.listener=null;}
  stopAnimation(){}
}
const RN={
  View:'View',Text:'Text',TextInput:'TextInput',Slider:'Slider',ScrollView:'ScrollView',Modal:'Modal',
  TouchableOpacity:'Button',TouchableWithoutFeedback:'Overlay',StatusBar:'StatusBar',RefreshControl:'Refresh',
  StyleSheet:{create:v=>v,hairlineWidth:1},Easing:{out:x=>x,cubic:x=>x},
  Animated:{View:'Animation',Value,multiply:(x,k)=>x.value*k,timing:(value,opts)=>({start(fn){value.setValue(opts.toValue);if(fn)fn({finished:true});},stop(){}})},
  BackHandler:{addEventListener:()=>({remove(){}})},
  Keyboard:{addListener(name,fn){keyboard[name]=fn;return {remove(){delete keyboard[name];}};}},
  Dimensions:{
    get:()=>({width:787,height:1120}),
    addEventListener:(_,fn)=>{listeners.add(fn);return {remove:()=>listeners.delete(fn)};}
  },
  FlatList:class extends React.Component {
    scrollToIndex(opts){positions.push(opts.index);}
    render(){return el('List',this.props);}
  }
};
const calls=[];
const modules={
  55:React,2:RN,729:{colors:{secondary:'#ff7a00'}},810:{default:'Icon'},651:{lang:x=>x},
  2166:{default:'Chapters'},2167:{default:'Comments'},808:{default:'Header'},825:{},1654:{default:'Card'},
  1655:{},1639:{default:'Login'},1657:{default:'Footer'},805:{default:'Loading'},650:{API_FORUM_LIST:'list'},
  648:{default:{fetchGet:(_,query)=>{calls.push(query.mode);return {abort:()=>calls.push('abort')};}}},
  2171:{Manage:'Manage',withFilters:v=>v,visible:v=>v,rememberAuthors(){}},
  410:{connect:()=>C=>props=>el(C,Object.assign({Forum:{}},props))}
};
function load(name){
  const out={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),{
    __d(factory,id,deps){factory({},key=>modules[key],null,null,null,out,deps);modules[id]=out;},
    setTimeout,clearTimeout
  });
  return out;
}
const layout=load('layout'),metrics=load('window-metrics').default.window;
load('preferences');
const sheets=load('reader-auto-settings'),Drawer=load('reader-sheet').default;
load('swipe-tabs');load('reader-comment-feed');load('forum-comments');
const Forum=load('forum-screen').default;
const event=(width,height)=>({nativeEvent:{layout:{width,height}}});
let app;
const show=child=>act(()=>{const tree=el(layout.WindowRoot,null,child);if(app)app.update(tree);else app=renderer.create(tree);});
const rootSize=(w,h)=>act(()=>{app.root.findAllByType('View')[0].props.onLayout(event(w,h));});
(async()=>{
  const insets=[],record=(b,r)=>insets.push([b,r]);
  let saved;
  show(el(sheets.Sheet,{page:'cache',onInset:record},el(sheets.Cache,{cache:{keep:6,ahead:2},onSave:v=>{saved=v;}})));
  rootSize(787,1120);
  const input=()=>app.root.findAllByType('TextInput');
  const panel=()=>app.root.findAllByType('View').filter(n=>n.props.onLayout)[1];
  act(()=>{
    input()[0].props.onChangeText('80');input()[1].props.onChangeText('12');
    panel().props.onLayout(event(787,450));panel().props.onLayout(event(787,462));
  });
  rootSize(1120,787);
  act(()=>{for(const fn of listeners)fn();});
  assert.equal(metrics.width,1120);
  assert(layout.read().useRail && layout.read().detailSplit);
  await sleep(120);
  assert.deepEqual(insets.at(-1),[0,390]);
  rootSize(787,1120);
  act(()=>panel().props.onLayout(event(787,442)));
  assert.deepEqual(insets.at(-1),[442,0]);
  assert.deepEqual(input().map(n=>n.props.value),['80','12']);
  act(()=>app.root.findAllByType('Button').find(n=>n.props.accessibilityState).props.onPress());
  assert.equal(saved.keep,80);assert.equal(saved.ahead,12);
  rootSize(787,620);keyboard.keyboardDidShow();await sleep(170);
  assert.equal(layout.read().isLandscape,false);
  keyboard.keyboardDidHide();rootSize(787,1120);
  for(const stripRTL of [true,false]){
    const selected=[];
    show(el(sheets.Settings,{mode:'vertical',stripRTL,cache:{keep:6,ahead:2},background:'black',onMode:v=>selected.push(v)}));
    for(const label of ['单页','双页']){
      act(()=>{app.root.findAllByType('Button').find(n=>n.props.accessibilityLabel===label).props.onPress();});
    }
    assert.deepEqual(selected,stripRTL?['rtl','spread-rtl']:['horizontal','spread-ltr'],'退出条漫保留分页方向');
  }
  for(const kind of ['chapters','comments']){
    show(el(Drawer,{key:kind,kind,onInset:record,chapter:{},navigation:{isFocused:()=>true}}));
    const frame=()=>app.root.findAllByType('View').filter(n=>n.props.onLayout)[1];
    act(()=>frame().props.onLayout(event(787,1120)));
    assert.deepEqual(insets.at(-1),[851,0]);
    rootSize(1120,787);
    act(()=>frame().props.onLayout(event(1120,787)));
    assert.deepEqual(insets.at(-1),[0,440]);
    rootSize(787,1120);
    act(()=>frame().props.onLayout(event(787,1120)));
    assert.deepEqual(insets.at(-1),[851,0]);
  }
  // 模拟壳包的原生动画。动画能在屏幕上走完，但 JS 中仍可能是拖动到一半的旧值。
  const animations=[],timing=RN.Animated.timing;
  RN.Animated.timing=(v,opts)=>({start(done){animations.push({v,opts,done});},stop(){}});
  RN.PanResponder={create:panHandlers=>({panHandlers})};
  const pagerNode=()=>app.root.findAllByType('View').find(n=>n.props.onPanResponderGrant).props;
  const setWidth=w=>act(()=>app.root.findAllByType('View').filter(n=>n.props.onLayout)[1].props.onLayout(event(w,600)));
  function Tabs(){
    const [activeIndex,onChangeTab]=React.useState(0);
    return el(modules[2187].default,{activeIndex,onChangeTab,tabs:[0,1,2].map(key=>({key,title:String(key),render:()=>null}))});
  }
  show(el(Tabs));setWidth(360);
  const startDrag=dx=>act(()=>{
    pagerNode().onPanResponderGrant();
    pagerNode().onPanResponderMove(null,{dx});
  });
  const endDrag=dx=>act(()=>pagerNode().onPanResponderRelease(null,{dx,vx:0}));
  assert.equal(pagerNode().onMoveShouldSetPanResponderCapture(null,{dx:32,dy:60}),false);
  assert.equal(pagerNode().onMoveShouldSetPanResponderCapture(null,{dx:-34,dy:2}),true);
  assert.equal(pagerNode().onMoveShouldSetPanResponderCapture(null,{dx:-34,dy:2,numberActiveTouches:2}),false);
  startDrag(-180);endDrag(-180);
  assert.equal(animations.length,1);
  const first=animations[0],x=first.v;
  assert.equal(first.opts.toValue,-360);
  assert.equal(first.opts.duration,160,'拖到一半松手时按剩余距离缩短动画');
  assert.equal(first.opts.useNativeDriver,true);
  assert.equal(x.value,-180);
  first.done({finished:true});
  show(el(Tabs));
  assert.equal(animations.length,1);
  startDrag(-20);
  assert.equal(x.value,-380,'第二次拖动必须从已停稳的页边界开始');
  endDrag(-200);
  const second=animations[1];
  assert.equal(second.opts.toValue,-720);
  x.listener({value:-607});
  startDrag(15);
  assert.equal(x.value,-592,'动画中途改变方向时从最近一帧接手');
  second.done({finished:false});
  setWidth(800);endDrag(300);
  assert.equal(x.value,-1600,'旋转时取消旧手势，防止旧宽度下的松手事件切错页');
  assert.equal(animations.length,2);
  act(()=>app.root.findAllByType('Button')[1].props.onPress());
  assert.equal(animations.length,3);
  assert.equal(animations.at(-1).opts.toValue,-800);
  startDrag(-320);
  act(()=>pagerNode().onPanResponderMove(null,{dx:-410,numberActiveTouches:2}));
  endDrag(-420);
  assert.equal(animations.at(-1).opts.toValue,-800,'加入第二根手指时撤销本次横向切页');
  animations.at(-1).done({finished:true});
  startDrag(-84);endDrag(-84);
  assert.equal(animations.at(-1).opts.toValue,-800,'大屏小幅试探仍应回弹');
  assert(animations.at(-1).opts.duration<130);
  animations.at(-1).done({finished:true});
  startDrag(-185);endDrag(-185);
  assert.equal(animations.at(-1).opts.toValue,-1600,'平板慢拖无需横跨三分之一屏幕');
  RN.Animated.timing=timing;
  show(el(Forum));
  assert.equal(x.listener,null);
  assert.deepEqual(calls,[]);
  const pager=()=>app.root.findAllByType('View').filter(n=>n.props.onLayout)[1];
  act(()=>pager().props.onLayout(event(787,1000)));
  act(()=>pager().props.onLayout(event(1044,700)));
  assert.deepEqual(calls,['all','manhua','chat']);
  // 从查看完整讨论进入，保留原楼层，并加载同一漫画的其余评论。所有发帖请求只进入测试替身。
  const gets=[],posts=[];
  const client=modules[648].default;
  client.fetchGet=(url,params,ok,fail)=>{
    const req={url,params,ok,fail,abort(){this.aborted=true;}};
    gets.push(req);return req;
  };
  client.fetchPost=(url,params,ok,fail)=>posts.push({url,params,ok,fail});
  modules[650].API_COMBIC_DETAIL='detail';modules[650].API_COMMENT_SEND='reply';
  modules[2048]={default:'SecondaryHeader'};
  modules[2171].useFilters=()=>({state:{}});
  modules[2171].visible=v=>v.filter(item=>!item.hidden);
  Object.assign(RN,{Image:'Image',ActivityIndicator:'Loading',ToastAndroid:{show(){}}});
  RN.Keyboard.dismiss=()=>{};
  const Topic=load('comment-topic').default;
  const original={AID:87,CID:7,username:'甲',replys:[{CID:77},{AID:911,CID:78}]};
  const routeFor=(aid,cid)=>el(Topic,{route:{params:{aid,cid,topic:original}},loggedIn:true,host:'',navigation:{}});
  show(routeFor(9,7));
  assert.equal(gets.length,0,'编号不匹配不得回退到全站');
  show(routeFor(87,7));
  const comments=()=>app.root.findByType('List').props;
  const ids=()=>Array.from(comments().data,row=>row.item.CID);
  const replyTo=idx=>act(()=>comments().renderItem({item:comments().data[idx],index:idx}).props.children[1].props.onToggleReply());
  const page=(req,list,total)=>act(()=>req.ok({code:200,data:{list,total}}));
  assert.deepEqual(ids(),[7,77]);
  assert.deepEqual({...gets[1].params},{aid:'87',mode:'manhua',page:1});
  page(gets[1],[{AID:98,CID:8},{AID:'87',CID:9,username:'乙'},original,{AID:87,CID:10,hidden:true}],5);
  assert.deepEqual(ids(),[7,77,9]);
  act(()=>{comments().onScrollBeginDrag();comments().onEndReached();comments().onEndReached();});
  assert.equal(gets.length,3);assert.equal(gets[2].params.page,2);assert.equal(gets[2].params.aid,'87');
  page(gets[2],[original,{AID:87,CID:11}],5);
  assert.deepEqual(ids(),[7,77,9,11]);
  act(()=>input()[0].props.onChangeText('甲的草稿'));
  replyTo(2);
  assert.equal(input()[0].props.value,'');
  act(()=>input()[0].props.onChangeText('给乙的回复'));
  const send=app.root.findAllByType('Button').at(-1).props.onPress;
  act(()=>{send();send();});
  assert.equal(posts.length,1);
  assert.deepEqual({...posts[0].params},{aid:'87',comment_id:'9',comment:'给乙的回复'});
  act(()=>posts[0].fail());
  assert.equal(input()[0].props.value,'给乙的回复');
  replyTo(0);assert.equal(input()[0].props.value,'甲的草稿');
  act(()=>comments().onRefresh());act(()=>gets.at(-1).fail());
  assert.deepEqual(ids(),[7,77,9,11]);
  assert.equal(gets.at(-1).params.aid,'87');
  const books=Array.from({length:40},(_,id)=>({id}));
  const grid=(width,cols,data)=>el(layout.AnchoredList,{gridWidth:width,numColumns:cols,data});
  show(grid(787,5,books));
  act(()=>app.root.findByType('List').props.onViewableItemsChanged({viewableItems:[{index:20,item:books[20]}]}));
  show(grid(1044,6,books.slice(3)));
  await sleep(110);
  assert.deepEqual(positions,[2]);
  show(grid(787,5,books));
  act(()=>app.root.findByType('List').props.onScrollBeginDrag());
  await sleep(110);
  assert.deepEqual(positions,[2]);
  // 被阅读器盖住的页面不在后台重排，返回页面时一次追上窗口尺寸。
  let focused=true,focus,frame;
  const navigation={isFocused:()=>focused,addListener:(name,fn)=>{assert.equal(name,'focus');focus=fn;return ()=>{focus=null;};}};
  function Child(){frame=layout.useLayout(true);return null;}
  const Screen=layout.withLayout(()=>el(Child),true);
  show(el(Screen,{navigation}));
  assert.equal(frame.width,787);
  focused=false;rootSize(1120,787);
  assert.equal(frame.width,787);
  focused=true;act(()=>focus());
  assert.equal(frame.width,1120);
  rootSize(787,1120);
  assert.equal(frame.width,787);
  // 书卡首次展示不创建弹窗。关闭时保留过渡，过渡完成后移除原生监听。
  Object.assign(RN,{Image:'Image',TouchableHighlight:'Highlight',Button:'NativeButton',Platform:{OS:'android'}});
  function Picker(){return null;}
  Picker.Item='Option';
  Object.assign(modules,{
    1:x=>x && x.__esModule?x:{default:x},155:()=>{},156:(C,methods)=>{methods.forEach(m=>C.prototype[m.key]=m.value);return C;},
    157:(C,P)=>{C.prototype=Object.create(P.prototype,{constructor:{value:C}});Object.setPrototypeOf(C,P);},
    159:(obj,ret)=>ret || obj,162:Object.getPrototypeOf,410:{connect:()=>C=>C},
    810:'Icon',827:'CardModal',1425:{},1426:{},1429:{Picker,Form:'Form'}
  });
  const subscribers=new Set(),reads=[];
  modules[2164]={default:'HistoryCover'};
  modules[2161]={subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn);}};
  RN.AsyncStorage={getItem:key=>new Promise((resolve,reject)=>reads.push({key,resolve,reject}))};
  const Card=load('album-card').default;
  show(el(Card,{item:{id:1,title:'样例'},Favorite:{},History:{},Setting:{info:{img_host:''}},cardActionType:'removeHistory'}));
  assert.equal(focus,null);
  const card=app.root.findByType(Card).instance;
  const modals=()=>app.root.findAllByType('CardModal');
  for(const open of [()=>app.root.findAllByType('Button')[0].props.onLongPress(),()=>card.setModalFileState(true)]){
    assert.equal(modals().length,0);
    act(open);assert.equal(modals().length,1);assert.equal(modals()[0].props.isVisible,true);
    act(()=>modals()[0].props.onBackButtonPress());
    assert.equal(modals()[0].props.isVisible,false);
    act(()=>modals()[0].props.onModalHide());
    assert.equal(modals().length,0);
  }
  // 书卡复用、重置和备份恢复可能让异步查询逆序完成。
  const favorite=id=>el(Card,{item:{id,title:'示例',latest_ep:'5'},is_favorite:true,
    Favorite:{},History:{},Setting:{info:{img_host:''}}});
  const notify=(book,album)=>{for(const fn of subscribers)fn(1,book,album);};
  const progress=()=>app.root.findByType(Card).findAllByType('Text').at(-1).children.join('');
  assert.equal(subscribers.size,0);
  show(favorite(100));
  assert.equal(reads[0].key,'last_viewed_chapter_100');
  await act(async()=>{reads.shift().resolve('3');});
  assert.equal(progress(),'3/5');
  notify('200');
  assert.equal(reads.length,0,'其他书更新不应触发读取');
  notify('100');
  const late=reads.shift();
  notify(100);
  await act(async()=>{reads.shift().resolve(null);});
  await act(async()=>{late.resolve('3');});
  assert.equal(progress(),'未讀/5','旧回调不得覆盖重置后的未读状态');
  notify();
  await act(async()=>{reads.shift().resolve('2');});
  assert.equal(progress(),'2/5');
  notify('101','100');
  const old=reads.shift();
  show(favorite('200'));
  assert.equal(subscribers.size,1);
  assert.equal(reads[0].key,'last_viewed_chapter_200');
  assert.notEqual(progress(),'2/5');
  await act(async()=>{reads.shift().reject(Error('读取失败'));old.resolve('4');});
  assert.equal(progress(),'—/5');
  notify('200');
  await act(async()=>{reads.shift().resolve('1');});
  assert.equal(progress(),'1/5');
  show(el(Card,{item:{id:'200',title:'示例'},readingProgress:'第 3 页',
    Favorite:{},History:{},Setting:{info:{img_host:''}}}));
  assert.equal(app.root.findByType('HistoryCover').props.item.id,'200');
  assert.equal(subscribers.size,0);
  show(favorite('100'));
  assert.equal(subscribers.size,1);
  act(()=>app.unmount());
  await act(async()=>{reads.shift().resolve('5');});
  assert.equal(subscribers.size,0);
  assert.equal(listeners.size,0);
  assert.deepEqual(Object.keys(keyboard),[]);
  console.log('PASS 根视图旋转、旧尺寸通知、键盘、草稿、面板避让、首屏请求、切页中断、同漫画评论分页、定向回复、列表定位、后台页面、书卡弹窗、收藏进度竞态和历史封面');
})().catch(err=>{console.error(err);process.exitCode=1;});
