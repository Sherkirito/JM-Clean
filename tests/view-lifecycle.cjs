const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const React=require('react'),{create,act}=require('react-test-renderer');
function load(name,modules,globals={}){
  const out={};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src',name+'.js'),'utf8'),{
    ...globals,__d(factory,id,deps){factory({},key=>modules[key]||{},null,null,null,out,deps);}
  });
  return out;
}
function home(){
  const requests=[];
  class Component{constructor(props){this.props=props;}setState(next){Object.assign(this.state,next);}}
  const Home=load('home',{
    55:{Component,createElement:(tag,props,...children)=>({tag,props,children})},
    648:{default:{fetchGet(url,params,ok,fail){const task={params,ok,fail,abort(){}};requests.push(task);return task;}}},
    809:{mainStyle:{}},2186:{withLayout:x=>x}
  }).default;
  const view=new Home({layout:{cols:2}});
  const retry=()=>view.render().children[2].props.ListFooterComponent.props.onPress();
  const newest=()=>requests[requests.length-1];
  view.refresh();newest().ok({data:[{id:1}]});
  view.load(false);newest().ok({data:[]});
  view.refresh();newest().fail();
  const n=requests.length;
  retry();assert.equal(requests.length,n+1);assert.equal(newest().params.page,0);
  newest().ok({data:[{id:2}]});
  assert.equal(view.state.latest.length,1);assert.equal(view.state.latest[0].id,2);
  view.load(false);newest().fail();retry();assert.equal(newest().params.page,10);
}
async function history(){
  const {updateHistory}=load('search-actions',{});
  let raw='[{"title":"A"}]';
  const store={async getItem(){return raw;},async setItem(k,v){raw=v;}};
  const first=updateHistory(store,rows=>[{title:'B'},...rows]);
  const second=updateHistory(store,rows=>[{title:'C'},...rows]);
  await Promise.all([first,second]);
  assert.equal(JSON.parse(raw).map(r=>r.title).join(','),'C,B,A');
  await assert.rejects(updateHistory({getItem:async()=>{throw Error('read failed');}},()=>[]));
  assert.equal(JSON.parse(raw).length,3);
  await updateHistory(store,()=>Array(10).fill({title:'x'}));
  assert.equal(JSON.parse(raw).length,5);
  await updateHistory(store,()=>[]);assert.equal(raw,'[]');
}
function memberNavigation(){
  const timers=[],listeners=new Set();
  class Component{constructor(props){this.props=props;}setState(next){Object.assign(this.state,next);}}
  const Member=load('member',{
    1:x=>({default:x}),155:()=>{},156:(C,methods)=>{methods.forEach(m=>C.prototype[m.key]=m.value);return C;},
    157:(C,P)=>{C.prototype=Object.create(P.prototype,{constructor:{value:C}});Object.setPrototypeOf(C,P);},
    159:(obj,ret)=>ret||obj,162:Object.getPrototypeOf,410:{connect:()=>C=>C},
    55:{Component,createRef:()=>({}),createElement:(tag,props,...children)=>({tag,props,children})},
    2:{StyleSheet:{create:x=>x},Platform:{OS:'android'}},729:{colors:{}},651:{lang:x=>x},2189:{user:()=>1},
    2186:{withLayout:x=>x},2185:{Books:'Books'},2022:'Inbox',1872:'Tabs'
  },{setTimeout:fn=>timers.push(fn)}).default;
  function find(node,tag){
    if(!node)return;
    if(node===tag || node.tag===tag)return node;
    for(const child of node.children||[]){const match=find(child,tag);if(match)return match;}
  }
  const navigation={addListener(event,fn){assert.equal(event,'focus');listeners.add(fn);return ()=>listeners.delete(fn);}};
  const view=new Member({Member:{isLogin:true},Setting:{info:{}},layout:{height:800},navigation,
    Notifications:{notifications:{comic_follow:2,site_notice:3}}});
  const tabs=()=>find(view.render(),'Tabs').props;
  view.componentDidMount();
  assert.equal(listeners.size,1);
  assert.equal(timers.length,0,'未读消息不能安排延迟跳页');
  assert.equal(view.state.activeTab,0);
  const downloads=tabs().tabs.findIndex(t=>find(t.content,'Books'));
  const inbox=tabs().tabs.findIndex(t=>find(t.content,'Inbox'));
  assert(downloads>=0 && inbox>=0 && downloads!==inbox);
  assert.equal(find(tabs().tabs[inbox].icon,5),5,'信箱仍显示未读总数');
  const active=()=>find(tabs().tabs[downloads].content,'Books').props.active;
  assert(!active());
  tabs().onChangeTab({i:downloads});assert(active());
  tabs().onChangeTab({i:inbox});assert(!active());assert.equal(view.state.activeTab,inbox);
  view.componentWillUnmount();assert.equal(listeners.size,0);
}
async function downloads(){
  const callbacks={},timers=new Set();
  let focused=false,reads=0,listener,finish,hold=false,snapshot;
  const navigation={isFocused:()=>focused,addListener(event,fn){callbacks[event]=fn;return ()=>delete callbacks[event];}};
  const AppState={currentState:'active',addEventListener(k,fn){assert(!listener);listener=fn;},
    removeEventListener(k,fn){assert.equal(listener,fn);listener=null;}};
  const storage={async mkdir(){},async writeFile(){},async unlink(){},async readFile(uri){
    if(uri.includes('/begin/'))return '{"value":true}';
    assert(uri.endsWith('/list'));reads++;
    if(hold)return new Promise(resolve=>{finish=()=>resolve('{"value":[]}');});
    return JSON.stringify({value:[{state:'running',stamp:reads}]});
  }};
  const lib=load('offline-library',{55:React,2:{AppState,Platform:{Version:30}},2118:storage},{
    setTimeout(fn,ms){assert.equal(ms,1250);timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);},setInterval,clearInterval
  });
  function Screen({active}){snapshot=lib.useRows(navigation,active);return null;}
  const screen=active=>React.createElement(Screen,{active});
  let tree;
  await act(async()=>{tree=create(screen(false));});
  assert.equal(reads,0);
  await act(async()=>{tree.update(screen(true));});
  assert.equal(reads,0);
  await act(async()=>{focused=true;callbacks.focus();callbacks.focus();});
  assert.equal(reads,1);assert.equal(timers.size,1);
  await act(async()=>{AppState.currentState='background';listener('background');});
  assert.equal(timers.size,0);
  await act(async()=>{AppState.currentState='active';listener('active');});
  assert.equal(reads,2);
  await act(async()=>{focused=false;callbacks.blur();});
  assert(!listener);assert.equal(timers.size,0);
  await act(async()=>{focused=true;hold=true;callbacks.focus();});
  await act(async()=>{
    const begun=lib.begin({});
    await new Promise(resolve=>setImmediate(resolve));
    hold=false;finish();await begun;
  });
  assert.equal(reads,4);assert.equal(snapshot.rows[0].stamp,4);assert.equal(timers.size,1);
  await act(async()=>{tree.update(screen(false));});
  assert(!listener);assert.equal(timers.size,0);assert.equal(Object.keys(callbacks).length,0);
  act(()=>tree.unmount());
}
(async()=>{
  home();memberNavigation();await history();await downloads();
  const {extract}=load('comment-learning',{651:{forMatching:x=>x}});
  assert(extract('请看这里👉👉👉@abcdef').some(x=>x.type==='handle'));
  assert(!extract('请看这里😀@abcdef').some(x=>x.type==='handle'));
  console.log('Passed home retry offsets, member navigation, stacked search history, visible download polling, submission races and comment separators.');
})().catch(e=>{console.error(e);process.exitCode=1;});
