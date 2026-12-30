__d(function(global, require, _i, _a, module, exports, deps) {
  const RN=require(deps[0]), React=require(deps[1]), el=React.createElement;
  const keys={tap:'jm2clean.reader.tapTurn',auto:'jm2clean.dailySign.auto',popup:'jm2clean.dailySign.popup'};
  const modes=[['1','全部开启'],['paged','仅分页'],['0','全部关闭']];
  const normalize=v=>v==='0'||v===false?'0':v==='paged'?'paged':'1';
  const listeners=new Set(), changed=new Set();
  // 读取完成前，手动打开日历也不能误触发自动签到。
  let values={tap:'1',auto:false,popup:false,ready:false},loading=null,queue=Promise.resolve();
  const read=()=>values;
  function update(part){
    values=Object.assign({},values,part);
    listeners.forEach(fn=>fn(values));
  }
  function subscribe(fn){
    listeners.add(fn);fn(values);
    return ()=>listeners.delete(fn);
  }
  async function readStored(){
    const names=Object.values(keys);
    const rows=await RN.AsyncStorage.multiGet(names);
    // 原生缺键返回 null，基线包装层吞掉读取错误时返回 undefined。
    // 只有明确缺键的首次使用，才按默认值开启自动签到。
    const stored=new Map(rows);
    const tap=stored.get(keys.tap),auto=stored.get(keys.auto),popup=stored.get(keys.popup);
    const flags=[null,'0','1'];
    if(rows.length!==names.length || !flags.includes(auto) || !flags.includes(popup) ||
       !(tap===null || modes.some(([value])=>value===tap)))throw Error('读取偏好设置失败');
    return {tap:normalize(tap),auto:auto!=='0',popup:popup==='1'};
  }
  function load(){
    if(loading)return loading;
    loading=readStored().then(part=>{
      // 加载途中已经改过的选项以界面选择为准。
      changed.forEach(k=>delete part[k]);
      update(Object.assign(part,{ready:true}));
    },()=>{
      // 无法读出用户的选择时，不擅自执行自动签到。
      loading=null;update({auto:changed.has('auto')?values.auto:false,ready:changed.has('auto')});
    });
    return loading;
  }
  function set(key,value){
    const v=key==='tap'?normalize(value):!!value;
    changed.add(key);
    update({[key]:v,ready:values.ready||key==='auto'});
    queue=queue.then(()=>RN.AsyncStorage.setItem(keys[key],key==='tap'?v:v?'1':'0')).catch(()=>{
      RN.ToastAndroid.show('设置在本次使用中有效，本机保存失败',RN.ToastAndroid.SHORT);
    });
    return queue;
  }
  function usePreferences(){
    const [state,refresh]=React.useState(read);
    React.useEffect(()=>{const off=subscribe(refresh);load();return off;},[]);
    return state;
  }
  function Switches({dark}){
    const state=usePreferences();
    function row(key,title,hint){
      return el(RN.View,{style:{minHeight:64,flexDirection:'row',alignItems:'center',paddingHorizontal:14,paddingVertical:10}},
        el(RN.View,{style:{flex:1,marginRight:8}},
          el(RN.Text,{style:{color:dark?'#fafafa':'#202023',fontSize:15,fontWeight:'600'}},title),
          el(RN.Text,{style:{marginTop:4,fontSize:12,lineHeight:17,color:dark?'#afafb5':'#64646b'}},hint)),
        el(RN.Switch,{value:state[key],accessibilityLabel:title,onValueChange:v=>set(key,v),
          thumbColor:state[key]?'#ff7a00':'#eee',trackColor:{true:'#ffaf66',false:'#88888b'}}));
    }
    return el(RN.View,null,
      row('auto','自动签到',state.auto?'登录后每天自动签到，无需手动操作':'只在点击「立即签到」时提交'),
      el(RN.View,{style:{height:RN.StyleSheet.hairlineWidth,marginHorizontal:14,backgroundColor:dark?'#454548':'#dfdfe3'}}),
      row('popup','每天首次打开弹出签到信息',state.popup?(state.auto?'签到后显示本月日历和奖励':'打开日历，提醒你手动签到'):'不自动弹窗，可在签到活动中查看'));
  }
  Object.assign(exports,{read,subscribe,set,load,normalize,modes,Switches,usePreferences});
},2188,[2,55]);
