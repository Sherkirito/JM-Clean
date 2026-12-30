__d(function(global,require,_i,_a,module,exports,deps){
  const storage=require(deps[0]).AsyncStorage, prefix='jm2clean.history.', indexKey=prefix+'books';
  const listeners=new Set(),pending=new Map(),positions=new Map();
  const resetting=new Map(),resetListeners=new Set(),resetAt=new Map();
  let generation=0;
  let queue=Promise.resolve(), flushing=null, index=null, changed=0;
  let encodedChunks=[];
  const chunkKey=i=>indexKey+'.'+i;
  function unpack(row){
    if(Array.isArray(row)){
      const [id,chapter,title,total,episode,image,update_at]=row;
      row={id,chapter,title,total,episode,image,update_at};
    }
    if(!row || row.id==null || row.chapter==null)return null;
    return Object.assign({},row,{id:String(row.id),chapter:String(row.chapter),title:String(row.title||row.id),total:Math.max(1,Number(row.total)||1)});
  }
  function pack(row){
    const fields=[row.id,row.chapter,row.title,row.total,row.episode,row.image,row.update_at];
    while(fields.length>4 && fields[fields.length-1]==null)fields.pop();
    return fields;
  }
  function parse(raw,fallback){try{return JSON.parse(raw)||fallback;}catch(_){return fallback;}}
  function validId(id){
    return (typeof id==='string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,20}$/.test(String(id));
  }
  function chapterIds(ids){
    return Array.from(new Set(ids.filter(validId).map(String)),id=>Number.isSafeInteger(Number(id))?Number(id):id);
  }
  function broadcast(target,...args){
    target.forEach(fn=>{
      try{fn(...args);}catch(_){console.log('阅读进度视图刷新失败');}
    });
  }
  function notify(book,album){broadcast(listeners,++changed,book,album);}
  function serialize(fn){const next=queue.then(fn);queue=next.catch(()=>{});return next;}
  // 阅读器在请求章节前取一次代次。只淘汰被重置书籍的旧会话，避免退后台或卸载回调写回。
  function session(){return generation;}
  function isResetting(book){return resetting.has(String(book));}
  function subscribeReset(fn){resetListeners.add(fn);return ()=>resetListeners.delete(fn);}
  function obsolete(book,token){
    return isResetting(book) || (token!=null && token<(resetAt.get(String(book))||0));
  }
  async function books(){
    if(index)return index;
    const rawIndex=await storage.getItem(indexKey);
    const value=rawIndex==null?[]:JSON.parse(rawIndex);
    if(Array.isArray(value)){index=value.map(unpack).filter(Boolean);return index;}
    if(!value || value.v!==2 || !Number.isSafeInteger(value.parts) || value.parts<0 || value.parts>100000)throw Error('观看记录索引无法读取');
    const rows=[],chunks=[];
    for(let start=0;start<value.parts;start+=64){
      const keys=Array.from({length:Math.min(64,value.parts-start)},(_,i)=>chunkKey(start+i));
      const parts=new Map(await storage.multiGet(keys));
      for(const key of keys){
        const raw=parts.get(key);
        const part=parse(raw,null);
        if(!Array.isArray(part))throw Error('部分观看记录暂时无法读取');
        chunks.push(raw);
        part.forEach(row=>{const entry=unpack(row);if(entry)rows.push(entry);});
      }
    }
    encodedChunks=chunks;index=rows;
    return index;
  }
  async function latestChapter(book){
    const row=(await serialize(books)).find(item=>item.id===String(book));
    return row?row.chapter:null;
  }
  function info(chapter,params,detail){
    const id=String(chapter.id==null?params.id:chapter.id),book=String(Number(chapter.series_id)>0?chapter.series_id:id);
    const series=Array.isArray(chapter.series)?chapter.series:[], item=series.find(x=>x && String(x.id)===id);
    const album=detail && String(detail.id)===book?detail:null;
    const image=album && album.image || chapter.image;
    const update=album && album.update_at || chapter.update_at;
    const metadata={};
    if(typeof image==='string' && image.trim())metadata.image=image.trim();
    if(typeof update==='number' || typeof update==='string' && update)metadata.update_at=update;
    return Object.assign(metadata,{id:book,chapter:id,title:String(album && album.name || chapter.name || book),episode:item && (item.sort||item.episode) || params.episode || (item?series.indexOf(item)+1:null),total:chapter.images.length});
  }
  function open(entry,token){
    if(obsolete(entry.id,token))return Promise.resolve();
    return serialize(async()=>{
      const old=await books(),key='series_history_'+entry.id;
      const saved=parse(await storage.getItem(key),{});
      const prior=typeof saved==='object'?saved:{}, visited=Array.isArray(prior[0])?prior[0]:[];
      prior[0]=chapterIds(visited.concat(entry.chapter));
      const previousIndex=old.findIndex(row=>row.id===entry.id),previous=old[previousIndex];
      const list=[Object.assign({},previous,entry)].concat(old.filter(row=>row.id!==entry.id));
      const chunks=encodedChunks.slice();
      const values=[[key,JSON.stringify(prior)],['series_latest_view_'+entry.id,entry.chapter]];
      const end=encodedChunks.length && previousIndex>=0?previousIndex+1:list.length;
      for(let start=0;start<end;start+=128){
        const i=start/128, raw=JSON.stringify(list.slice(start,start+128).map(pack));
        chunks[i]=raw;if(raw!==encodedChunks[i])values.push([chunkKey(i),raw]);
      }
      if(!index || encodedChunks.length!==chunks.length)values.push([indexKey,JSON.stringify({v:2,parts:chunks.length})]);
      if(entry.episode!=null)values.push(['last_viewed_chapter_'+entry.id,String(entry.episode)]);
      await storage.multiSet(values);index=list;encodedChunks=chunks;notify(entry.id);
    });
  }
  function flush(){
    if(flushing)return flushing;
    if(!pending.size)return Promise.resolve();
    // 在队列中取本次快照。排在重置之后的写入不能持有重置前的页码。
    flushing=serialize(async()=>{
      const batch=Array.from(pending);
      if(batch.length)await storage.multiSet(batch.map(([id,page])=>[prefix+'page.'+id,String(page)]));
      batch.forEach(([id,page])=>{if(pending.get(id)===page)pending.delete(id);});
    }).then(()=>{
      flushing=null;return flush();
    },()=>{flushing=null;});
    return flushing;
  }
  function save(id,page,token,book){
    if(!Number.isInteger(page)||page<0 || obsolete(book,token))return;
    id=String(id);positions.delete(id);positions.set(id,page);
    if(positions.size>128)positions.delete(positions.keys().next().value);
    pending.set(id,page);flush();
  }
  async function position(id){
    if(resetting.size)await queue;
    const revision=generation;
    id=String(id);if(pending.has(id))return pending.get(id);
    if(positions.has(id))return positions.get(id);
    const raw=await storage.getItem(prefix+'page.'+id);
    if(revision!==generation || resetting.size)return position(id);
    if(pending.has(id))return pending.get(id);
    if(positions.has(id))return positions.get(id);
    const value=Number(raw);return Number.isInteger(value)&&value>=0?value:0;
  }
  async function list(){
    const records=await serialize(books);
    if(!records.length)return [];
    const values=new Map();
    for(let start=0;start<records.length;start+=192){
      const keys=records.slice(start,start+192).map(row=>prefix+'page.'+row.chapter);
      for(const [key,page] of await storage.multiGet(keys))values.set(key,page);
      if(keys.some(key=>values.get(key)===undefined))throw Error('本机阅读进度读取失败，请重试');
    }
    if(index!==records)return list();
    return records.map(row=>Object.assign({},row,{page:pending.has(row.chapter)?pending.get(row.chapter):positions.has(row.chapter)?positions.get(row.chapter):
      Math.max(0,Math.min(row.total-1,Number(values.get(prefix+'page.'+row.chapter))||0))}));
  }
  async function commitReset(book,extraChapters,albumId){
    const old=await books(),seriesKey='series_history_'+book,latestKey='series_latest_view_'+book;
    // 基线包装的 multiGet 会把底层读取失败当成缺失值。此处必须能区分两者。
    const [rawSeries,latest]=await Promise.all([storage.getItem(seriesKey),storage.getItem(latestKey)]);
    const prior=rawSeries?JSON.parse(rawSeries):{};
    const visited=prior && Array.isArray(prior[0])?prior[0]:[];
    const removed=old.findIndex(row=>row.id===book);
    const ids=chapterIds(visited.concat(extraChapters,[latest,removed<0?null:old[removed].chapter,albumId])).map(String);
    if(!ids.length)ids.push(book);

    const empty=ids.map(id=>prefix+'page.'+id),values=[];
    empty.push(latestKey,'last_viewed_chapter_'+book);
    if(validId(albumId) && String(albumId)!==book)empty.push('last_viewed_chapter_'+albumId);
    if(rawSeries){
      const rest=Object.assign({},prior);
      delete rest[0];
      if(Object.keys(rest).length)values.push([seriesKey,JSON.stringify(rest)]);
      else empty.push(seriesKey);
    }

    let next=old,chunks=encodedChunks;
    if(removed>=0){
      next=old.filter(row=>row.id!==book);
      const count=Math.ceil(next.length/128);
      chunks=encodedChunks.slice(0,count);
      for(let i=encodedChunks.length?Math.floor(removed/128):0;i<count;i++){
        const raw=JSON.stringify(next.slice(i*128,(i+1)*128).map(pack));
        chunks[i]=raw;
        if(raw!==encodedChunks[i])values.push([chunkKey(i),raw]);
      }
      for(let i=count;i<encodedChunks.length;i++)empty.push(chunkKey(i));
      if(!encodedChunks.length || encodedChunks.length!==count){
        values.push([indexKey,JSON.stringify({v:2,parts:count})]);
      }
    }

    // 本包 Android AsyncStorage 的一次 multiSet 对应一个 SQLite 事务。
    // 空串与缺失值都表示无进度，进程在提交后退出也不会留下半本旧记录。
    await storage.multiSet(values.concat(empty.map(key=>[key,''])));
    index=next;encodedChunks=chunks;
    // 物理回收空键不影响重置结果。留在同一队列中，避免删掉新会话写入。
    try{
      for(let i=0;i<empty.length;i+=128)await storage.multiRemove(empty.slice(i,i+128));
    }catch(_){}
    return ids;
  }
  function resetBook(bookId,extraChapters,albumId){
    if(!validId(bookId))return Promise.reject(Error('无效的漫画编号'));
    const book=String(bookId);
    if(resetting.has(book))return resetting.get(book);
    const chapters=Array.isArray(extraChapters)?extraChapters.slice():[];
    const task=serialize(async()=>{
      let success=false;
      try{
        const ids=await commitReset(book,chapters,albumId);
        ids.forEach(id=>{pending.delete(id);positions.delete(id);});
        resetAt.set(book,++generation);
        success=true;
      }finally{
        resetting.delete(book);
        if(success)notify(book,albumId==null?undefined:String(albumId));
        broadcast(resetListeners,book,false,success);
      }
    });
    resetting.set(book,task);
    broadcast(resetListeners,book,true,false);
    return task;
  }
  function backupTransaction(work){
    return flush().then(()=>serialize(async()=>{
      if(pending.size)throw Error('阅读进度尚未写入，请重试');
      const records=await books();
      return work(records.map(pack),()=>{index=null;encodedChunks=[];positions.clear();notify();});
    }));
  }
  Object.assign(exports,{info,open,position,save,flush,list,notify,chapterIds,resetBook,backupTransaction,
    session,latestChapter,isResetting,subscribeReset,subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}});
},2161,[2]);
