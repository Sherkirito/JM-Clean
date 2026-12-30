__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]),layout=require(deps[2]),core=require(deps[3]),api=require(deps[4]);
  const {theme,button,FastImage,Preview,url}=require(deps[5]);
  const {Switches}=require(deps[6]),{useStatus}=require(deps[7]),el=React.createElement;
  function History({uid,info,t,active}){
    const m=layout.useLayout(true);
    const [years,setYears]=React.useState(null),[year,select]=React.useState(''),[gifts,show]=React.useState(null);
    const [error,fail]=React.useState(''),[retry,reload]=React.useReducer(n=>n+1,0);
    const [image,preview]=React.useState('');
    React.useEffect(()=>{
      if(!active || years)return;
      let live=true;fail('');
      core.request('fetchGet',api.API_DAILY_LIST,{user_id:uid}).then(data=>{
        if(!live)return;
        const titles=data && Array.isArray(data.list)?data.list.map(y=>String(y && y.title||'')).filter(Boolean).reverse():[];
        select(titles[0]||'');setYears(Array.from(new Set(titles)));
      }).catch(e=>{if(live)fail(e.message);});
      return ()=>{live=false;};
    },[uid,active,retry,years]);
    React.useEffect(()=>{
      if(!active || !year)return;
      let live=true;show(null);fail('');
      core.request('fetchPost',api.API_DAILY_LIST_FILTER,{data:year}).then(data=>{
        if(live)show(data && Array.isArray(data.list)?data.list.filter(Boolean):[]);
      }).catch(e=>{if(live)fail(e.message);});
      return ()=>{live=false;};
    },[uid,active,year,retry]);
    const cols=m.availWidth>=640?4:m.availWidth>=350?3:2;
    return el(RN.View,{style:{backgroundColor:t.base,borderRadius:16,marginTop:14,padding:12}},
      el(RN.Text,{style:{fontWeight:'700',fontSize:17,color:t.ink,marginBottom:12}},'历年全签礼'),
      !!years && years.length>0 && el(RN.ScrollView,{horizontal:true,showsHorizontalScrollIndicator:false,style:{marginBottom:10}},
        years.map(y=>el(RN.TouchableOpacity,{key:y,onPress:()=>{if(year!==y){show(null);select(y);}},
          accessibilityRole:'button',accessibilityState:{selected:y===year},
          style:{backgroundColor:year===y?t.warm:t.cell,marginRight:8,borderRadius:22,paddingHorizontal:18,paddingVertical:10}},
          el(RN.Text,{style:{color:y===year?t.strong:t.soft,fontSize:14,fontWeight:'600'}},/^\d{4}$/.test(y)?y+'年':y)))),
      error?button(error+' · 重试',reload,{backgroundColor:t.cell},{color:t.strong}):
        years && (!years.length || gifts && !gifts.length)?
          el(RN.Text,{style:{color:t.soft,textAlign:'center',margin:14}},'暂无全签礼'):
        !gifts?el(RN.ActivityIndicator,{color:t.accent,style:{height:64}}):
        el(RN.View,{style:{flexDirection:'row',flexWrap:'wrap'}},gifts.map((gift,i)=>{
          const uri=url(gift.img,info.img_host),label=String(gift.month||i+1).replace(/月$/,'')+'月';
          return el(RN.View,{key:i,style:{width:100/cols+'%',padding:4}},
            el(RN.TouchableOpacity,{disabled:!uri,accessibilityRole:'button',accessibilityLabel:label+(uri?'全签礼':'未解锁'),onPress:()=>preview(uri),
              style:{backgroundColor:t.cell,borderRadius:12,overflow:'hidden'}},
              uri?el(FastImage,{source:{uri},style:{width:'100%',aspectRatio:1},resizeMode:'cover'}):
              el(RN.View,{style:{width:'100%',aspectRatio:1,alignItems:'center',justifyContent:'center'}},
                el(RN.Text,{style:{color:t.soft,fontSize:12}},'未解锁')),
              el(RN.Text,{style:{fontSize:13,fontWeight:'600',color:uri?t.strong:t.soft,padding:7,textAlign:'center'}},label)));
        })),
      !!image && el(RN.Modal,{visible:true,transparent:false,animationType:'fade',onRequestClose:()=>preview('')},
        el(Preview,{uri:image,close:()=>preview('')})));
  }
  function Activity({uid,info,active,dark}){
    const status=useStatus(),t=theme(dark);
    const message=!uid?'登录后可签到并查看全签礼':status.uid!==uid?'查看本月进度':
      status.busy?'正在查询签到状态…':status.signed?(status.automatic?'今日已自动签到':'今日已完成签到'):
      status.error|| (status.calendar?'今天还没有签到':'查看本月进度和连签奖励');
    return el(RN.View,{style:{width:'100%',maxWidth:760,alignSelf:'center',padding:12,paddingBottom:44}},
      el(RN.View,{style:{backgroundColor:t.base,borderRadius:16,overflow:'hidden'}},
        el(RN.View,{style:{padding:14,paddingBottom:4}},
          el(RN.Text,{style:{fontSize:18,fontWeight:'700',color:t.ink}},'每日签到'),
          el(RN.Text,{style:{marginVertical:10,color:t.strong,fontSize:14}},message),
          !!uid && button('查看本月签到日历',()=>core.service.run('view'),{backgroundColor:t.accent,minHeight:46},{color:'#241508',fontSize:15})),
        el(Switches,{dark})),
      !!uid && el(History,{uid,info:info||{},t,active,key:uid}));
  }
  Object.defineProperty(exports,'__esModule',{value:true});exports.default=Activity;
},2033,[55,2,2186,2189,650,2190,2188,1635]);
