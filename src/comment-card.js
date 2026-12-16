__d(function(g,r,i,a,m,e,d){
  const React=r(d[6]),RN=r(d[7]),Icon=r(d[8]).default,FastImage=r(d[9]).default||r(d[9]);
  const colors=r(d[10]).colors,nav=r(d[11]),connect=r(d[13]).connect,actions=r(d[14]);
  const layout=r(d[15]),lang=r(d[16]).lang,RenderHtml=r(d[17]).default||r(d[17]),Controls=r(d[18]);
  const el=React.createElement;

  class CommentCard extends React.Component{
    constructor(props){
      super(props);
      const item=props.item||{};
      this.state={
        voteLoading:false,
        isLiked:item.liked!=null&&item.liked,
        likeCount:item.likes!=null?item.likes:0,
        activeBadge:null,
        spoiled:item.spoiler
      };
      this.votingComment=()=>{
        const {vote,item:row}=this.props;
        this.setState({voteLoading:true},()=>{
          vote(r(d[12]).API_COMMENT_VOTE,{c_id:row.CID},true);
        });
      };
    }
    componentDidUpdate(prevProps){
      if(prevProps.Forum.isVoteLoading===true && this.props.Forum.isVoteLoading===false && this.state.voteLoading===true){
        const result=this.props.Forum.voteData||{},data=result.data||{};
        const ok=Number(result.code)===200 && typeof result.data==='object' && result.data!==null;
        const msg=ok?data.msg||'已点赞':result.errorMsg||'点赞失败，请重试';
        const type=ok?'success':'danger';
        const next={voteLoading:false,isLiked:ok||this.state.isLiked};
        if(ok && String(data.status)==='1')next.likeCount=(parseInt(this.state.likeCount,10)||0)+1;
        this.setState(next);
        if(g.toastTop)g.toastTop.show(String(msg),{duration:3000,style:{padding:0,zIndex:9999},textStyle:{fontSize:16},type});
      }
    }
    render(){
      const {item,isReply,hideAvatar,avatarBasePath,Setting,inDetail,onToggleReply,replyActive}=this.props;
      const dark=g.darkMode==='1';
      const ink=dark?colors.textPrimaryDark:'#1f2937';
      const muted=dark?'#9ca3af':'#6b7280';
      const surface=dark?'#1c1c1e':'#ffffff';
      const replySurface=dark?'#252528':'#f7f8fa';
      const chipBg=dark?'rgba(255,160,0,0.14)':'#fff4e5';
      const experience=item.expinfo||{};
      const badges=Array.isArray(experience.badges)?experience.badges.filter(b=>b&&typeof b.content==='string').slice(0,5):[];
      const selectedBadge=badges.find(b=>b.id===this.state.activeBadge);
      const htmlStyles={
        img:{height:'auto'},
        p:{color:ink,marginTop:0,marginBottom:4,fontSize:14,lineHeight:21},
        span:{color:ink,fontSize:14,lineHeight:21},
        body:{backgroundColor:isReply?replySurface:surface,color:ink,fontSize:14,lineHeight:21}
      };
      const m=layout.read();
      const htmlW=Math.min(720,(m.availWidth||m.width)-96);
      const avatarSize=isReply?30:40;

      return el(RN.View,{
        style:[
          {paddingHorizontal:isReply?10:14,paddingVertical:isReply?10:12,backgroundColor:isReply?replySurface:surface},
          isReply && {borderTopWidth:RN.StyleSheet.hairlineWidth,borderTopColor:dark?'#35353a':'#e5e7eb'}
        ]
      },
      el(RN.View,{style:{flexDirection:'row',alignItems:'flex-start'}},
        !hideAvatar && el(RN.Image,{
          source:{uri:avatarBasePath+item.photo},
          style:{width:avatarSize,height:avatarSize,borderRadius:avatarSize/2,backgroundColor:dark?'#2c2c2e':'#e5e7eb',marginRight:10,marginTop:2}
        }),
        el(RN.View,{style:{flex:1,minWidth:0}},
          el(RN.View,{style:{flexDirection:'row',alignItems:'center'}},
            el(RN.View,{style:{flex:1,minWidth:0}},
              el(RN.View,{style:{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}},
                el(RN.Text,{jmVerbatim:true,numberOfLines:1,style:{fontSize:13.5,color:colors.secondary,fontWeight:'700',flexShrink:1}},item.username),
                experience.level!=null && el(RN.View,{style:{marginLeft:6,paddingHorizontal:6,paddingVertical:1,borderRadius:5,backgroundColor:dark?'#2c2c2e':'#f0f1f4'}},
                  el(RN.Text,{style:{fontSize:10.5,fontWeight:'600',color:muted}},'Lv.'+String(experience.level))),
                !!experience.level_name && el(RN.Text,{numberOfLines:1,style:{fontSize:11.5,color:muted,marginLeft:5,flexShrink:1}},String(experience.level_name))),
              el(RN.View,{style:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',marginTop:3}},
                !!item.addtime && el(RN.Text,{style:{fontSize:11.5,color:muted,marginRight:8}},item.addtime),
                badges.map((badge,idx)=>Setting&&Setting.info&&Setting.info.img_host?el(RN.TouchableOpacity,{
                  key:String(badge.id!=null?badge.id:idx),
                  activeOpacity:0.7,
                  onPress:()=>this.setState(s=>({activeBadge:s.activeBadge===badge.id?null:badge.id})),
                  style:{marginRight:6}
                },el(FastImage,{
                  source:{uri:Setting.info.img_host+badge.content},
                  style:{width:20,height:20}
                })):null))),
            el(Controls.Actions,{item})),
          selectedBadge && !!selectedBadge.name && el(RN.TouchableOpacity,{
            activeOpacity:0.8,
            onPress:()=>this.setState({activeBadge:null}),
            style:{alignSelf:'flex-start',marginTop:4,paddingHorizontal:8,paddingVertical:3,borderRadius:6,backgroundColor:dark?'#2c2c2e':'#f0f1f4'}
          },el(RN.Text,{style:{fontSize:11.5,color:ink}},selectedBadge.name)),
          el(RN.View,{style:{marginTop:8}},
            String(this.state.spoiled)==='2'
              ?el(RN.View,{style:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:10,borderRadius:8,backgroundColor:dark?'#262629':'#f5f5f7'}},
                el(RN.Text,{style:{fontSize:13,color:muted}},lang('此篇評論有劇透')),
                el(RN.TouchableOpacity,{accessibilityRole:'button',onPress:()=>this.setState({spoiled:'1'}),
                  style:{paddingHorizontal:10,paddingVertical:5,borderRadius:6,backgroundColor:chipBg}},
                  el(RN.Text,{style:{fontSize:12,color:colors.secondary,fontWeight:'600'}},lang('我還是想看'))))
              :el(RenderHtml,{source:{html:'<span>'+String(item.content||'')+'</span>'},contentWidth:htmlW,tagsStyles:htmlStyles})),
          el(RN.View,{style:{flexDirection:'row',alignItems:'center',marginTop:8,flexWrap:'wrap'}},
            String(this.state.spoiled)!=='2' && el(RN.TouchableOpacity,{
              accessibilityRole:'button',
              onPress:this.votingComment,
              disabled:this.state.voteLoading,
              style:{flexDirection:'row',alignItems:'center',minHeight:30,paddingHorizontal:10,paddingVertical:4,borderRadius:15,backgroundColor:dark?'#27272a':'#f3f4f6',marginRight:8}
            },
            el(Icon,{name:'heart',size:13,solid:true,color:this.state.isLiked?'#ef4444':colors.secondary}),
            el(RN.Text,{style:{color:this.state.isLiked?(dark?'#fca5a5':'#dc2626'):muted,fontSize:12,fontWeight:'600',marginLeft:5}},String(this.state.likeCount)),
            this.state.voteLoading && el(RN.ActivityIndicator,{size:'small',color:colors.secondary,style:{marginLeft:5}})),
            typeof onToggleReply==='function' && !isReply && el(RN.TouchableOpacity,{
              accessibilityRole:'button',
              onPress:onToggleReply,
              style:{flexDirection:'row',alignItems:'center',minHeight:30,paddingHorizontal:10,paddingVertical:4,borderRadius:15,backgroundColor:replyActive?chipBg:(dark?'#27272a':'#f3f4f6'),marginRight:8}
            },
            el(Icon,{name:'reply',size:12,color:replyActive?colors.secondary:muted}),
            el(RN.Text,{style:{fontSize:12,color:replyActive?colors.secondary:muted,fontWeight:'600',marginLeft:5}},replyActive?'收起':'回复')),
            el(RN.View,{style:{flex:1}}),
            !inDetail && !!item.name && !!item.AID && el(RN.TouchableOpacity,{
              accessibilityRole:'button',
              onPress:()=>nav.navigate('Detail',{id:item.AID}),
              style:{maxWidth:'64%',paddingHorizontal:9,paddingVertical:4,borderRadius:10,backgroundColor:chipBg}
            },el(RN.Text,{numberOfLines:1,style:{fontSize:11.5,color:colors.secondary,fontWeight:'600'}},item.name))))));
    }
  }

  Object.defineProperty(e,'__esModule',{value:true});
  e.default=connect(s=>({Forum:s.Forum,Setting:s.Setting}),{vote:actions.vote})(CommentCard);
},1654,[1,155,156,157,159,162,55,2,810,730,729,825,650,410,1655,2186,651,852,2171]);
