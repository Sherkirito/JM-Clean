// 从项目外的 NODE_PATH 加载 react@16.13.1 和 react-test-renderer@16.13.1。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const React=require('react'),renderer=require('react-test-renderer'),{act}=renderer,el=React.createElement;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const listeners=new Set(),keyboard={},positions=[];
class Value {
  constructor(value){this.value=value;}
  interpolate(){return this.value;}
  setValue(value){this.value=value;}
  stopAnimation(){}
}
const RN={
  View:'View',Text:'Text',TextInput:'TextInput',Slider:'Slider',ScrollView:'ScrollView',Modal:'Modal',
  TouchableOpacity:'Button',TouchableWithoutFeedback:'Overlay',StatusBar:'StatusBar',RefreshControl:'Refresh',
  StyleSheet:{create:v=>v,hairlineWidth:1},Easing:{out:x=>x,cubic:x=>x},
  Animated:{View:'Animation',Value,timing:(value,opts)=>({start(fn){value.setValue(opts.toValue);if(fn)fn({finished:true});},stop(){}})},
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
  show(el(Forum));
  assert.deepEqual(calls,[]);
  const pager=()=>app.root.findAllByType('View').filter(n=>n.props.onLayout)[1];
  act(()=>pager().props.onLayout(event(787,1000)));
  act(()=>pager().props.onLayout(event(1044,700)));
  assert.deepEqual(calls,['all','manhua','chat']);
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
  act(()=>app.unmount());
  assert.equal(listeners.size,0);
  assert.deepEqual(Object.keys(keyboard),[]);
  console.log('PASS 根视图旋转、旧尺寸通知、键盘、草稿、面板避让、首屏请求、列表定位、后台页面和书卡弹窗');
})().catch(err=>{console.error(err);process.exitCode=1;});
