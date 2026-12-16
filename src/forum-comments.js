__d(function(g,r,i,a,m,e,d){
  const React=r(d[0]),RN=r(d[1]),Icon=r(d[2]).default,nav=r(d[3]);
  const CommentCard=r(d[4]).default,Controls=r(d[5]),CommentFooter=r(d[6]).default;
  const api=r(d[7]),connect=r(d[8]).connect,actions=r(d[9]);
  const LoginModal=r(d[10]).default,LoadingView=r(d[11]).default,colors=r(d[12]).colors;
  const lang=r(d[13]).lang,feeds=r(d[14]),el=React.createElement;

  class ForumComments extends React.Component{
    constructor(props){
      super(props);
      this.state={
        page:1,
        list:[],
        isLoading:true,
        isCommentResultLoading:false,
        isRefreshing:false,
        isLoadFinishedAll:false,
        pageError:0,
        activeReplyCid:null,
        replyText:'',
        isLoginModalVisible:false
      };
      this.onEndReachedCalledDuringMomentum=false;
      this.toggleLoginModal=()=>this.setState(s=>({isLoginModalVisible:!s.isLoginModalVisible}));
      this.initData=()=>{
        if(this.feed)this.feed.dispose();
        const scope={mode:this.props.mode};
        if(Number(this.props.uid)>0)scope.uid=this.props.uid;
        if(this.props.bid)scope.bid=this.props.bid;
        const feed=this.feed=feeds.create(this.props.aid||undefined,scope);
        feed.subscribe(state=>this.setState({
          list:state.items,
          page:state.page,
          isLoading:state.busy,
          isRefreshing:state.refreshing,
          isLoadFinishedAll:!!state.page&&!state.more,
          pageError:state.error
        }));
        feed.load('open');
      };
      this.onRefresh=()=>{if(this.feed)this.feed.load('refresh');};
      this.handleLoadMore=()=>{if(this.feed)this.feed.load('more');};
      this.onEndReached=()=>{
        if(this.onEndReachedCalledDuringMomentum||this.state.pageError)return;
        this.onEndReachedCalledDuringMomentum=true;
        this.handleLoadMore();
      };
      this.sendComment=(item,text)=>{
        const msg=String(text!=null?text:this.state.replyText||'').trim();
        if(!msg)return;
        if(!this.props.Member || !this.props.Member.isLogin){
          this.toggleLoginModal();
          return;
        }
        const payload={comment:msg};
        const aid=this.props.aid || (item && Number(item.AID)>0?item.AID:null);
        if(aid)payload.aid=aid;
        if(item && item.CID)payload.comment_id=parseInt(item.CID,10);
        if(this.props.bid)payload.bid=this.props.bid;
        this.setState({replyText:'',activeReplyCid:null,isCommentResultLoading:true});
        this.props.comment(api.API_COMMENT_SEND,payload,true);
      };
      this._renderItem=({item})=>{
        const {hideReplyInput,commentOpenModal,Setting,Member,aid}=this.props;
        const dark=g.darkMode==='1';
        const cardBg=dark?'#1c1c1e':'#ffffff';
        const cardEdge=dark?'#2e2e32':'#e5e7eb';
        const muted=dark?'#9ca3af':'#6b7280';
        const avatarBase=Setting && Setting.info && Setting.info.img_host?Setting.info.img_host+'/media/users/':'';
        const replies=Array.isArray(item.replys)?item.replys.filter(x=>x&&typeof x==='object'):[];
        const isEditing=this.state.activeReplyCid===item.CID;
        const openTopic=commentOpenModal && Number(item.AID)>0 && Number(item.CID)>0;
        const allowInlineReply=!hideReplyInput&&!openTopic;

        return el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center',paddingHorizontal:10,paddingVertical:6}},
          el(RN.View,{
            style:{
              backgroundColor:cardBg,
              borderRadius:12,
              borderWidth:RN.StyleSheet.hairlineWidth,
              borderColor:cardEdge,
              overflow:'hidden'
            }
          },
        el(CommentCard,{
          avatarBasePath:avatarBase,
          item,
          isReply:false,
          inDetail:!!aid,
          replyActive:isEditing,
          onToggleReply:allowInlineReply?()=>{
            if(!Member||!Member.isLogin){this.toggleLoginModal();return;}
            this.setState(s=>({
              activeReplyCid:s.activeReplyCid===item.CID?null:item.CID,
              replyText:s.activeReplyCid===item.CID?s.replyText:''
            }));
          }:undefined
        }),
        replies.length>0 && el(RN.View,{
          style:{
            marginLeft:16,
            marginRight:12,
            marginBottom:10,
            borderLeftWidth:2,
            borderLeftColor:colors.secondary,
            borderRadius:8,
            overflow:'hidden',
            backgroundColor:dark?'#252528':'#f7f8fa'
          }
        },(openTopic?replies.slice(0,2):replies).map((rep,idx)=>el(CommentCard,{
          key:String(rep.CID||idx),
          avatarBasePath:avatarBase,
          item:rep,
          isReply:true,
          inDetail:!!aid
        }))),
        !hideReplyInput && openTopic && el(RN.TouchableOpacity,{
          accessibilityRole:'button',
          activeOpacity:0.75,
          onPress:()=>nav.navigate('CommentModal',{aid:item.AID,cid:item.CID,topic:item}),
          style:{
            flexDirection:'row',
            alignItems:'center',
            justifyContent:'space-between',
            paddingHorizontal:14,
            paddingVertical:10,
            borderTopWidth:RN.StyleSheet.hairlineWidth,
            borderTopColor:cardEdge,
            backgroundColor:dark?'#202024':'#fafafa'
          }
        },
        el(RN.Text,{style:{fontSize:13,color:muted}},lang('查看完整讨论')+' / '+lang('回复')),
        el(RN.View,{style:{flexDirection:'row',alignItems:'center'}},
          el(Icon,{name:'reply',size:13,color:colors.secondary}))),
        allowInlineReply && isEditing && el(RN.View,{
          style:{
            flexDirection:'row',
            alignItems:'center',
            paddingHorizontal:12,
            paddingVertical:9,
            borderTopWidth:RN.StyleSheet.hairlineWidth,
            borderTopColor:cardEdge,
            backgroundColor:dark?'#202024':'#f9fafb'
          }
        },
        el(RN.TextInput,{
          value:this.state.replyText,
          autoFocus:true,
          onChangeText:replyText=>this.setState({replyText}),
          placeholder:lang('給個回應')+' @'+(item.username||''),
          placeholderTextColor:dark?'#71717a':'#9ca3af',
          multiline:true,
          maxLength:500,
          underlineColorAndroid:'transparent',
          style:{
            flex:1,
            minHeight:36,
            maxHeight:90,
            borderRadius:18,
            paddingHorizontal:14,
            paddingVertical:7,
            backgroundColor:dark?'#2c2c2e':'#ffffff',
            color:dark?colors.textPrimaryDark:'#111827',
            borderWidth:RN.StyleSheet.hairlineWidth,
            borderColor:dark?'#3f3f46':'#d1d5db',
            fontSize:13.5
          }
        }),
        el(RN.TouchableOpacity,{
          accessibilityRole:'button',
          disabled:!this.state.replyText.trim()||this.state.isCommentResultLoading,
          onPress:()=>this.sendComment(item),
          style:{
            marginLeft:8,
            height:34,
            paddingHorizontal:14,
            borderRadius:17,
            backgroundColor:colors.secondary,
            alignItems:'center',
            justifyContent:'center',
            opacity:this.state.replyText.trim()&&!this.state.isCommentResultLoading?1:0.45
          }
        },el(RN.Text,{style:{color:'#1a1a1a',fontSize:13,fontWeight:'700'}},'发送')),
        el(RN.TouchableOpacity,{
          accessibilityRole:'button',
          onPress:()=>this.setState({activeReplyCid:null,replyText:''}),
          style:{marginLeft:6,width:32,height:32,alignItems:'center',justifyContent:'center'}
        },el(Icon,{name:'times',size:14,color:muted})))));
      };
    }

    componentDidMount(){this.initData();}
    componentWillUnmount(){if(this.feed)this.feed.dispose();}

    componentDidUpdate(prevProps,prevState){
      const cur=this.props,forum=cur.Forum;
      if(prevState.list!==this.state.list||prevProps.commentFilters!==cur.commentFilters){
        Controls.rememberAuthors(this.state.list,cur.commentFilters);
      }
      if(['aid','bid','mode','uid'].some(k=>cur[k]!==prevProps[k]))this.initData();
      else if((cur.favOnEnd&&!prevProps.favOnEnd)||(cur.commentOnEnd&&!prevProps.commentOnEnd))this.handleLoadMore();
      if(prevProps.Forum.isCommentResultLoading&&!forum.isCommentResultLoading&&this.state.isCommentResultLoading){
        const result=forum.commentResult||{},ok=Number(result.code)===200;
        if(Number(result.code)===401)this.toggleLoginModal();
        const message=ok&&result.data&&result.data.msg||result.errorMsg||(ok?'已发送':'发送失败，请重试');
        if(g.toastTop)g.toastTop.show(String(message),{duration:3000,type:ok?'success':'danger'});
        this.setState({isCommentResultLoading:false});
        if(ok&&this.feed)this.feed.load('refresh');
      }
    }

    _renderFooter(){
      const style=this.props.footerInputContainerStyle||{position:'relative',top:0};
      return el(CommentFooter,{
        initData:this.initData,
        aid:this.props.aid,
        bid:this.props.bid,
        newTheme:true,
        footerInputContainerStyle:style
      });
    }

    renderLoadMore(){
      const {isBlogView,isMemberSite}=this.props;
      const s=this.state;
      const dark=g.darkMode==='1';
      const muted=dark?'#9ca3af':'#6b7280';
      const box=child=>el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center'}},child);
      if(s.isLoadFinishedAll){
        return box(el(RN.Text,{style:{alignSelf:'center',paddingVertical:16,color:muted,fontSize:12.5}},lang('已經到底啦')));
      }
      if(s.isLoading&&s.page>0){
        return box(el(RN.View,{style:{paddingVertical:16,alignItems:'center'}},
          el(RN.ActivityIndicator,{color:colors.secondary})));
      }
      if(isMemberSite)return null;
      return box(el(RN.View,{style:{alignItems:'center',paddingVertical:12}},
        el(RN.TouchableOpacity,{
          accessibilityRole:'button',
          onPress:this.handleLoadMore,
          style:{paddingHorizontal:22,paddingVertical:9,backgroundColor:colors.secondary,borderRadius:18}
        },el(RN.Text,{style:{color:'#1a1a1a',fontSize:13,fontWeight:'700'}},lang('加載更多')))));
    }

    render(){
      const {hideFooter,hideManage,listHeaderComponent,scrollEnabled,scroll,commentFilters}=this.props;
      const dark=g.darkMode==='1';
      const canvasBg=dark?colors.backgroundDark:'#f2f3f5';
      const visibleItems=Controls.visible(this.state.list,commentFilters);
      const embedScroll=scrollEnabled===false;
      const showComposer=!hideFooter;
      const headerNode=listHeaderComponent!=null
        ? el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center'}},typeof listHeaderComponent==='function'?listHeaderComponent():listHeaderComponent)
        : null;

      return el(RN.View,{style:{flex:1,backgroundColor:canvasBg}},
        el(RN.View,{style:{flex:1,width:'100%'}},
          el(LoginModal,{isModalVisible:this.state.isLoginModalVisible,toggleModal:this.toggleLoginModal}),
          !hideManage && el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center',alignItems:'flex-end',paddingHorizontal:10,paddingTop:4}},
            el(Controls.Manage,{})),
          showComposer && embedScroll && el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center'}},this._renderFooter()),
          !!this.state.pageError && el(RN.TouchableOpacity,{
            accessibilityRole:'button',
            onPress:()=>this.feed&&this.feed.load(this.state.pageError===1?'refresh':'more'),
            style:{alignSelf:'center',margin:12,paddingHorizontal:18,paddingVertical:10,borderRadius:18,backgroundColor:colors.secondary}
          },el(RN.Text,{style:{color:'#1a1a1a',fontWeight:'700'}},'讨论加载失败，点击重试')),
          this.state.isLoading && !this.state.page
            ? el(RN.View,{style:{paddingVertical:28,alignItems:'center'}},el(LoadingView,{}))
            : this.state.list.length>0 && this.state.list[0]
              ? el(RN.FlatList,{
                  style:{flex:1,width:'100%'},
                  data:visibleItems,
                  ListEmptyComponent:commentFilters?el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center'}},
                    el(RN.Text,{style:{textAlign:'center',padding:16,color:dark?'#9ca3af':colors.tertiary}},lang('本页评论已被屏蔽'))):null,
                  ListHeaderComponent:headerNode,
                  renderItem:this._renderItem,
                  keyExtractor:(item,idx)=>String(item.CID||idx)+'_'+String(item.UID||''),
                  onEndReached:this.state.isLoading||this.state.isLoadFinishedAll||!visibleItems.length?undefined:this.onEndReached,
                  onEndReachedThreshold:0.3,
                  onMomentumScrollBegin:()=>{this.onEndReachedCalledDuringMomentum=false;},
                  ListFooterComponent:()=>this.renderLoadMore(),
                  contentContainerStyle:{paddingTop:4,paddingBottom:showComposer&&!embedScroll?12:24},
                  scrollEnabled:scrollEnabled==null||scrollEnabled,
                  keyboardDismissMode:'interactive',
                  keyboardShouldPersistTaps:'handled',
                  initialNumToRender:10,
                  windowSize:5,
                  removeClippedSubviews:false,
                  refreshControl:el(RN.RefreshControl,{refreshing:this.state.isRefreshing,onRefresh:this.onRefresh,progressViewOffset:10}),
                  onScroll:scroll?RN.Animated.event([{nativeEvent:{contentOffset:{y:scroll}}}],{useNativeDriver:true}):undefined
                })
              : !this.state.isLoading && !this.state.pageError && el(RN.View,{style:{flex:1,width:'100%'}},
                  headerNode,
                  el(RN.View,{style:{height:88,justifyContent:'center',alignItems:'center'}},
                    el(RN.Text,{style:{color:dark?'#9ca3af':'#6b7280',fontSize:14}},lang('目前沒有留言'))))),
        showComposer && !embedScroll && el(RN.View,{style:{width:'100%',backgroundColor:dark?'#1c1c1e':'#f8f9fa',borderTopWidth:RN.StyleSheet.hairlineWidth,borderTopColor:dark?'#2e2e32':'#e5e7eb'}},
          el(RN.View,{style:{width:'100%',maxWidth:820,alignSelf:'center'}},this._renderFooter())));
    }
  }

  const Connected=connect(s=>({Forum:s.Forum,Setting:s.Setting,Member:s.Member}),{forum:actions.forum,comment:actions.comment})(ForumComments);
  Object.defineProperty(e,'__esModule',{value:true});
  e.default=Controls.withFilters(Connected);
},1653,[55,2,810,825,1654,2171,1657,650,410,1655,1639,805,729,651,2165]);
