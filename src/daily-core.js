__d(function(global, require, _i, _a, module, exports, deps) {
  const RN=require(deps[0]), api=require(deps[1]), client=require(deps[2]).default;
  const preferences=require(deps[3]);
  const offset=8*3600000;
  const dayAt=ms=>new Date(ms+offset).toISOString().slice(0,10);
  const nextDay=ms=>86400000-(ms+offset)%86400000+250;
  const id=v=>typeof v==='string'||typeof v==='number'?String(v).trim():'';
  function user(member){
    const uid=member && member.isLogin && member.memberInfo?id(member.memberInfo.uid):'';
    return uid==='0'?'':uid;
  }
  function flag(v){
    if(v===true || v===1 || v==='1')return true;
    if(v===false || v===0 || v==='0')return false;
    return null;
  }
  function calendar(data,day){
    if(!data || !Array.isArray(data.record))return null;
    const month=day.slice(0,7),date=Number(day.slice(8));
    const days=new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate();
    const rows=Array.isArray(data.record[0])?data.record:[data.record];
    const cells=[],seen=new Set();
    let today=null,count=0;
    for(const row of rows){
      if(!Array.isArray(row))return null;
      for(const cell of row){
        const raw=cell && id(cell.date);
        if(!cell || raw==='00'||raw==='0'){cells.push(null);continue;}
        const n=Number(raw);
        if(!/^\d{1,2}$/.test(raw)||n<1||n>days||seen.has(n))return null;
        seen.add(n);
        // 原日历会将未签的奖励日标成 null。与缺少 signed 的异常数据分开处理。
        const item={n,signed:cell.signed===null?false:flag(cell.signed),bonus:flag(cell.bonus)===true};
        if(item.signed)count++;
        if(n===date)today=item;
        cells.push(item);
      }
      if(rows.length>1)while(cells.length%7)cells.push(null);
    }
    if(!today || today.signed===null || (!today.signed && (!id(data.daily_id)||id(data.daily_id)==='0')))return null;
    return {day,month,days,date,cells,today,count,data,event:id(data.daily_id)};
  }
  // 每个请求都由现有网络层完成。它的返回值只代表结束，业务结果在回调中。
  function request(method,url,params){
    return new Promise((resolve,reject)=>{
      client[method](url,params,reply=>{
        if(!reply || Number(reply.code)!==200){
          const auth=reply && (Number(reply.code)===401 || Number(reply.code)===403);
          reject(Object.assign(new Error(auth?'登录已失效，请重新登录':'服务暂不可用，请稍后重试'),{auth,refused:true}));
        }else resolve(reply.data);
      },()=>reject(new Error('网络连接失败，请检查线路')));
    });
  }
  function create({storage=RN.AsyncStorage,now=Date.now,prefs=preferences,call=request}={}){
    const listeners=new Set(),writes=new Map(),uncertain=new Set();
    let session=null,queue=Promise.resolve(),active=true;
    let state={uid:'',day:'',dialog:null,busy:false};
    function publish(fields){
      state=Object.assign({},state,fields);
      listeners.forEach(fn=>fn(state));
    }
    const valid=s=>session===s && s.day===dayAt(now());
    function bind(uid,host,query=session && session.query,coin){
      uid=id(uid);const day=dayAt(now());
      if(arguments.length<4 && session && uid===session.uid)coin=session.coin;
      if(session && uid===session.uid && host===session.host && day===session.day){
        session.query=query;session.coin=coin;
        return false;
      }
      session={uid,day,host,query,coin,key:'jm2clean.dailySign.state.'+uid,slot:uid+'@'+day,record:{},pending:null,auth:false};
      state={uid,day,calendar:null,error:'',busy:false,dialog:null,pending:false,signed:false,msg:'',automatic:false};
      publish({});
      return true;
    }
    async function load(s){
      if(!s.loading)s.loading=queue.then(()=>storage.getItem(s.key)).then(raw=>{
        try{
          const record=JSON.parse(raw);
          if(record && typeof record==='object')s.record=record;
        }catch(_){}
        if(valid(s) && s.record.signedDay===s.day)publish({signed:true,msg:id(s.record.lastMsg),automatic:!!s.record.automatic});
      }).catch(()=>{});
      return s.loading;
    }
    function save(s,fields){
      if(!valid(s))return;
      Object.assign(s.record,fields);
      const raw=JSON.stringify(s.record);
      queue=queue.then(()=>storage.setItem(s.key,raw)).catch(()=>{});
    }
    function success(s,msg,automatic){
      uncertain.delete(s.slot);
      save(s,{signedDay:s.day,lastMsg:msg,automatic});
      publish({signed:true,msg,automatic,error:''});
    }
    // 查余额不走签到流程。失败时保留回执，不覆盖会员资料或触发再次提交。
    function refreshBalance(){
      const s=session;
      if(!s || !valid(s) || !active || !s.uid || !s.query || !state.signed)return Promise.resolve();
      if(s.refreshing)return s.refreshing;
      s.refreshing=Promise.resolve().then(()=>{
        if(valid(s) && active)return s.query(s.uid,s.host,()=>valid(s));
      }).then(balance=>{
        if(!balance)throw new Error();
        if(valid(s)){
          const delta=s.beforeCoin==null?null:Number(balance.coin)-s.beforeCoin;
          publish({balance:Object.assign({},balance,{delta}),checking:false});
        }
      }).catch(()=>{
        if(valid(s))publish({checking:false,balanceError:'余额未能刷新，请稍后重试'});
      }).then(()=>{s.refreshing=null;});
      publish({checking:true,balance:null,balanceError:''});
      return s.refreshing;
    }
    async function fetchCalendar(s){
      const data=await call('fetchGet',api.API_DAILY,{user_id:s.uid});
      if(!valid(s))return null;
      const cal=calendar(data,s.day);
      if(!cal)throw new Error('当月签到数据不完整，请稍后重试');
      return cal;
    }
    function wantsPopup(s){
      return prefs.read().popup && s.record.popupDay!==s.day;
    }
    // 手动查看、定时检查、立即签到共享查询。变更账号、日期、线路时旧响应全部失效。
    async function perform(s,job){
      await load(s);
      if(!valid(s))return;
      if(writes.has(s.slot))await writes.get(s.slot).catch(()=>{});
      if(!valid(s))return;
      const cached=s.record.signedDay===s.day;
      if(!job.view && !job.sign && (!active || (!wantsPopup(s) && (!prefs.read().auto||cached))))return;
      let cal=await fetchCalendar(s);
      if(!cal || !valid(s))return;
      publish({calendar:cal,error:''});
      if(cal.today.signed){
        success(s,cached?state.msg:'',cached && state.automatic);
      }else if(!cached && active && (job.sign || (prefs.read().auto && !uncertain.has(s.slot)))){
        if(job.sign && job.event!==cal.event)throw new Error('活动已更新，请确认日历后再签到');
        if(!valid(s) || !active || (!job.sign && !prefs.read().auto))return;
        // 只在本次提交前记录同一账号的显示余额。仅留在内存，旧回执不能反推余额。
        s.beforeCoin=/^\d+$/.test(id(s.coin)) && Number.isSafeInteger(Number(s.coin))?Number(s.coin):null;
        const post=call('fetchPost',api.API_DAILY_CHECK,{user_id:s.uid,daily_id:cal.event});
        writes.set(s.slot,post);
        let result;
        try{result=await post;}
        catch(err){
          if(!err.refused)uncertain.add(s.slot);
          if(!valid(s))return;
          if(err.refused)throw err;
          // 服务端可能已经入账。只补查一次，不因响应丢失再次提交。
          cal=await fetchCalendar(s);
          if(!valid(s) || !cal)return;
          publish({calendar:cal});
          if(!cal.today.signed)throw new Error('未确认签到结果，请稍后手动重试');
        }finally{if(writes.get(s.slot)===post)writes.delete(s.slot);}
        if(!valid(s))return;
        success(s,id(result && result.msg),!job.sign);
        // 仅本次提交成功或超时后查实已签时同步一次，不阻塞日历和静默签到。
        refreshBalance();
        if(!cal.today.signed){
          // 只有需要展示日历时才重新查询连签进度及本月奖励。
          if(!job.view && !state.dialog && !wantsPopup(s)){publish({calendar:null});return;}
          try{
            const fresh=await fetchCalendar(s);
            if(!valid(s))return;
            if(fresh && fresh.today.signed)cal=fresh;
          }catch(_){}
          if(!valid(s))return;
          publish({calendar:cal});
        }
      }
      if(valid(s) && wantsPopup(s) && !state.dialog)publish({pending:true});
    }
    function run(reason){
      if(!session)return Promise.resolve();
      bind(session.uid,session.host);
      const s=session,view=reason==='view',sign=reason==='sign';
      if(!s.uid || !s.host || !active)return Promise.resolve();
      if(view)publish({dialog:'manual',pending:false});
      if(s.auth){if(view)publish({error:'登录已失效，请重新登录'});return Promise.resolve();}
      if(s.pending){
        if(view)s.pending.view=true;
        return s.pending.promise;
      }
      if(!view && !sign && !prefs.read().auto && !prefs.read().popup)return Promise.resolve();
      if(sign && (!state.calendar || state.signed))return Promise.resolve();
      const job={view,sign,event:state.calendar && state.calendar.event};
      s.pending=job;
      job.promise=Promise.resolve().then(()=>perform(s,job)).catch(err=>{
        if(!valid(s))return;
        if(err.auth)s.auth=true;
        publish({error:err.message || '签到失败，请稍后重试'});
        if(state.calendar && wantsPopup(s) && !state.dialog && !s.auth)publish({pending:true});
      }).then(()=>{
        s.pending=null;
        if(valid(s))publish({busy:false});
      });
      publish({busy:true});
      return job.promise;
    }
    function present(safe){
      if(!session || !valid(session) || !active || !safe || !state.pending || state.busy || !state.calendar || !wantsPopup(session))return;
      publish({dialog:'auto',pending:false});
    }
    function shown(day,uid){
      if(!session || !valid(session) || !state.dialog || !state.calendar || state.uid!==uid || state.day!==day)return;
      if(session.record.popupDay!==day)save(session,{popupDay:day});
    }
    function close(){publish({dialog:null,pending:false});}
    function optionsChanged(){
      if(!prefs.read().popup && (state.pending || state.dialog==='auto'))publish({pending:false,dialog:state.dialog==='auto'?null:state.dialog});
    }
    return {bind,run,refreshBalance,present,shown,close,optionsChanged,read:()=>state,flush:()=>queue,
      active(value){active=value;},subscribe(fn){listeners.add(fn);fn(state);return ()=>listeners.delete(fn);}};
  }
  // 首屏的推荐和最新上传都返回后，再安排后台签到。
  let finishHome;
  const homeReady=new Promise(resolve=>{finishHome=resolve;});
  Object.assign(exports,{homeReady,finishHome,create,calendar,dayAt,nextDay,user,request,service:create()});
},2189,[2,650,648,2188]);
