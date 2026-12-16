__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]),colors=require(deps[2]).colors,el=React.createElement;

  const DEADZONE=18,CLAIM_DX=22,CLAIM_MAX_DY=28,ANGLE_RATIO=2.2;
  const DRAG_DAMP=0.86,EDGE_DAMP=0.18,COMMIT_FRAC=0.34,FLICK_VX=0.75,FLICK_DX=56;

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
    const stateRef=React.useRef({
      active,count,paneW:0,prevW:0,controlled,onChangeTab:props.onChangeTab,
      dragging:false,dragStartX:0
    });
    stateRef.current.active=active;
    stateRef.current.count=count;
    stateRef.current.controlled=controlled;
    stateRef.current.onChangeTab=props.onChangeTab;

    if(tabs[active])visitedRef.current[tabs[active].key]=true;
    const ensureNeighbors=React.useCallback(idx=>{
      let added=false;
      for(const k of [idx-1,idx,idx+1]){
        if(k>=0 && k<count && tabs[k] && !visitedRef.current[tabs[k].key]){
          visitedRef.current[tabs[k].key]=true;
          added=true;
        }
      }
      if(added)setVisitedTick(t=>t+1);
    },[count,tabs]);

    const animateTo=React.useCallback((idx,animated,vx)=>{
      const st=stateRef.current;
      const w=st.paneW;
      if(w<=0)return;
      const target=-idx*w;
      if(activeAnimRef.current && typeof activeAnimRef.current.stop==='function'){
        activeAnimRef.current.stop();
        activeAnimRef.current=null;
      }
      if(animated===false){
        if(typeof pagerX.setValue==='function')pagerX.setValue(target);
        return;
      }
      if(typeof RN.Animated.spring==='function'){
        const anim=RN.Animated.spring(pagerX,{
          toValue:target,
          tension:82,
          friction:15,
          velocity:Math.max(-2.2,Math.min(2.2,vx||0)),
          overshootClamping:true,
          useNativeDriver:true
        });
        activeAnimRef.current=anim;
        anim.start(()=>{if(activeAnimRef.current===anim)activeAnimRef.current=null;});
      }else if(typeof RN.Animated.timing==='function'){
        const anim=RN.Animated.timing(pagerX,{toValue:target,duration:220,useNativeDriver:true});
        activeAnimRef.current=anim;
        anim.start(()=>{if(activeAnimRef.current===anim)activeAnimRef.current=null;});
      }else if(typeof pagerX.setValue==='function'){
        pagerX.setValue(target);
      }
    },[pagerX]);

    const commitIndex=React.useCallback(idx=>{
      const st=stateRef.current;
      const clamped=Math.max(0,Math.min(st.count-1,idx));
      ensureNeighbors(clamped);
      if(!st.controlled)setInnerIndex(clamped);
      if(clamped!==st.active && typeof st.onChangeTab==='function'){
        st.onChangeTab(clamped);
      }
      return clamped;
    },[ensureNeighbors]);

    const goToPage=React.useCallback((idx,animated)=>{
      const st=stateRef.current;
      const clamped=commitIndex(idx);
      animateTo(clamped,animated!==false,0);
    },[commitIndex,animateTo]);

    React.useImperativeHandle(ref,()=>({goToPage}),[goToPage]);

    React.useEffect(()=>{
      return ()=>{
        if(activeAnimRef.current && typeof activeAnimRef.current.stop==='function'){
          activeAnimRef.current.stop();
        }
      };
    },[]);

    React.useEffect(()=>{
      ensureNeighbors(active);
      if(paneW<=0)return;
      const prevW=stateRef.current.prevW;
      stateRef.current.paneW=paneW;
      if(Math.abs(prevW-paneW)>1){
        stateRef.current.prevW=paneW;
        stateRef.current.dragging=false;
        animateTo(active,false,0);
      }
    },[paneW,active,ensureNeighbors,animateTo]);

    React.useEffect(()=>{
      if(!controlled || paneW<=0 || stateRef.current.dragging)return;
      ensureNeighbors(active);
      animateTo(active,true,0);
    },[active,controlled,paneW,ensureNeighbors,animateTo]);

    const panResponder=React.useMemo(()=>{
      const create=RN.PanResponder && typeof RN.PanResponder.create==='function'?RN.PanResponder.create:null;
      if(!create)return null;
      const finishGesture=(_e,gs)=>{
        const st=stateRef.current;
        st.dragging=false;
        const w=st.paneW,cur=st.active,maxIdx=Math.max(0,st.count-1);
        if(w<=0){return;}
        const dx=gs.dx||0,vx=gs.vx||0;
        let target=cur;
        if((dx<-w*COMMIT_FRAC || (vx<-FLICK_VX && dx<-FLICK_DX)) && cur<maxIdx){
          target=cur+1;
        }else if((dx>w*COMMIT_FRAC || (vx>FLICK_VX && dx>FLICK_DX)) && cur>0){
          target=cur-1;
        }
        const committed=commitIndex(target);
        animateTo(committed,true,vx);
      };
      return create({
        onStartShouldSetPanResponder:()=>false,
        onStartShouldSetPanResponderCapture:()=>false,
        onMoveShouldSetPanResponderCapture:()=>false,
        onMoveShouldSetPanResponder:(_e,gs)=>{
          const st=stateRef.current;
          if(st.count<=1 || st.paneW<=0)return false;
          const absX=Math.abs(gs.dx||0),absY=Math.abs(gs.dy||0);
          if(absX<=CLAIM_DX || absY>=CLAIM_MAX_DY || absX<=absY*ANGLE_RATIO)return false;
          if((st.active===0 && gs.dx>0) || (st.active===st.count-1 && gs.dx<0))return false;
          return true;
        },
        onPanResponderTerminationRequest:()=>false,
        onShouldBlockNativeResponder:()=>true,
        onPanResponderGrant:()=>{
          const st=stateRef.current;
          st.dragging=true;
          if(RN.Keyboard && typeof RN.Keyboard.dismiss==='function')RN.Keyboard.dismiss();
          st.dragStartX=-st.active*st.paneW;
          if(activeAnimRef.current && typeof activeAnimRef.current.stop==='function'){
            activeAnimRef.current.stop();
            activeAnimRef.current=null;
          }
          if(typeof pagerX.stopAnimation==='function'){
            pagerX.stopAnimation(val=>{
              if(typeof val==='number' && Number.isFinite(val))st.dragStartX=val;
            });
          }
          ensureNeighbors(st.active);
        },
        onPanResponderMove:(_e,gs)=>{
          const st=stateRef.current;
          const w=st.paneW,maxIdx=Math.max(0,st.count-1);
          if(w<=0)return;
          const rawDx=gs.dx||0;
          const adj=rawDx>0?Math.max(0,rawDx-DEADZONE):Math.min(0,rawDx+DEADZONE);
          const tracked=Math.max(-w*0.96,Math.min(w*0.96,adj*DRAG_DAMP));
          let nextX=st.dragStartX+tracked;
          const minX=-maxIdx*w;
          if(nextX>0)nextX=nextX*EDGE_DAMP;
          else if(nextX<minX)nextX=minX+(nextX-minX)*EDGE_DAMP;
          if(typeof pagerX.setValue==='function')pagerX.setValue(nextX);
          const base=-st.active*w;
          if(nextX<base-w*0.04)ensureNeighbors(st.active+1);
          else if(nextX>base+w*0.04)ensureNeighbors(st.active-1);
        },
        onPanResponderRelease:finishGesture,
        onPanResponderTerminate:finishGesture
      });
    },[pagerX,commitIndex,animateTo,ensureNeighbors]);

    const onContainerLayout=ev=>{
      const w=ev && ev.nativeEvent && ev.nativeEvent.layout && ev.nativeEvent.layout.width;
      if(w>0 && Math.abs(w-paneW)>1)setPaneW(Math.round(w));
    };

    const tabBarBg=props.tabBarBg || (dark?colors.primaryDark:colors.primary);
    const borderCol=dark?'#2e2e2e':'#dcdcdc';
    const tabW=barW>0 && count>0?barW/count:0;
    const indicatorW=tabW>0?Math.min(54,Math.max(24,Math.round(tabW*0.48))):36;
    const indicatorLeft=(tabW-indicatorW)/2;
    const indicatorX=count>1 && paneW>0 && tabW>0 && typeof pagerX.interpolate==='function'
      ?pagerX.interpolate({
        inputRange:tabs.map((_,i)=>-(count-1-i)*paneW),
        outputRange:tabs.map((_,i)=>(count-1-i)*tabW+indicatorLeft),
        extrapolate:'clamp'
      })
      :indicatorLeft;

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
