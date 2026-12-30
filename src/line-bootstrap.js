__d(function(global,require,_i,_a,module,exports,deps){
  const storage=require(deps[0]).AsyncStorage;
  const key='jm2clean.lines.mirror';
  // 只记住上次可用的配置源编号。服务地址仍以本次返回的合法配置为准。
  function start(urls,parse,preferred){
    const live=new Set(),remaining=[0,2,1];
    let timer,done=false,finish;
    const task=new Promise(resolve=>{finish=resolve;});
    function end(result){
      if(done)return;
      done=true;clearTimeout(timer);
      live.forEach(xhr=>xhr.abort());live.clear();
      finish(result);
    }
    function launch(){
      clearTimeout(timer);
      if(done)return;
      if(!remaining.length){if(!live.size)end(null);return;}
      const index=remaining.shift(),xhr=new XMLHttpRequest();
      live.add(xhr);
      function complete(){
        if(done || !live.delete(xhr))return;
        let source=null;
        try{if(xhr.status===200)source=parse(xhr.responseText);}catch(_){}
        if(!source){launch();return;}
        end({index,source});
        if(String(index)!==preferred)storage.setItem(key,String(index)).catch(()=>{});
      }
      try{
        xhr.open('GET',urls[index],true);
        xhr.withCredentials=false;
        xhr.timeout=3000;
        xhr.onload=xhr.ontimeout=xhr.onerror=xhr.onabort=complete;
        xhr.send();
      }catch(_){complete();}
      if(!done && remaining.length && live.has(xhr))timer=setTimeout(launch,500);
    }
    task.abort=()=>end(null);
    // 首次只并发两个很小的公共配置文件，之后给上次的赢家半秒独占时间。
    const at=remaining.findIndex(n=>String(n)===preferred);
    if(at>=0)remaining.unshift(remaining.splice(at,1)[0]);
    launch();
    if(at<0 && live.size===1 && remaining.length===2)launch();
    return task;
  }
  exports.start=start;
  exports.preferred=()=>storage.getItem(key).catch(()=>null);
},2192,[2]);
