__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]),colors=require(deps[2]).colors,el=React.createElement;

  const CLAIM_DX=22,CLAIM_MAX_DY=28,ANGLE_RATIO=2.2;
  const COMMIT_FRAC=0.34,FLICK_VX=0.75,FLICK_DX=56;
  const easeOut=t=>1-(1-t)*(1-t);

  const SwipeTabs=React.forwardRef(function SwipeTabs(props,ref){
    const tabs=Array.isArray(props.tabs)?props.tabs:[];
    const count=tabs.length;
    const controlled=typeof props.activeIndex==='number';
    const [innerIndex,setInnerIndex]=React.useState(Math.max(0,Math.min(Math.max(0,count-1),props.initialPage||0)));
    const active=Math.max(0,Math.min(Math.max(0,count-1),controlled?props.activeIndex:innerIndex));
    const dark=props.dark!=null?!!props.dark:global.darkMode==='1';
    const [paneW,setPaneW]=React.useState(0);
    const [barW,setBarW]=React.useState(0);
    const [,setVisitedTick]=React.useState(0);
    const visitedRef=React.useRef({});
    const pagerX=React.useRef(new RN.Animated.Value(0)).current;
    const activeAnimRef=React.useRef(null);
    const stateRef=React.useRef({paneW:0,target:active,dragging:false,dragStartX:0});
    Object.assign(stateRef.current,{active,count,tabs,lazy:props.lazy,controlled,onChangeTab:props.onChangeTab});

    if(tabs[active])visitedRef.current[tabs[active].key]=true;
    const ensureNeighbors=React.useCallback(idx=>{
      const {tabs,lazy}=stateRef.current;
      if(!lazy)return;
      let added=false;
      for(const k of [idx-1,idx,idx+1]){
        if(tabs[k] && !visitedRef.current[tabs[k].key]){
          visitedRef.current[tabs[k].key]=true;
          added=true;
        }
      }
      if(added)setVisitedTick(t=>t+1);
    },[]);

    const stop=React.useCallback(()=>{
      const anim=activeAnimRef.current;
      activeAnimRef.current=null;
      if(anim)anim.stop();
    },[]);
    const moveTo=React.useCallback((idx,animated)=>{
      const st=stateRef.current;
      stop();
      const dragX=st.dragging?st.dragX:null;
      st.target=idx;
      st.dragging=false;
      if(!st.paneW)return;
      const target=-idx*st.paneW;
      if(!animated){pagerX.setValue(target);return;}
      const remaining=dragX==null?1:Math.min(1,Math.abs(target-dragX)/st.paneW);
      const anim=RN.Animated.timing(pagerX,{
        toValue:target,duration:Math.round(100+120*remaining),easing:easeOut,useNativeDriver:true
      });
      activeAnimRef.current=anim;
      anim.start(()=>{if(activeAnimRef.current===anim)activeAnimRef.current=null;});
    },[pagerX,stop]);

    const goToPage=React.useCallback((idx,animated)=>{
      const st=stateRef.current;
      const target=Math.max(0,Math.min(st.count-1,idx));
      if(!st.dragging && target===st.target && animated!==false)return;
      moveTo(target,animated!==false);
      ensureNeighbors(target);
      if(!st.controlled)setInnerIndex(target);
      if(target!==st.active && st.onChangeTab)st.onChangeTab(target);
    },[ensureNeighbors,moveTo]);

    React.useImperativeHandle(ref,()=>({goToPage}),[goToPage]);
    React.useEffect(()=>{
      // 旧版 RN 的 stopAnimation 只返回 JS 缓存。打断动画时使用原生回传的帧位置。
      const id=pagerX.addListener(({value})=>{stateRef.current.frameX=value;});
      return ()=>{stop();pagerX.removeListener(id);};
    },[pagerX,stop]);
    React.useLayoutEffect(()=>{
      const st=stateRef.current;
      ensureNeighbors(active);
      if(paneW!==st.paneW){
        st.paneW=paneW;
        moveTo(active,false);
      }else if(active!==st.target){
        // 仅响应外部主动切页，父组件回传选中项时不重播动画。
        moveTo(active,true);
      }
    },[active,paneW,ensureNeighbors,moveTo]);

    const panResponder=React.useMemo(()=>{
      const create=RN.PanResponder && typeof RN.PanResponder.create==='function'?RN.PanResponder.create:null;
      if(!create)return null;
      const finishGesture=(_e,gs)=>{
        const st=stateRef.current;
        if(!st.dragging)return;
        const w=st.paneW,cur=st.active,maxIdx=Math.max(0,st.count-1);
        if(w<=0){return;}
        const dx=gs.dx||0,vx=gs.vx||0;
        let target=cur;
        // 宽平板上不要求拇指横跨整块屏幕的三分之一。
        const distance=Math.min(168,w*COMMIT_FRAC);
        if((dx<-distance || (vx<-FLICK_VX && dx<-FLICK_DX)) && cur<maxIdx){
          target=cur+1;
        }else if((dx>distance || (vx>FLICK_VX && dx>FLICK_DX)) && cur>0){
          target=cur-1;
        }
        goToPage(target,true);
      };
      const claim=(_e,gs)=>{
        const st=stateRef.current;
        if(st.count<=1 || st.paneW<=0 || gs.numberActiveTouches>1)return false;
        const absX=Math.abs(gs.dx||0),absY=Math.abs(gs.dy||0);
        if(absX<=CLAIM_DX || absY>=CLAIM_MAX_DY || absX<=absY*ANGLE_RATIO)return false;
        return !(st.active===0 && gs.dx>0 || st.active===st.count-1 && gs.dx<0);
      };
      return create({
        onStartShouldSetPanResponder:()=>false,
        onMoveShouldSetPanResponderCapture:claim,
        onMoveShouldSetPanResponder:claim,
        onPanResponderTerminationRequest:()=>false,
        onShouldBlockNativeResponder:()=>true,
        onPanResponderGrant:()=>{
          const st=stateRef.current;
          st.dragging=true;
          if(RN.Keyboard && typeof RN.Keyboard.dismiss==='function')RN.Keyboard.dismiss();
          // 已停稳时以真实页边界为准，不沿用上次抬手时的半页偏移。
          st.dragStartX=activeAnimRef.current && Number.isFinite(st.frameX)?st.frameX:-st.active*st.paneW;
          st.dragX=st.dragStartX;
          stop();
          ensureNeighbors(st.active);
        },
        onPanResponderMove:(_e,gs)=>{
          const st=stateRef.current;
          if(st.dragging && gs.numberActiveTouches>1){moveTo(st.active,true);return;}
          const w=st.paneW,maxIdx=Math.max(0,st.count-1);
          if(!st.dragging || w<=0)return;
          const dx=Math.max(-w,Math.min(w,gs.dx||0));
          const nextX=Math.max(-maxIdx*w,Math.min(0,st.dragStartX+dx));
          st.dragX=nextX;
          pagerX.setValue(nextX);
          const base=-st.active*w;
          if(nextX<base-w*0.04)ensureNeighbors(st.active+1);
          else if(nextX>base+w*0.04)ensureNeighbors(st.active-1);
        },
        onPanResponderRelease:finishGesture,
        onPanResponderTerminate:()=>{
          const st=stateRef.current;
          if(st.dragging)moveTo(st.active,true);
        }
      });
    },[pagerX,goToPage,moveTo,stop,ensureNeighbors]);

    const onContainerLayout=ev=>{
      const w=ev && ev.nativeEvent && ev.nativeEvent.layout && ev.nativeEvent.layout.width;
      if(w>0 && Math.abs(w-paneW)>1)setPaneW(Math.round(w));
    };

    const tabBarBg=props.tabBarBg || (dark?colors.primaryDark:colors.primary);
    const borderCol=dark?'#2e2e2e':'#dcdcdc';
    const tabW=barW>0 && count>0?barW/count:0;
    const indicatorW=tabW>0?Math.min(54,Math.max(24,Math.round(tabW*0.48))):36;
    const indicatorLeft=(tabW-indicatorW)/2;
    const indicatorX=React.useMemo(()=>count>1 && paneW>0 && tabW>0
      ?pagerX.interpolate({
        inputRange:Array.from({length:count},(_,i)=>-(count-1-i)*paneW),
        outputRange:Array.from({length:count},(_,i)=>(count-1-i)*tabW+indicatorLeft),
        extrapolate:'clamp'
      })
      :indicatorLeft,[count,paneW,tabW,indicatorLeft,pagerX]);

    const handlers=panResponder?panResponder.panHandlers:null;

    return el(RN.View,{style:{flex:1},onLayout:onContainerLayout},
      el(RN.View,{style:[{flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:tabBarBg,borderBottomWidth:RN.StyleSheet.hairlineWidth,borderBottomColor:borderCol},props.tabBarStyle]},
        el(RN.View,{
          onLayout:ev=>{
            const w=ev && ev.nativeEvent && ev.nativeEvent.layout && ev.nativeEvent.layout.width;
            if(w>0 && Math.abs(w-barW)>1)setBarW(w);
          },
          style:[{flex:1,flexDirection:'row',position:'relative'},props.maxBarWidth?{maxWidth:props.maxBarWidth}:null]
        },
        tabs.map((tab,idx)=>{
          const sel=idx===active;
          const color=sel?(dark?'#ffffff':'#111111'):(dark?'#9b9b9f':'#666666');
          return el(RN.TouchableOpacity,{
            key:String(tab.key!=null?tab.key:idx),
            accessibilityRole:'tab',
            accessibilityState:{selected:sel},
            accessibilityLabel:tab.title,
            activeOpacity:0.75,
            onPress:()=>goToPage(idx,true),
            style:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',paddingHorizontal:6}
          },
          el(RN.Text,{numberOfLines:1,style:{fontSize:14,color,fontWeight:sel?'bold':'500'}},tab.title));
        }),
        barW>0 && count>0 && el(RN.Animated.View,{
          pointerEvents:'none',
          style:{
            position:'absolute',left:0,bottom:0,width:indicatorW,height:3,borderRadius:2,
            backgroundColor:colors.secondary,transform:[{translateX:indicatorX}]
          }
        })),
        props.headerRight?el(RN.View,{style:{paddingRight:6,flexDirection:'row',alignItems:'center'}},props.headerRight):null),
      paneW>0
        ?el(RN.View,Object.assign({style:{flex:1,overflow:'hidden'}},handlers),
          el(RN.Animated.View,{
            style:{flex:1,flexDirection:'row',width:paneW*count,transform:[{translateX:pagerX}]}
          },tabs.map((tab,idx)=>{
            const shouldMount=!props.lazy || !!visitedRef.current[tab.key] || Math.abs(idx-active)<=1;
            return el(RN.View,{key:String(tab.key!=null?tab.key:idx),style:{width:paneW,flex:1}},
              shouldMount?tab.render(idx===active,paneW):null);
          })))
        :el(RN.View,{style:{flex:1}}));
  });

  Object.defineProperty(exports,'__esModule',{value:true});
  exports.default=SwipeTabs;
},2187,[55,2,729]);
