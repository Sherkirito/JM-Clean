__d(function(global,require,_i,_a,module,exports,deps){
  const React=require(deps[0]),RN=require(deps[1]),layout=require(deps[2]),image=require(deps[3]);
  const el=React.createElement, FastImage=image.default||image;
  const accent=require(deps[4]).colors.secondary || '#ff7a00';
  const absolute={position:'absolute',left:0,right:0,top:0,bottom:0};
  function theme(dark){
    return {dark,accent,base:dark?'#1c1c1e':'#fff',cell:dark?'#2c2c2e':'#f4f4f6',
      ink:dark?'#fafafa':'#1a1a1c',soft:dark?'#b8b8c0':'#65656b',warm:dark?'#432d1c':'#fff1e4',
      strong:dark?'#ffb46b':'#a44500',line:dark?'#46464a':'#dedee4'};
  }
  function url(raw,base){
    if(typeof raw!=='string')return '';
    let s=raw.trim();
    if(!s || /[\x00-\x1f\\]/.test(s))return '';
    if(s.slice(0,2)==='//')s='https:'+s;
    if(!/^[a-z][\w+.-]*:/i.test(s)){
      if(!base)return '';
      const root=String(base).trim().replace(/\/+$/,'');
      s=(/^https?:\/\//i.test(root)?root:'https://'+root.replace(/^\/\//,''))+'/'+s.replace(/^\/+/,'');
    }
    return /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:[/?#]|$)/i.test(s)?s:'';
  }
  function open(uri){
    const target=url(uri);
    if(target)RN.Linking.openURL(target).catch(()=>RN.ToastAndroid.show('无法打开链接',RN.ToastAndroid.SHORT));
  }
  function button(label,onPress,style,textStyle,disabled){
    return el(RN.TouchableOpacity,{accessibilityRole:'button',accessibilityLabel:label,onPress,disabled:!!disabled,
      style:[{minHeight:40,borderRadius:12,paddingHorizontal:12,alignItems:'center',justifyContent:'center',opacity:disabled?0.6:1},style]},
      el(RN.Text,{style:[{fontSize:14,fontWeight:'600',color:'#fff'},textStyle]},label));
  }
  function Preview({uri,close}){
    const [failed,error]=React.useState(false), [serial,retry]=React.useState(0);
    const m=layout.useLayout(false), pos=React.useRef({s:1,x:0,y:0}).current;
    const pan=React.useRef(new RN.Animated.ValueXY()).current,scale=React.useRef(new RN.Animated.Value(1)).current;
    const gesture=React.useRef({}).current;
    function move(s,x,y){
      const dx=m.width*(s-1)/2,dy=m.height*(s-1)/2;
      pos.x=Math.max(-dx,Math.min(dx,x));pos.y=Math.max(-dy,Math.min(dy,y));pos.s=s;
      pan.setValue({x:pos.x,y:pos.y});scale.setValue(s);
    }
    React.useEffect(()=>{move(1,0,0);gesture.n=0;},[uri,m.width,m.height]);
    function touch(e){
      const t=e.nativeEvent.touches;if(!t.length)return;
      const a=t[0],b=t[1]||a,x=(a.pageX+b.pageX)/2,y=(a.pageY+b.pageY)/2;
      const dist=Math.max(1,Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY));
      if(gesture.n!==t.length){
        Object.assign(gesture,{n:t.length,x,y,dist,start:pos.s,tx:pos.x,ty:pos.y});return;
      }
      const s=Math.min(5,Math.max(1,gesture.start*dist/gesture.dist));
      move(s,gesture.tx+x-gesture.x+(1-s/gesture.start)*(gesture.x-m.width/2-gesture.tx),
        gesture.ty+y-gesture.y+(1-s/gesture.start)*(gesture.y-m.height/2-gesture.ty));
    }
    return el(RN.View,{style:[absolute,{backgroundColor:'#000',zIndex:20}]},
      el(RN.View,{style:absolute,onStartShouldSetResponder:()=>true,onResponderGrant:e=>{gesture.n=0;touch(e);},
        onResponderMove:touch,onResponderRelease:()=>{gesture.n=0;}},
        el(RN.Animated.View,{style:[absolute,{transform:[{translateX:pan.x},{translateY:pan.y},{scale}]}]},
          el(FastImage,{source:{uri},key:serial,style:absolute,resizeMode:'contain',onError:()=>error(true)}))),
      failed && el(RN.View,{style:[absolute,{justifyContent:'center',alignItems:'center'}]},
        button('图片加载失败，点击重试',()=>{error(false);retry(n=>n+1);},{backgroundColor:'#333'})),
      el(RN.View,{style:{flexDirection:'row',justifyContent:'flex-end',padding:12,paddingTop:16}},
        button('浏览器打开',()=>open(uri),{backgroundColor:'#27272acc',marginRight:8}),
        button('关闭',close,{backgroundColor:'#27272acc'})));
  }
  Object.assign(exports,{theme,url,open,button,Preview,FastImage,absolute});
},2190,[55,2,2186,730,729]);
