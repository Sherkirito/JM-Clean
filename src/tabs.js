__d(function (global, require, _i, _a, module, exports, deps) {
  const React=require(deps[0]), RN=require(deps[1]), connect=require(deps[2]).connect;
  const Nav=require(deps[3]), el=React.createElement;
  const Home=require(deps[4]).default, Forum=require(deps[5]).default, Member=require(deps[6]).default;
  const Icon=require(deps[7]).default, colors=require(deps[8]).colors, layout=require(deps[9]);
  const login=require(deps[10]).login, notifications=require(deps[11]).notifications, api=require(deps[12]);
  const Categories=require(deps[13]).default;

  const AdaptiveTabs=Nav.createNavigatorFactory(function AdaptiveTabNavigator(props){
    const {initialRouteName,backBehavior,children,screenOptions}=props;
    const {state,descriptors,navigation}=Nav.useNavigationBuilder(Nav.TabRouter,{
      initialRouteName,backBehavior,children,screenOptions
    });
    const m=layout.useLayout(false,navigation);
    const visitedRef=React.useRef({});
    const currentRoute=state.routes[state.index];
    if(currentRoute)visitedRef.current[currentRoute.key]=true;

    const dark=global.darkMode==='1';
    const bg=dark?'#1c1c1c':'#232323';
    const borderCol=dark?'#2e2e2e':'#333333';
    const activeColor=colors.secondary||'#FFA000';
    const inactiveColor='#b8b8b8';
    const ctxWidth=m.width-m.railWidth;

    const onPressRoute=(route,focused)=>{
      const event=navigation.emit({type:'tabPress',target:route.key,canPreventDefault:true});
      if(!focused && !event.defaultPrevented){
        navigation.dispatch(Object.assign({},Nav.TabActions.jumpTo(route.name),{target:state.key}));
      }
    };

    const renderNavItems=()=>state.routes.map((route,index)=>{
      const focused=state.index===index;
      const opts=(descriptors[route.key] && descriptors[route.key].options)||{};
      const title=opts.title||route.name;
      const iconName=opts.icon||'circle';
      const unread=opts.unreadTotal||0;
      const tint=focused?activeColor:inactiveColor;
      const pill=focused?{backgroundColor:'rgba(255,160,0,0.16)',borderRadius:12}:null;
      return el(RN.TouchableOpacity,{
        key:route.key,
        accessibilityRole:'tab',
        accessibilityState:{selected:focused},
        accessibilityLabel:opts.tabBarAccessibilityLabel||title,
        activeOpacity:0.8,
        onPress:()=>onPressRoute(route,focused),
        style:m.useRail
          ?[{alignItems:'center',justifyContent:'center',paddingVertical:10,paddingHorizontal:4,marginVertical:4,marginHorizontal:6},pill]
          :{flex:1,alignItems:'center',justifyContent:'center',paddingVertical:4}
      },
      el(RN.View,{style:{position:'relative',alignItems:'center',justifyContent:'center',minWidth:28,minHeight:24}},
        el(Icon,{name:iconName,size:m.useRail?20:18,color:tint}),
        unread>0?el(RN.View,{
          style:{
            position:'absolute',right:-6,top:-3,backgroundColor:'#e53935',
            minWidth:16,height:16,borderRadius:8,paddingHorizontal:3,
            alignItems:'center',justifyContent:'center'
          }
        },el(RN.Text,{style:{color:'#fff',fontSize:10,fontWeight:'bold'}},unread>99?'99+':String(unread))):null),
      el(RN.Text,{
        numberOfLines:1,
        style:{fontSize:m.useRail?11:10,color:tint,marginTop:2,fontWeight:focused?'600':'400'}
      },title));
    });

    const bar=m.useRail
      ?el(RN.View,{
          style:{
            width:m.railWidth,backgroundColor:bg,borderRightWidth:1,borderRightColor:borderCol,
            paddingTop:12,paddingBottom:12,justifyContent:'flex-start'
          }
        },renderNavItems())
      :el(RN.View,{
          style:{
            backgroundColor:bg,borderTopWidth:1,borderTopColor:borderCol,
            height:54,justifyContent:'center',alignItems:'center'
          }
        },el(RN.View,{
          style:{flexDirection:'row',width:'100%',maxWidth:640,height:54,alignItems:'center'}
        },renderNavItems()));

    const scenes=el(RN.View,{
      style:{flex:1,position:'relative',overflow:'hidden'}
    },el(layout.ContentWidthContext.Provider,{value:ctxWidth},
      state.routes.map((route,index)=>{
        const focused=state.index===index;
        if(!visitedRef.current[route.key])return null;
        return el(RN.View,{
          key:route.key,
          pointerEvents:focused?'auto':'none',
          accessibilityElementsHidden:!focused,
          importantForAccessibility:focused?'yes':'no-hide-descendants',
          style:{
            position:'absolute',top:0,left:0,right:0,bottom:0,
            opacity:focused?1:0,zIndex:focused?1:0
          }
        },descriptors[route.key].render());
      })));

    return el(Nav.NavigationHelpersContext.Provider,{value:navigation},
      el(RN.View,{style:{flex:1,flexDirection:m.useRail?'row-reverse':'column'}},
        scenes,
        bar));
  })();

  const Host=require(deps[14]).default, daily=require(deps[15]), balance=require(deps[16]);
  function Main(props) {
    const [loginReady,setReady]=React.useState(false);
    React.useEffect(function(){
      let active=true;
      balance.savedLogin().then(saved=>{
        if(!active || !saved)return;
        return Promise.resolve(props.login(api.API_MEMBER_LOGIN,saved,true)).then(reply=>{
          if(active && reply && reply.code===200)return props.notifications(api.API_API_NOTIFICATIONS_UNREAD,{},true);
        });
      }).catch(function(){}).then(()=>{if(active)setReady(true);});
      return ()=>{active=false;};
    },[]);
    const tab=(name,title,icon,view,unread)=>el(AdaptiveTabs.Screen,{key:name,name:name,component:view,options:{title:title,tabBarAccessibilityLabel:title,icon:icon,unreadTotal:unread||0}});
    return el(RN.SafeAreaView,{style:{flex:1,paddingTop:RN.StatusBar.currentHeight || 0,backgroundColor:'#232323'}},
      el(AdaptiveTabs.Navigator,{backBehavior:'history'},
        tab('Home','首页','home',Home),
        tab('Categories','分类','th-large',Categories),
        tab('Forum','讨论区','comment-dots',Forum),
        tab('Member','个人中心','user-circle',Member,props.unread)),
      el(Host,{navigation:props.navigation,uid:props.uid,coin:props.coin,info:props.info,loginReady,queryBalance:props.queryBalance,dark:global.darkMode==='1'}));
  }
  Object.defineProperty(exports,'__esModule',{value:true});
  exports.default=connect(function(s){const n=s.Notifications.notifications || {};
    return {uid:daily.user(s.Member),coin:s.Member.memberInfo && s.Member.memberInfo.coin,info:s.Setting && s.Setting.info,unread:s.Member.isLogin ? (Number(n.comic_follow)||0)+(Number(n.site_notice)||0) : 0,darkMode:s.Setting && s.Setting.darkMode};},{login:login,notifications:notifications,queryBalance:balance.refresh})(Main);
},734,[55,2,410,441,803,1652,1871,810,729,2186,731,732,650,1661,1635,2189,2191]);
