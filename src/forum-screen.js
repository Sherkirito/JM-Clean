__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]),ForumComments=require(deps[2]).default;
  const TopHeader=require(deps[3]).default,lang=require(deps[4]).lang,colors=require(deps[5]).colors;
  const SwipeTabs=require(deps[6]).default,CommentControls=require(deps[7]),el=React.createElement;

  function RulesBanner(){
    const [open,setOpen]=React.useState(false);
    const dark=global.darkMode==='1';
    const bg=dark?'#202024':'#fff7ed';
    const edge=dark?'#35353a':'#fde0c2';
    const ink=dark?colors.textPrimaryDark:'#333';
    const muted=dark?'#a1a1aa':'#6b7280';
    return el(RN.View,{style:{marginHorizontal:10,marginTop:8,marginBottom:4,backgroundColor:bg,borderRadius:10,borderWidth:RN.StyleSheet.hairlineWidth,borderColor:edge,overflow:'hidden'}},
      el(RN.TouchableOpacity,{accessibilityRole:'button',activeOpacity:0.75,onPress:()=>setOpen(v=>!v),
        style:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:12,paddingVertical:10}},
        el(RN.Text,{style:{flex:1,fontSize:13,color:ink}},
          lang('請遵守'),el(RN.Text,{style:{color:colors.secondary,fontWeight:'bold'}},lang('《社群規範》')),lang('，劇透請開屏蔽')),
        el(RN.Text,{style:{fontSize:12,color:colors.secondary,fontWeight:'600',marginLeft:8}},open?'收起 ▲':'细则 ▼')),
      open && el(RN.View,{style:{paddingHorizontal:12,paddingBottom:10,borderTopWidth:RN.StyleSheet.hairlineWidth,borderTopColor:edge,paddingTop:8}},
        el(RN.Text,{style:{fontSize:12,lineHeight:19,color:muted}},
          lang('多次違規將永久刪除帳號。\n1.禁止任何政治話題\n2.禁止留個人聯絡資訊\n3.無意義評論管理員有權扣分/永BAN\n※何謂 【無意義評論】？5555,666,每日刷分,文不對題評論\n4.評論是自由的，但請互相尊重\n5.催更可以但口氣請注意(*重要)'))));
  }

  function ForumScreen(){
    const [activeTab,setActiveTab]=React.useState(0);
    const dark=global.darkMode==='1';
    const tabs=[
      {
        key:'all',
        title:lang('顯示全部'),
        render:()=>el(ForumComments,{hideManage:true,hideFooter:true,mode:'all',commentOpenModal:true})
      },
      {
        key:'manhua',
        title:lang('漫畫評論'),
        render:()=>el(ForumComments,{hideManage:true,hideFooter:true,mode:'manhua',commentOpenModal:true})
      },
      {
        key:'chat',
        title:lang('閒聊大廳'),
        render:()=>el(ForumComments,{hideManage:true,hideFooter:false,mode:'chat',listHeaderComponent:el(RulesBanner,{})})
      }
    ];
    return el(RN.View,{style:{flex:1,backgroundColor:dark?colors.backgroundDark:'#f2f3f5'}},
      el(RN.StatusBar,{backgroundColor:colors.main,translucent:true,barStyle:'light-content',hidden:false}),
      el(RN.View,{style:{paddingTop:45,flex:1}},
        el(TopHeader,{backgroundOpacity:colors.main}),
        el(SwipeTabs,{
          tabs,
          activeIndex:activeTab,
          onChangeTab:setActiveTab,
          dark,
          maxBarWidth:380,
          headerRight:el(CommentControls.Manage,{})
        })));
  }

  Object.defineProperty(exports,'__esModule',{value:true});
  exports.default=ForumScreen;
},1652,[55,2,1653,808,651,729,2187,2171]);
