__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]);
  const ContentWidthContext=React.createContext?React.createContext(null):{Provider:({children})=>children};
  // 旧版 Android 的 Dimensions 可能停在启动方向。根视图量出后，以实际窗口为准。
  const ScreenWindow=React.createContext?React.createContext(null):null;
  const observers=new Set();
  let measured=null;
  function currentWindow(){
    if(measured)return measured;
    const d=RN && RN.Dimensions && typeof RN.Dimensions.get==='function'?RN.Dimensions.get('window'):null;
    const width=d && d.width>0?d.width:390;
    const height=d && d.height>0?d.height:844;
    return {width,height};
  }
  function measure(width,height){
    if(!(width>0 && height>0) || !Number.isFinite(width) || !Number.isFinite(height))return;
    if(measured && measured.width===width && measured.height===height)return;
    measured={width,height};
    observers.forEach(fn=>fn());
  }
  function WindowRoot({children}){
    const pending=React.useRef({keyboard:false,timer:0}).current;
    React.useEffect(()=>{
      const show=RN.Keyboard.addListener('keyboardDidShow',()=>{pending.keyboard=true;clearTimeout(pending.timer);});
      const hide=RN.Keyboard.addListener('keyboardDidHide',()=>{pending.keyboard=false;});
      return ()=>{show.remove();hide.remove();clearTimeout(pending.timer);measured=null;};
    },[]);
    function onLayout(ev){
      const {width,height}=ev.nativeEvent.layout;
      clearTimeout(pending.timer);
      // adjustResize 弹出键盘时只压低高度，避免误切为横屏。分屏拖动仍以布局结果为准。
      if(measured && Math.abs(width-measured.width)<1 && measured.height-height>100){
        if(!pending.keyboard)pending.timer=setTimeout(()=>measure(width,height),140);
      }else measure(width,height);
    }
    return React.createElement(RN.View,{style:{flex:1},onLayout},children);
  }
  function gridCols(availWidth){
    const w=Math.max(0,Number(availWidth)||0);
    if(w<520)return 3;
    if(w<720)return 4;
    if(w<940)return 5;
    if(w<1240)return 6;
    return 7;
  }
  function cardMetrics(availWidth,pad){
    const w=Math.max(240,Number(availWidth)||390),p=pad==null?6:pad;
    const cols=gridCols(w);
    const cardWidth=Math.floor((w-p*2)/cols);
    const coverHeight=Math.round(Math.max(80,cardWidth-6)*4/3);
    const rowHeight=coverHeight+76;
    return {cols,cardWidth,coverHeight,rowHeight};
  }
  function shelfMetrics(availWidth){
    const w=Math.max(240,Number(availWidth)||390);
    if(w<520){
      const cardWidth=Math.round(w*0.32);
      const coverHeight=Math.round(Math.max(80,cardWidth-6)*4/3);
      return {cardWidth,coverHeight,visibleCount:3};
    }
    const cardWidth=Math.min(168,Math.max(140,Math.floor((w-16)/6.3)));
    const coverHeight=Math.round(Math.max(80,cardWidth-6)*4/3);
    const visibleCount=Math.max(4,Math.ceil(w/cardWidth)+1);
    return {cardWidth,coverHeight,visibleCount};
  }
  function compute(width,height,contentWidthOverride){
    const w=Math.max(240,Number(width)||390),h=Math.max(240,Number(height)||844);
    const isLandscape=w>h,shortEdge=Math.min(w,h);
    const isTablet=shortEdge>=600,isWide=w>=600;
    const useRail=isLandscape && w>=680,railWidth=useRail?76:0;
    const availWidth=contentWidthOverride>0?contentWidthOverride:w;
    const grid=cardMetrics(availWidth,6),shelf=shelfMetrics(availWidth);
    const detailSplit=isLandscape && w>=720;
    const readerSideSheet=isLandscape && w>=720;
    const readerSideSheetWidth=readerSideSheet?Math.min(390,Math.round(w*0.36)):0;
    const readerSideDrawer=isLandscape && w>=700;
    const readerSideDrawerWidth=readerSideDrawer?Math.min(440,Math.round(w*0.42)):0;
    const modalWidth=max=>{
      const limit=max||480;
      return availWidth>=600?Math.min(limit,Math.round(availWidth*0.82)):undefined;
    };
    return {
      width:w,height:h,availWidth,isLandscape,shortEdge,isTablet,isWide,
      useRail,railWidth,cols:grid.cols,cardWidth:grid.cardWidth,
      coverHeight:grid.coverHeight,rowHeight:grid.rowHeight,
      shelfWidth:shelf.cardWidth,shelfCoverHeight:shelf.coverHeight,shelfVisible:shelf.visibleCount,
      detailSplit,readerSideSheet,readerSideSheetWidth,readerSideDrawer,readerSideDrawerWidth,
      modalWidth
    };
  }
  function read(contentWidthOverride){
    const w=currentWindow();
    return compute(w.width,w.height,contentWidthOverride);
  }
  function tabAvailWidth(){
    const w=currentWindow(),m=compute(w.width,w.height,0);
    return m.useRail?Math.max(320,w.width-m.railWidth):w.width;
  }
  function subscribe(listener){
    const D=RN && RN.Dimensions;
    const notify=()=>listener(read());
    const handler=()=>{if(!measured)notify();};
    observers.add(notify);
    const sub=D && typeof D.addEventListener==='function'?D.addEventListener('change',handler):null;
    return ()=>{
      observers.delete(notify);
      if(!D)return;
      if(sub && typeof sub.remove==='function')sub.remove();
      else if(typeof D.removeEventListener==='function')D.removeEventListener('change',handler);
    };
  }
  function useLayout(inMainTab,navigation){
    const parent=ScreenWindow && React.useContext(ScreenWindow);
    const ctxWidth=React.useContext(ContentWidthContext);
    const override=inMainTab && ctxWidth>0?ctxWidth:0;
    const [win,setWin]=React.useState(currentWindow);
    React.useLayoutEffect(()=>{
      // 子组件跟随所属页面。页面被覆盖时延后重排，返回时直接取最新宽高。
      if(parent)return;
      const track=navigation && typeof navigation.isFocused==='function' && typeof navigation.addListener==='function';
      const sync=()=>{
        if(track && !navigation.isFocused())return;
        const next=currentWindow();
        setWin(prev=>prev.width===next.width && prev.height===next.height?prev:next);
      };
      const off=subscribe(sync),focus=track && navigation.addListener('focus',sync);
      sync();
      return ()=>{off();if(typeof focus==='function')focus();};
    },[!!parent,navigation]);
    const size=parent||win;
    return React.useMemo(()=>compute(size.width,size.height,override),[size.width,size.height,override]);
  }
  // 首页自己组行；历史和下载由 FlatList 组行。换列时用第一本可见书的 ID 找到新行。
  function AnchoredList({gridWidth,rowIds,...props}){
    const list=React.useRef(null);
    const store=React.useRef({width:gridWidth,anchor:null,pending:false,retry:0,timer:0}).current;
    const cols=props.numColumns || 1;
    const ids=rowIds || (item=>[String(item.id)]);
    const onVisible=React.useCallback(({viewableItems})=>{
      if(store.pending || !viewableItems.length)return;
      const first=viewableItems[0];
      store.anchor=first.index>0?ids(first.item)[0]:null;
    },[rowIds]);
    function cancel(){
      clearTimeout(store.timer);
      store.pending=false;
    }
    function restore(){
      if(!store.pending || !list.current)return;
      const index=store.data.findIndex(item=>ids(item).includes(store.anchor));
      if(index<0){cancel();return;}
      store.pending=false;
      list.current.scrollToIndex({index:Math.floor(index/cols),animated:false});
    }
    function onFailed({index,averageItemLength}){
      if(!list.current || store.retry++>=3)return;
      store.pending=true;
      if(averageItemLength>0)list.current.scrollToOffset({offset:averageItemLength*index,animated:false});
      clearTimeout(store.timer);
      store.timer=setTimeout(restore,120);
    }
    store.data=props.data;
    React.useLayoutEffect(()=>{
      if(store.width===gridWidth)return;
      store.width=gridWidth;
      cancel();
      if(store.anchor==null)return;
      store.pending=true;store.retry=0;
      store.timer=setTimeout(restore,70);
    },[gridWidth,cols]);
    React.useEffect(()=>cancel,[]);
    return React.createElement(RN.FlatList,Object.assign({},props,{
      key:String(cols),ref:list,onViewableItemsChanged:onVisible,onScrollToIndexFailed:onFailed,
      onScrollBeginDrag:cancel
    }));
  }
  function withLayout(Component,inMainTab){
    return function ResponsiveWrapper(props){
      const layout=useLayout(inMainTab,props.navigation);
      return React.createElement(ScreenWindow.Provider,{value:layout},
        React.createElement(Component,Object.assign({},props,{layout})));
    };
  }
  Object.defineProperty(exports,'__esModule',{value:true});
  Object.assign(exports,{
    WindowRoot,currentWindow,ContentWidthContext,gridCols,cardMetrics,shelfMetrics,compute,read,
    tabAvailWidth,subscribe,useLayout,withLayout,AnchoredList
  });
},2186,[55,2]);
