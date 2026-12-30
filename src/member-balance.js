__d(function(global,require,_i,_a,module,exports,deps){
  const storage=require(deps[0]).AsyncStorage,api=require(deps[1]),types=require(deps[2]),daily=require(deps[3]);
  // 复用冷启动的会员资料请求。账号信息只交给现有网络层，不写签到记录或日志。
  async function savedLogin(){
    const raw=await storage.getItem('loginInfo');
    const saved=raw && JSON.parse(raw);
    return saved && saved.username && saved.password?saved:null;
  }
  const number=value=>(typeof value==='string' || typeof value==='number') &&
    /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value));
  function refresh(uid,host,current){
    return async (dispatch,getState)=>{
      const member=getState().Member;
      const valid=()=>{
        const live=getState().Member;
        return current() && host===global.api_host && daily.user(live)===uid &&
          !live.isLoading && live.memberInfo===member.memberInfo;
      };
      if(!uid || !host || !valid())return;
      const saved=await savedLogin(),before=member.memberInfo;
      if(!valid() || !saved)return;
      const name=value=>String(value||'').trim().toLowerCase();
      if(!name(saved.username) || ![before.username,before.email].some(v=>name(v)===name(saved.username)))return;
      const data=await daily.request('fetchPost',api.API_MEMBER_LOGIN,saved);
      if(!valid() || !data || String(data.uid)!==uid || !number(data.coin) || !number(data.exp))return;
      // 只采用同一账号的服务端数值，不能把回执上的奖励再加一次。
      const info=Object.assign({},before,{coin:data.coin,exp:data.exp});
      for(const key of ['level','nextLevelExp'])if(number(data[key]))info[key]=data[key];
      if(typeof data.level_name==='string')info.level_name=data.level_name;
      dispatch({type:types.GET_MEMBER_INFO,memberInfo:{code:200,data:info}});
      return {coin:data.coin,exp:data.exp,at:Date.now()};
    };
  }
  Object.assign(exports,{savedLogin,refresh});
},2191,[2,650,662,2189]);
