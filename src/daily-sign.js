__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]), RN=require(deps[1]), layout=require(deps[2]), prefs=require(deps[3]);
  const core=require(deps[4]), health=require(deps[5]), media=require(deps[6]), lang=require(deps[7]).lang;
  const {theme,button,FastImage,absolute,Preview}=media, service=core.service,el=React.createElement;
  function useStatus(){
    const [status,setStatus]=React.useState(service.read);
    React.useLayoutEffect(()=>service.subscribe(setStatus),[]);
    return status;
  }
  function calendarTitle(cal){
    if(!cal)return '每日签到';
    const month=Number(cal.month.slice(5)),name=lang(String(cal.data.event_name||'').trim()||'每日签到');
    // 来源有时已带月份，保留活动原名。避免把 12 月误判成 2 月。
    const digits=name.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296));
    return new RegExp('(^|[^0-9])0?'+month+'\\s*月').test(digits)?name:month+'月 · '+name;
  }
  function Calendar({state,info,dark}){
    const m=layout.useLayout(false),t=theme(dark),cal=state.calendar,data=cal?cal.data:{};
    const [preview,show]=React.useState(''),[visible,setVisible]=React.useState(false);
    const width=Math.min(400,m.width-32),maxHeight=Math.max(150,m.height-48);
    const hero=media.url(data.background_phone,info.img_host),reward=media.url(data.bonus,info.main_web_host);
    const signed=state.signed,bonusDate=cal && signed && !cal.today.signed;
    const dismiss=()=>preview?show(''):service.close();
    React.useEffect(()=>{
      if(visible && cal)service.shown(state.day,state.uid);
    },[visible,cal,state.day,state.uid]);
    function label(s,style){return el(RN.Text,{style:[{color:t.ink,fontSize:14},style]},s);}
    function grid(){
      const size=Math.floor((width-32)/7);
      return el(RN.View,{style:{flexDirection:'row',flexWrap:'wrap',alignSelf:'center',width:size*7}},
        cal.cells.map((cell,i)=>{
          const outer={width:size,height:Math.min(size,46),padding:2};
          if(!cell)return el(RN.View,{key:i,style:outer});
          const today=cell.n===cal.date,done=cell.signed || today && signed,star=cell.bonus && done;
          const ink=star?'#211302':done||today?t.strong:cell.n<cal.date?t.soft:t.ink;
          return el(RN.View,{key:i,style:outer},
            el(RN.View,{accessibilityLabel:cell.n+'日'+(today?'，今天':'')+(done?'，已签到':'')+(cell.bonus?'，奖励日':''),
              style:{flex:1,borderRadius:9,alignItems:'center',justifyContent:'center',
                backgroundColor:star?t.accent:done?t.warm:t.cell,borderWidth:today?2:done||cell.bonus?1:0,
                borderStyle:cell.bonus&&!done&&!today?'dashed':'solid',borderColor:t.accent}},
              label(String(cell.n),{fontSize:size<38?12:14,fontWeight:done||today?'700':'500',color:ink}),
              (done || cell.bonus) && label(cell.bonus?'★':'✓',{position:'absolute',bottom:0,right:2,color:star?'white':t.strong,fontSize:10})));
        }));
    }
    function progress(){
      const amount=Math.min(100,Math.max(0,parseFloat(data.currentProgress)||0));
      const detail=(key,days)=>{
        const coin=data[key+'_days_coin'], exp=data[key+'_days_exp'];
        return label(days+'天'+(coin?' · '+coin+' J币':'')+(exp?' · '+exp+' 经验':''),{fontSize:12,color:t.soft,flexShrink:1});
      };
      return el(RN.View,{style:{marginTop:16}},
        label('连续签到',{fontWeight:'700'}),
        el(RN.View,{style:{borderRadius:6,backgroundColor:t.cell,marginVertical:9,height:7}},
          el(RN.View,{style:{borderRadius:6,backgroundColor:t.accent,height:7,width:amount+'%'}})),
        el(RN.View,{style:{flexDirection:'row',justifyContent:'space-between'}},detail('three',3),detail('seven',7)),
        reward?button('查看本月全签奖励',()=>/\.(?:png|jpe?g|webp|gif|avif)(?:[?#]|$)/i.test(reward)?show(reward):media.open(reward),
          {backgroundColor:t.warm,marginTop:14},{color:t.strong}):
          label(bonusDate?'签到成功，重新打开日历可刷新奖励':'本月全签后可在这里查看奖励',{color:t.soft,fontSize:12,marginTop:12}));
    }
    const title=calendarTitle(cal),balance=state.balance;
    const delta=balance && balance.delta;
    const change=Number.isSafeInteger(delta)
      ?(delta===0?'与签到前相比，J币余额未变':'较签到前净变化 '+(delta>0?'+':'')+delta+' J币')
      :/j\s*coin|J币|J幣/i.test(state.msg||'')?'无签到前余额，无法核对差额':'';
    const updated=balance && new Date(balance.at+8*3600000).toISOString().slice(11,19);
    const glass={backgroundColor:'rgba(0,0,0,0.54)',borderRadius:20};
    return el(RN.Modal,{transparent:true,visible:true,animationType:'fade',onRequestClose:dismiss,onShow:()=>setVisible(true)},
      el(RN.View,{style:{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'rgba(0,0,0,0.62)'}},
        el(RN.TouchableWithoutFeedback,{onPress:dismiss,accessible:false},el(RN.View,{style:absolute})),
        el(RN.View,{style:{width,maxHeight,flexShrink:1,borderRadius:20,overflow:'hidden',backgroundColor:t.base}},
          el(RN.ScrollView,{style:{flexGrow:0,flexShrink:1,maxHeight},bounces:false,overScrollMode:'never'},
            el(RN.View,{style:{height:116,backgroundColor:'#513122',justifyContent:'flex-end'}},
              !!hero && el(FastImage,{style:absolute,source:{uri:hero},resizeMode:'cover'}),
              Array.from({length:12},(_,i)=>el(RN.View,{key:i,style:{position:'absolute',left:0,right:0,bottom:i*6,height:6,backgroundColor:'rgba(0,0,0,'+(0.82-i*0.064)+')'}})),
              !!hero && button('查看立绘',()=>show(hero),Object.assign({position:'absolute',right:56,top:8},glass),{fontSize:12}),
              el(RN.Text,{numberOfLines:1,style:{marginHorizontal:16,fontSize:19,fontWeight:'700',color:'#fff'}},title),
              cal && label('本月已签 '+(cal.count+(bonusDate?1:0))+' / '+cal.days+' 天',{marginHorizontal:16,marginTop:3,color:'#fff',fontSize:13}),
              el(RN.View,{style:{height:12}})),
            el(RN.View,{style:{padding:16}},
              state.busy?el(RN.ActivityIndicator,{color:t.accent,style:{height:48}}):
                signed?el(RN.View,{style:{backgroundColor:t.warm,borderRadius:12,padding:13}},
                  label(state.automatic?'✓  今日已自动签到':'✓  今日已完成签到',{color:t.strong,fontWeight:'700'}),
                  !!state.msg && label('签到回执 · '+lang(state.msg),{marginTop:4,color:t.strong,fontSize:13}),
                  el(RN.View,{style:{flexDirection:'row',alignItems:'center',marginTop:6}},
                    el(RN.View,{style:{flex:1,marginRight:6}},
                      balance && label('余额 '+balance.coin+' J币 · 经验 '+balance.exp,{fontSize:13}),
                      balance && !!change && label(change,{color:t.soft,fontSize:12,marginTop:3}),
                      label(state.checking?'正在查询会员资料…':state.balanceError ||
                        (balance?'会员资料更新于 '+updated:'可查询最新余额和经验'),{fontSize:12,color:t.soft})),
                    button('刷新余额',service.refreshBalance,{backgroundColor:t.base,paddingHorizontal:10},{color:t.strong,fontSize:13},state.checking))):
                cal?button('立即签到',()=>service.run('sign'),{backgroundColor:t.accent,minHeight:46},{color:'#251608',fontSize:16}):null,
              !!state.error && !state.busy && el(RN.View,{style:{marginTop:10}},
                label(state.error,{color:t.strong,textAlign:'center'}),button('刷新日历',()=>service.run('view'),null,{color:t.strong})),
              cal && el(RN.View,{style:{marginTop:12}},grid(),progress()))),
          el(RN.TouchableOpacity,{accessibilityRole:'button',accessibilityLabel:'关闭签到日历',onPress:dismiss,
            style:[glass,{position:'absolute',top:8,right:8,width:40,height:40,alignItems:'center',justifyContent:'center'}]},
            label('×',{fontSize:26,color:'#fff'}))),
        !!preview && el(Preview,{uri:preview,close:()=>show('')})));
  }
  function Host({navigation,uid,coin,info,dark,loginReady,queryBalance}){
    const state=useStatus(), settings=prefs.usePreferences();
    const [host,changeHost]=React.useState(global.api_host);
    const [awake,wake]=React.useState(RN.AppState.currentState!=='background');
    const [focused,focus]=React.useState(()=>navigation.isFocused()),[windowActive,setWindow]=React.useState(true);
    const [tick,bump]=React.useReducer(n=>n+1,0);
    const ready=!!(info && info.img_host);
    React.useLayoutEffect(()=>{
      service.bind(uid,host,queryBalance,coin);
      service.active(awake);
      service.optionsChanged();
    },[uid,host,awake,settings.popup,tick,queryBalance,coin]);
    React.useEffect(()=>{
      function line(){
        if(host===global.api_host)return;
        service.bind(uid,global.api_host);
        changeHost(global.api_host);
      }
      const off=health.subscribe(line);line();return off;
    },[host,uid]);
    React.useEffect(()=>{
      const enter=()=>focus(true),leave=()=>focus(false),on=()=>setWindow(true),off=()=>setWindow(false);
      const change=s=>{service.active(s==='active');wake(s==='active');if(s==='active')bump();};
      const a=navigation.addListener('focus',enter),b=navigation.addListener('blur',leave);
      RN.AppState.addEventListener('change',change);
      RN.AppState.addEventListener('focus',on);
      RN.AppState.addEventListener('blur',off);
      focus(navigation.isFocused());
      return ()=>{
        a();b();RN.AppState.removeEventListener('change',change);
        RN.AppState.removeEventListener('focus',on);RN.AppState.removeEventListener('blur',off);
      };
    },[navigation]);
    React.useEffect(()=>()=>{service.bind('','');},[]);
    React.useEffect(()=>{
      if(!uid || !awake)return;
      const timer=setTimeout(bump,core.nextDay(Date.now()));
      return ()=>clearTimeout(timer);
    },[uid,awake,tick]);
    React.useEffect(()=>{
      if(!uid || !host || !loginReady || !ready || !awake || !settings.ready || (!settings.auto && !settings.popup))return;
      let stopped=false,timer,work;
      core.homeReady.then(()=>{
        if(stopped)return;
        work=RN.InteractionManager.runAfterInteractions(()=>{
          if(!stopped)timer=setTimeout(()=>service.run('auto'),settings.popup?600:1200);
        });
      });
      return ()=>{stopped=true;clearTimeout(timer);if(work && work.cancel)work.cancel();};
    },[uid,host,ready,loginReady,awake,settings.ready,settings.auto,settings.popup,tick]);
    React.useEffect(()=>{
      if(!state.pending || state.busy || !focused || !windowActive || !awake || !settings.popup)return;
      const timer=setTimeout(()=>service.present(navigation.isFocused() && RN.AppState.currentState==='active'),240);
      return ()=>clearTimeout(timer);
    },[state.pending,state.busy,focused,windowActive,awake,settings.popup,navigation]);
    if(!state.dialog || !uid || uid!==state.uid || !awake || (state.dialog==='auto' && !focused))return null;
    return el(Calendar,{key:uid+state.day,state,info:info||{},dark});
  }
  Object.defineProperty(exports,'__esModule',{value:true});
  Object.assign(exports,{default:Host,useStatus,Calendar,calendarTitle});
},1635,[55,2,2186,2188,2189,2158,2190,651]);
