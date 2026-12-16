__d(function(g,r,i,a,m,e,d){
  const React=r(d[0]),RN=r(d[1]),connect=r(d[2]).connect,colors=r(d[3]).colors,lang=r(d[4]).lang;
  const Header=r(d[5]).default,Card=r(d[6]).default,Controls=r(d[7]),Login=r(d[8]).default;
  const client=r(d[9]).default,api=r(d[10]),feeds=r(d[11]),el=React.createElement;

  function matches(item,aid,cid){
    return item && String(item.AID)===aid && String(item.CID)===cid;
  }
  function Topic({aid,cid,topic,navigation,host,loggedIn}){
    const dark=g.darkMode==='1',ink=dark?'#fafafa':'#222',sub=dark?'#bbb':'#666';
    const paper=dark?'#1c1c1e':'white',edge=dark?'#343438':'#e5e7eb';
    const filters=Controls.useFilters();
    const [album,setAlbum]=React.useState(null),[login,setLogin]=React.useState(false);
    const [feed]=React.useState(()=>feeds.create(aid,{mode:'manhua'}));
    const [state,setState]=React.useState(feed.get),[current,setCurrent]=React.useState(topic);
    const live=React.useRef(false),scrolled=React.useRef(false),input=React.useRef(null);
    React.useEffect(()=>{
      live.current=true;
      const request=client.fetchGet(api.API_COMBIC_DETAIL,{id:aid},res=>{
        if(live.current && res && res.data && String(res.data.id)===aid)setAlbum(res.data);
      },()=>{});
      const off=feed.subscribe(next=>{
        setState(next);
        // 入口可能来自较深的分页，刷新时只接收同一漫画的同一条讨论。
        const fresh=next.items.find(x=>matches(x,aid,cid));
        if(fresh)setCurrent(fresh);
      });
      feed.selectReply(cid);
      feed.load('open');
      return ()=>{
        live.current=false;
        if(request && request.abort)request.abort();
        off();feed.dispose();
      };
    },[feed,aid,cid]);

    const items=React.useMemo(()=>{
      // 即使接口混入其他漫画或跨页重复，当前讨论也只出现一次，放在最上面。
      const others=state.items.filter(x=>String(x.AID)===aid && String(x.CID)!==cid && Number(x.CID)>0);
      return [current].concat(others).map(item=>{
        const replies=Array.isArray(item.replys)?item.replys.filter(x=>x && typeof x==='object' &&
          (!Number(x.AID) || String(x.AID)===aid)):[];
        return Object.assign({},item,{replys:replies});
      });
    },[current,aid,cid,state.items]);
    React.useEffect(()=>{Controls.rememberAuthors(items,filters.state);},[items,filters.state]);
    const visible=Controls.visible(items,filters.state);
    const parent=visible.find(x=>String(x.CID)===state.replyId);
    const pinned=visible.length && String(visible[0].CID)===cid;
    const rows=React.useMemo(()=>{
      const result=[];
      visible.forEach((item,index)=>{
        const id=String(item.CID);
        result.push({key:id,item,other:index===(pinned?1:0)});
        item.replys.forEach((child,j)=>result.push({key:id+'-r'+(child.CID||j)+'-'+j,item:child,reply:true}));
      });
      return result;
    },[visible,pinned]);
    const draft=state.replyText||'',busy=!!state.sending;
    function choose(item){
      if(busy)return;
      feed.selectReply(String(item.CID));
      if(input.current)input.current.focus();
    }
    function submit(){
      if(!loggedIn){setLogin(true);return;}
      if(!parent)return;
      const ticket=feed.beginReply();
      if(!ticket)return;
      function finish(ok,msg){
        if(!live.current)return;
        feed.finishReply(ticket,ok,msg);
        if(ok){
          feed.selectReply(ticket.id);
          RN.Keyboard.dismiss();
          RN.ToastAndroid.show(lang('回复已发送'),RN.ToastAndroid.SHORT);
        }
      }
      client.fetchPost(api.API_COMMENT_SEND,{aid,comment_id:ticket.id,comment:ticket.text},res=>{
        if(live.current && res && Number(res.code)===401)setLogin(true);
        finish(!!res && Number(res.code)===200,res && res.errorMsg);
      },()=>finish(false));
    }
    const title=album && album.name || 'JM'+aid;
    const author=album && Array.isArray(album.author)?album.author.join('、'):'';
    const header=el(RN.View,{style:{marginBottom:8}},
      el(RN.TouchableOpacity,{accessibilityRole:'button',accessibilityLabel:lang('觀看漫畫'),
        onPress:()=>navigation.navigate('Detail',{id:aid}),
        style:{flexDirection:'row',borderRadius:10,padding:10,backgroundColor:paper,alignItems:'center'}},
        !!host && el(RN.Image,{source:{uri:host+'/media/albums/'+aid+'.jpg'},style:{width:68,height:98,borderRadius:5,marginRight:12}}),
        el(RN.View,{style:{flex:1,minWidth:0}},
          el(RN.Text,{style:{fontSize:14,color:ink,fontWeight:'600'},numberOfLines:2},title),
          !!author && el(RN.Text,{style:{marginTop:4,color:sub,fontSize:12},numberOfLines:1},author),
          el(RN.Text,{style:{marginTop:8,color:dark?'#ffb477':'#964400',fontSize:13}},lang('觀看漫畫')))),
      el(RN.View,{style:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingLeft:6}},
        el(RN.Text,{style:{color:ink,fontWeight:'600'}},lang('当前讨论')),el(Controls.Manage)),
      filters.error && el(RN.Text,{onPress:filters.retry,style:{color:sub,padding:10}},lang('读取屏蔽设置失败，点此重试')),
      !!filters.state && !pinned && el(RN.Text,{style:{color:sub,padding:10}},lang('这条讨论已被屏蔽')));
    const more=state.error?lang('加载失败，点此重试'):lang('加载更多评论');
    const footer=state.busy?el(RN.ActivityIndicator,{color:colors.secondary,style:{padding:16}}):
      state.error || state.more?el(RN.TouchableOpacity,{accessibilityRole:'button',
        onPress:()=>feed.load(state.error===1?'refresh':'more'),style:{padding:16,alignItems:'center'}},
        el(RN.Text,{style:{color:sub}},more)):
      el(RN.Text,{style:{textAlign:'center',padding:16,color:sub}},lang('已经到底啦'));
    return el(RN.View,{style:{flex:1,width:'100%',maxWidth:820,alignSelf:'center'}},
      el(RN.FlatList,{data:rows,ListHeaderComponent:header,ListFooterComponent:footer,
        keyExtractor:row=>row.key,initialNumToRender:8,windowSize:7,
        renderItem:({item:row,index})=>el(RN.View,{style:row.reply?
          {marginLeft:14,borderLeftWidth:2,borderLeftColor:colors.secondary}:{marginTop:index?10:0}},
          row.other && el(RN.Text,{style:{color:ink,fontWeight:'600',padding:8,marginTop:4}},lang('这部漫画的其他评论')),
          el(Card,{item:row.item,isReply:!!row.reply,inDetail:true,avatarBasePath:host+'/media/users/',
            onToggleReply:row.reply?undefined:()=>choose(row.item)})),
        onScrollBeginDrag:()=>{scrolled.current=true;},onEndReachedThreshold:0.4,
        onEndReached:()=>{
          if(scrolled.current && state.more && !state.busy && !state.error){
            scrolled.current=false;
            feed.load('more');
          }
        },
        contentContainerStyle:{padding:10,paddingBottom:24},keyboardShouldPersistTaps:'handled',
        refreshing:!!state.refreshing,onRefresh:()=>feed.load('refresh')}),
      !!parent && el(RN.View,{style:{backgroundColor:paper,borderTopWidth:RN.StyleSheet.hairlineWidth,borderTopColor:edge,padding:10}},
        el(RN.Text,{style:{color:sub,fontSize:12,marginBottom:5,paddingLeft:4},numberOfLines:1,jmVerbatim:true},
          lang('回复')+' @'+(parent.username||'')),
        !!state.replyError && el(RN.Text,{style:{color:ink,marginBottom:6}},state.replyError),
        el(RN.View,{style:{flexDirection:'row',alignItems:'center'}},
          el(RN.TextInput,{ref:input,accessibilityLabel:lang('回复内容'),editable:!busy,multiline:true,maxLength:500,
            placeholder:lang('给个回复'),placeholderTextColor:sub,
            value:draft,onChangeText:feed.editReply,underlineColorAndroid:'transparent',
            style:{flex:1,minWidth:0,minHeight:44,maxHeight:110,paddingHorizontal:12,color:ink,borderRadius:10,backgroundColor:dark?'#2c2c2e':'#f2f3f5'}}),
          el(RN.TouchableOpacity,{accessibilityRole:'button',disabled:busy||!draft.trim(),onPress:submit,
            style:{minHeight:44,justifyContent:'center',paddingHorizontal:12}},
            el(RN.Text,{style:{color:draft.trim()?(dark?'#ffb477':'#964400'):sub,fontWeight:'600'}},lang(busy?'发送中':'发送'))))),
      login && el(Login,{isModalVisible:true,toggleModal:()=>setLogin(false)}));
  }
  function Screen({route,navigation,host,loggedIn}){
    const params=route.params||{},aid=String(params.aid),cid=String(params.cid);
    const valid=/^[1-9]\d*$/.test(aid) && /^[1-9]\d*$/.test(cid) && matches(params.topic,aid,cid);
    const dark=g.darkMode==='1';
    return el(RN.View,{style:{flex:1,backgroundColor:colors.main,paddingTop:RN.StatusBar.currentHeight||0}},
      el(RN.StatusBar,{translucent:true,backgroundColor:colors.main,barStyle:'light-content',hidden:false}),
      el(Header,{title:lang('回覆話題')}),
      el(RN.View,{style:{flex:1,backgroundColor:dark?'#121214':'#f2f3f5'}},
        valid?el(Topic,{key:aid+'-'+cid,aid,cid,topic:params.topic,navigation,host,loggedIn}):
          el(RN.Text,{style:{color:dark?'white':'#333',padding:18}},lang('找不到这条讨论，请返回重试'))));
  }
  Object.defineProperty(e,'__esModule',{value:true});
  e.default=connect(s=>({host:s.Setting && s.Setting.info && s.Setting.info.img_host||'',loggedIn:!!(s.Member && s.Member.isLogin)}))(Screen);
},2112,[55,2,410,729,651,2048,1654,2171,1639,648,650,2165]);
