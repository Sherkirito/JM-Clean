// 阅读引擎浏览器测试：模拟来源章节模板，检查解扰、翻页、合页、模式切换、条漫、过渡页和自动翻页。
// 依赖：playwright-core（Edge）与 acorn，用 NODE_PATH 指向临时安装目录。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {chromium} = require('playwright-core');
const engine = fs.readFileSync(path.join(__dirname, '../src/reader-layout.js'), 'utf8');
const protect = fs.readFileSync(path.join(__dirname, '../src/reader-protection.js'), 'utf8');
const SITE = 'https://site.test';

function sliceCount(aid, stem) {
  let key = crypto.createHash('md5').update(String(aid) + stem).digest('hex').slice(-1).charCodeAt(0);
  if (aid >= 268850 && aid <= 421925) key %= 10; else if (aid >= 421926) key %= 8;
  return key >= 0 && key <= 9 ? key * 2 + 2 : 10;
}

// 生成带页码和色带的页面原图，以及按来源规则打乱后的图片。
async function makeImages(browser, specs) {
  const tab = await browser.newPage();
  const out = await tab.evaluate(specs => specs.map(s => {
    const a = document.createElement('canvas'); a.width = s.w; a.height = s.h;
    const g = a.getContext('2d');
    if (s.tone) {
      // 细网点：每 3 像素一个黑点，缩小时如果只做双线性取样就会出现摩尔纹。
      const data = g.createImageData(s.w, s.h), px = data.data;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        const k = (y * s.w + x) * 4, v = x % 3 === 0 && y % 3 === 0 ? 0 : 255;
        px[k] = px[k + 1] = px[k + 2] = v; px[k + 3] = 255;
      }
      g.putImageData(data, 0, 0);
    } else {
      for (let y = 0; y < s.h; y += 10) { g.fillStyle = 'hsl(' + ((y * 7 + s.n * 40) % 360) + ',70%,' + (35 + (y / 10 % 3) * 15) + '%)'; g.fillRect(0, y, s.w, 10); }
      g.fillStyle = '#fff'; g.font = 'bold ' + Math.floor(s.h / 4) + 'px sans-serif'; g.textAlign = 'center';
      g.fillText(String(s.n + 1), s.w / 2, s.h / 2);
    }
    const plain = a.toDataURL('image/png');
    let scrambled = plain;
    if (s.slices > 1) {
      const b = document.createElement('canvas'); b.width = s.w; b.height = s.h;
      const ctx = b.getContext('2d'), num = s.slices, rest = s.h % num, base = Math.floor(s.h / num);
      for (let i = 0; i < num; i++) {
        let height = base, to = base * i;
        const from = s.h - base * (i + 1) - rest;
        if (i === 0) height += rest; else to += rest;
        ctx.drawImage(a, 0, to, s.w, height, 0, from, s.w, height);
      }
      scrambled = b.toDataURL('image/png');
    }
    return {plain, scrambled};
  }), specs);
  await tab.close();
  return out.map(o => ({plain: Buffer.from(o.plain.split(',')[1], 'base64'), scrambled: Buffer.from(o.scrambled.split(',')[1], 'base64')}));
}

function templateHtml({aid, count, withGetNum}) {
  const files = Array.from({length: count}, (_, i) => String(i + 1).padStart(5, '0') + '.webp');
  return `<html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://ads.test/gtag.js"></script>
${withGetNum ? '<script src="/templates/js/getnum.js"></script>' : ''}
<script>var aid = ${aid}; var speed = ''; var scramble_id = 220980;</script>
<style>img{vertical-align:middle}.hide{display:none!important}</style></head>
<body style="margin:0 !important;"><div id="container"><div id="photo-container">
<div class="ad-body"><a href="https://ads.test/x"><img src="https://ads.test/banner.gif"></a></div>
<div class="center scramble-page thewayhome"><a href="/payment"><img src="/static/ad.jpg"></a></div>
</div></div>
<div id="photo-container_tpl" style="display:none;"><div class="center scramble-page"><div style="height:0"></div>
<img src="/templates/img/app-loading.gif" class="lazy_img" data-original="" style="min-height:200px"/></div></div>
<script>
const result = {images: ${JSON.stringify(files)}};
const config = {jmid: '${aid}', imghost: '${SITE}', cache: ''};
const template = document.getElementById("photo-container_tpl").children[0];
const container = document.getElementById("photo-container");
const secondDiv = container.children[1];
result.images.forEach((image, index) => {
  const clone = template.cloneNode(true); clone.id = image;
  const div1 = clone.querySelector("div"); div1.id = 'page_' + index; div1.setAttribute("data-page", index);
  const img = clone.querySelector("img"); img.id = 'album_photo_' + index;
  img.setAttribute("data-original", config.imghost + '/media/photos/' + config.jmid + '/' + image + config.cache);
  if (secondDiv) container.insertBefore(clone, secondDiv); else container.appendChild(clone);
});
</script></body></html>`;
}

async function openReader(browser, {aid = 350234, count = 6, specs, options = {}, withGetNum = false, viewport = {width: 400, height: 640}, delay = 0, gates = {}, shortTimers = false}) {
  const all = specs || Array.from({length: count}, (_, n) => ({n, w: 300, h: 450}));
  all.forEach(s => { s.slices = aid >= 220980 ? sliceCount(aid, String(s.n + 1).padStart(5, '0')) : 1; });
  const images = await makeImages(browser, all);
  const context = await browser.newContext({viewport, hasTouch: false});
  const page = await context.newPage();
  const stats = {requests: [], blocked: 0};
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== SITE) { stats.blocked++; return route.abort(); }
    if (url.pathname === '/chapter_view_template') return route.fulfill({contentType: 'text/html', body: templateHtml({aid, count, withGetNum})});
    if (url.pathname === '/templates/js/getnum.js') {
      // 来源 get_num 的等价实现：由测试端预先算好分块数。
      const table = {}; all.forEach(s => { table[String(s.n + 1).padStart(5, '0')] = s.slices; });
      return route.fulfill({contentType: 'text/javascript', body: 'window.md5=function(){};window.getNumCalls=0;window.get_num=function(a,p){window.getNumCalls++;return ' + JSON.stringify(table) + '[atob(p)];};'});
    }
    const m = /^\/media\/photos\/\d+\/(\d+)\.webp$/.exec(url.pathname);
    if (m) {
      const i = Number(m[1]) - 1;
      stats.requests.push(i);
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (gates[i]) await gates[i];
      return route.fulfill({contentType: 'image/png', body: aid >= 220980 ? images[i].scrambled : images[i].plain});
    }
    return route.fulfill({status: 404, body: ''});
  });
  if(shortTimers)await page.addInitScript(()=>{
    const timer=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>timer(fn,ms===15000?250:ms===1200?100:ms,...args);
  });
  await page.addInitScript(() => {
    window.events = [];
    window.ReactNativeWebView = {postMessage: raw => window.events.push(JSON.parse(raw))};
  });
  const opts = Object.assign({session: 9, count, mode: 'horizontal', initial: 0, cache: {keep: 6, ahead: 2}}, options);
  await page.addInitScript(`;(${protect})();(${engine})(${JSON.stringify(opts)});`);
  await page.goto(SITE + '/chapter_view_template?id=' + aid + '&mode=vertical&page=0', {waitUntil: 'domcontentloaded'});
  if (opts.waiting) await page.waitForFunction(() => events.some(e => e.type === 'jm2Template'));
  else await page.waitForFunction(() => events.some(e => e.type === 'jm2Mounted'));
  return {page, context, images, stats, specs: all};
}

const last = (page, type) => page.evaluate(t => { const list = events.filter(e => e.type === t); return list[list.length - 1] || null; }, type);
const shownAt = (page, n) => page.waitForFunction(n => events.some(e => e.type === 'jm2Shown' && e.page === n), n, {timeout: 5000});
const settle = page => page.waitForTimeout(420);
async function currentPage(page) { const e = await last(page, 'jm2Page'); return e && [e.page, e.end]; }
async function tapAt(page, fx, fy = 0.5) {
  const v = page.viewportSize();
  await page.mouse.click(Math.round(v.width * fx), Math.round(v.height * fy));
}
async function drag(page, fromX, toX, steps = 8, y = 0.5) {
  const v = page.viewportSize();
  await page.mouse.move(v.width * fromX, v.height * y);
  await page.mouse.down();
  await page.mouse.move(v.width * toX, v.height * y, {steps});
  await page.mouse.up();
}
// 当前视口里能看到的页（按屏幕从左到右）。
function visiblePages(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('.jm2-page')).map(b => {
    const r = b.getBoundingClientRect();
    return {page: Number(b.getAttribute('data-page')), left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height};
  }).filter(r => r.right > 1 && r.left < innerWidth - 1 && r.bottom > 1 && r.top < innerHeight - 1).sort((a, b) => a.left - b.left));
}
// 比对页面上解扰后的画面与原图（抽样像素）。
async function samePixels(page, n, plain) {
  return page.evaluate(async ({n, data}) => {
    const box = document.querySelector('.jm2-page[data-page="' + n + '"]');
    const surface = box && box.querySelector('canvas,img');
    if (!surface) return 'no surface';
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    const a = document.createElement('canvas'); a.width = w; a.height = h; a.getContext('2d').drawImage(img, 0, 0);
    const b = document.createElement('canvas'); b.width = w; b.height = h; b.getContext('2d').drawImage(surface, 0, 0, w, h);
    const pa = a.getContext('2d').getImageData(0, 0, w, h).data, pb = b.getContext('2d').getImageData(0, 0, w, h).data;
    let bad = 0;
    for (let y = 5; y < h; y += 23) for (let x = 3; x < w; x += 37) {
      const k = (y * w + x) * 4;
      if (Math.abs(pa[k] - pb[k]) + Math.abs(pa[k + 1] - pb[k + 1]) + Math.abs(pa[k + 2] - pb[k + 2]) > 12) bad++;
    }
    return bad;
  }, {n, data: plain.toString('base64')});
}

(async () => {
  const acorn = require('acorn');
  acorn.parse(engine, {ecmaVersion: 2017});
  acorn.parse(protect, {ecmaVersion: 2017});
  console.log('PASS 引擎与保护脚本仅用 ES2017 语法');

  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    // 模拟高刷事件排队后在同一帧送达。事件采样时间与 JS 回调时间故意不同。
    {
      const r=await openReader(browser,{count:16,viewport:{width:787,height:1120},options:{mode:'rtl',initial:6,reduceMotion:true}});
      const p=r.page;
      try{
        await shownAt(p,6);
        const result=await p.evaluate(()=>{
          const root=document.querySelector('#jm2');
          const current=()=>events.filter(e=>e.type==='jm2Page').slice(-1)[0].page;
          const fire=(type,x,y,stamp)=>{
            const e=new PointerEvent(type,{pointerId:21,clientX:x,clientY:y,pointerType:'touch',bubbles:true});
            Object.defineProperty(e,'timeStamp',{value:stamp});
            root.dispatchEvent(e);
          };
          const drag=(dx,ms,tilt=false,hold=0,cancel=false)=>{
            const a=dx>0?180:590, y=480;
            fire('pointerdown',a,y,1000);
            if(tilt)fire('pointermove',a+1,y+10,1008);
            fire('pointermove',a+dx,y,1000+ms);
            fire(cancel?'pointercancel':'pointerup',a+dx,y,1000+ms+hold);
            const page=current();
            jm2Pager.go(6);
            return page;
          };
          const clock=performance.now();
          performance.now=()=>clock;
          try{
            const steps=[];
            for(const duration of [180,320,155])for(const dx of [294,-294]){
              fire('pointerdown',400,480,1000);
              for(let t=8;t<duration;t+=8)fire('pointermove',400+dx*t/duration,480,1000+t);
              fire('pointerup',400+dx,480,1000+duration);
              steps.push(current());
            }
            return {steps,slow:drag(58,300),quick:drag(58,60),held:drag(58,60,false,180),
              tilt:drag(295,220,true),cancel:drag(295,200,false,0,true),reverse:drag(-58,60)};
          }finally{delete performance.now;}
        });
        assert.deepEqual(result,{steps:[7,6,7,6,7,6],slow:6,quick:7,held:6,tilt:7,cancel:6,reverse:5});
      }finally{await r.context.close();}
    }
    console.log('PASS 高频采样合批、短甩和停手、斜向起步及往返落页');
    // 一页、两页与零保留分别核对。首张刚好在容量边界时回翻不能重新下载。
    for(const [mode,keep,lastPage,step,retained] of [
      ['rtl',6,6,1,true],['rtl',6,7,1,false],['horizontal',0,1,1,false],['spread-rtl',6,6,2,true]
    ]){
      const r=await openReader(browser,{count:12,options:{mode,cache:{keep,ahead:2}}});
      try{
        const p=r.page;
        await shownAt(p,0);
        // 浏览器可能直接复用 HTTP 资源，比较实际显示对象才能区分重新取图和阅读器命中。
        const first=await p.evaluateHandle(()=>Array.from(document.querySelectorAll('.jm2-now .jm2-page'),el=>el.firstChild));
        const go=async n=>{
          await p.evaluate(i=>jm2Pager.go(i),n);
          await p.waitForFunction(i=>events.filter(e=>e.type==='jm2Shown').slice(-1)[0].page===i,n,{timeout:5000});
          await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        };
        for(let i=step;i<=lastPage;i+=step)await go(i);
        for(let i=lastPage-step;i>=0;i-=step)await go(i);
        const same=await p.evaluate(before=>Array.from(document.querySelectorAll('.jm2-now .jm2-page'),(el,i)=>el.firstChild===before[i]),first);
        await first.dispose();
        assert.deepEqual(same,Array(step).fill(retained),mode+' 已看保留 '+keep+'，翻至 '+lastPage+' 再回到开头');
      }finally{await r.context.close();}
    }
    console.log('PASS 回翻命中、超过保留容量后淘汰、零保留和双页计数');
    // 来源样式故意不返回。阅读器使用自己的布局，前置模板中的脚本仍应能正常建立图片列表。
    {
      const context=await browser.newContext();
      let release;
      const gate=new Promise(resolve=>{release=resolve;});
      const p=await context.newPage();
      const url=SITE+'/chapter_view_template?id=44';
      try{
        await p.route('**/*',async route=>{
          if(route.request().url()===url)return route.fulfill({contentType:'text/html',body:'<html><head><link rel="stylesheet" href="/reader.css"></head><body><script>window.listReady=1;</script></body></html>'});
          if(route.request().url()===SITE+'/reader.css'){
            await gate;
            return route.fulfill({contentType:'text/css',body:'body{margin:0}'});
          }
          return route.abort();
        });
        await p.addInitScript('window.ReactNativeWebView={postMessage:function(){}};('+engine+')({session:3,waiting:true});');
        await p.goto(url,{waitUntil:'commit'});
        await p.waitForFunction(()=>window.listReady===1,null,{timeout:1800});
      }finally{release();await context.close();}
    }
    console.log('PASS 来源样式阻塞时模板仍可完成解析');
    {
      let unlock;
      const gate=new Promise(f=>unlock=f);
      const r=await openReader(browser,{count:9,options:{initial:1,cache:{keep:2,ahead:5}},gates:{1:gate,2:gate,3:gate}});
      const p=r.page;
      try{
        // 首屏限时优先结束后，先确认三个下载名额确实占满，再验证跳回上一页时能抢占。
        for(let i=0;i<50 && r.stats.requests.length<3;i++)await p.waitForTimeout(20);
        assert.deepEqual(r.stats.requests.slice().sort(),[1,2,3]);
        await p.evaluate(()=>jm2Pager.go(0));
        await shownAt(p,0);
      }finally{unlock();}
      await p.waitForTimeout(180);
      for(const moves of [[100],[]]){
        await p.evaluate(moves=>{
          jm2Pager.go(0);
          const fire=(type,x)=>document.querySelector('#jm2').dispatchEvent(new PointerEvent(type,
            {pointerId:9,clientX:x,clientY:180,pointerType:'touch',bubbles:true}));
          fire('pointerdown',340);moves.forEach(x=>fire('pointermove',x));fire('pointerup',90);
        },moves);
        await settle(p);assert.deepEqual(await currentPage(p),[1,1]);
      }
      await p.evaluate(()=>{jm2Pager.go(0);jm2Pager.turn(1);});
      await p.waitForTimeout(68);
      await p.evaluate(()=>{jm2Pager.suspend();jm2Pager.resume();});
      await settle(p);assert.equal((await visiblePages(p)).length,1);
      await r.context.close();
    }
    {
      let unlock;
      const gate=new Promise(f=>unlock=f),gates={0:gate};
      const r=await openReader(browser,{gates,shortTimers:true});
      try{
        await r.page.waitForSelector('[data-act="retry"][data-page="0"]',{timeout:4000});
        assert.equal(r.stats.requests.filter(i=>i===0).length,2);
        delete gates[0];unlock();
        await r.page.locator('[data-act="retry"][data-page="0"]').click();
        await shownAt(r.page,0);
      }finally{unlock();await r.context.close();}
    }
    console.log('PASS 预加载让位、单帧滑动、抬手位移、半页恢复、图片超时与手动重试');
    {
      const r=await openReader(browser,{count:8,options:{waiting:true}});
      try{
        const p=r.page;
        assert.equal(await last(p,'jm2Mounted'),null);
        assert.deepEqual(r.stats.requests,[],'等待校验时不主动取图');
        const run=';('+engine+')({session:9,count:8,mode:"spread-rtl",initial:0,cache:{keep:2,ahead:2}});';
        await p.evaluate(() => {
          const Original = Image;
          window.loads = []; window.loadedAfterFirst = [];
          window.Image = class extends Original {
            set src(value) {
              window.loads.push(this.fetchPriority);
              window.loadedAfterFirst.push(events.some(e=>e.type==='jm2Shown'));
              super.src = value;
            }
            get src() { return super.src; }
          };
        });
        const first = await p.evaluate(run+run+';loads.slice()');
        assert.deepEqual(first, ['high','high'], '双页在模板确认时立即取齐，预取留到下一帧');
        await shownAt(p,0);
        assert.equal(await p.evaluate(()=>events.filter(e=>e.type==='jm2Mounted').length),1);
        await p.waitForFunction(()=>document.querySelectorAll('.jm2-page[data-state="ready"]').length>=4);
        assert(!r.stats.requests.includes(4));
        const prefetch = await p.evaluate(()=>loads.slice(2).map((priority,i)=>[priority,loadedAfterFirst[i+2]]));
        assert.equal(prefetch.length,2);
        for(const [priority,shown] of prefetch)
          assert.equal(priority,shown?'auto':'low','首屏就绪前预载要让路，就绪后按正常优先级请求');
        assert(await p.evaluate(()=>Array.from(document.querySelectorAll('.jm2-unit:not(.jm2-now) .jm2-wait'))
          .every(el=>getComputedStyle(el).animationName==='none')),'翻页模式不播放屏幕外的等待动画');
        await p.evaluate(()=>jm2Pager.turn(1));
        await p.waitForTimeout(165);
        assert(r.stats.requests.includes(4) && r.stats.requests.includes(5),'双页翻动途中用空闲名额预取后一组');
        await shownAt(p,2);
        assert.deepEqual(await currentPage(p),[2,3]);
        assert(!r.stats.requests.includes(6));
      }finally{await r.context.close();}
    }
    console.log('PASS 模板等待校验、重复注入和连续翻页预加载');
    {
      const r=await openReader(browser,{count:8, options:{mode:'rtl',reduceMotion:true}});
      const p=r.page;
      const hint=()=>p.evaluate(()=>{
        const el=document.querySelector('#jm2-page-hint');
        return el && el.style.opacity==='1'?el.textContent:null;
      });
      try {
        await shownAt(p,0);
        assert.equal(await hint(),'1 / 8');
        await p.evaluate(()=>jm2Pager.turn(1));
        assert.equal(await hint(),'2 / 8');
        await p.evaluate(()=>jm2Pager.setChrome(true));
        assert.equal(await hint(),null);
        await p.evaluate(()=>{jm2Pager.setChrome(false);jm2Pager.go(4);jm2Pager.setInset(0,100);});
        assert.equal(await hint(),null);
        await p.evaluate(()=>{jm2Pager.setInset(100,0);jm2Pager.go(0);});
        assert.equal(await hint(),null);
        await p.evaluate(()=>{jm2Pager.setInset(0,0);jm2Pager.setMode('horizontal',1,true);jm2Pager.go(3);});
        assert.equal(await hint(),'4 / 8');
        await p.evaluate(()=>jm2Pager.setMode('vertical',2,true));
        assert.equal(await hint(),null);
        await p.evaluate(()=>{jm2Pager.setMode('rtl',3,true);jm2Pager.go(2);});
        assert.equal(await hint(),'3 / 8');
        await p.evaluate(()=>jm2Pager.setMode('spread-rtl',4,true));
        assert.equal(await hint(),null,'双页改由原生显示页码范围');
        await p.evaluate(()=>{jm2Pager.setMode('rtl',5,true);jm2Pager.suspend();});
        assert.equal(await hint(),null);
        await p.evaluate(()=>{jm2Pager.resume();jm2Pager.go(1);});
        assert.equal(await hint(),'2 / 8');
        await p.waitForFunction(()=>document.querySelector('#jm2-page-hint').style.opacity==='0',null,{timeout:2500});
        assert.equal(await p.locator('#jm2-page-hint').count(),1);
      }finally{await r.context.close();}
    }
    console.log('PASS 分页页码随翻页更新，面板、条漫、挂起和定时隐藏');
    // 首张故意不返回。不能让普通预取和它同时起跑，也不能把后续请求堵到网络超时。
    for (const ahead of [0,2]) {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const r = await openReader(browser, {options:{cache:{keep:6,ahead}},gates:{0:gate}});
      try {
        await r.page.waitForTimeout(65);
        assert.deepEqual(r.stats.requests,[0],'首张尚在下载时短暂保留带宽');
        await r.page.waitForTimeout(550);
        assert.deepEqual(r.stats.requests.slice().sort(),ahead?[0,1,2]:[0,1],'首张卡住后仍会启动预取');
        release(); await shownAt(r.page,0);
        assert.equal(r.stats.requests.filter(i=>i===0).length,1);
      } finally { release(); await r.context.close(); }
    }
    {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const r = await openReader(browser, {count:10, options:{mode:'spread-rtl'}, gates:{0:gate,1:gate}});
      try {
        await r.page.waitForTimeout(50);
        assert.deepEqual(r.stats.requests.slice().sort(),[0,1],'双页必须共同享有首屏优先级');
        await r.page.evaluate(()=>jm2Pager.go(6));
        await shownAt(r.page,6);
        assert.deepEqual(await currentPage(r.page),[6,7],'跳页不能被旧首屏阻塞');
        assert(!r.stats.requests.includes(2),'不能为已跳过的旧窗口补预取');
      } finally { release(); await r.context.close(); }
    }
    console.log('PASS 首屏优先、超时放行与首屏未就绪时跳页');
    // 三个请求占满名额，释放其中一张，验证翻页尚未结束时就能取下一张。
    {
      let releaseOne, releaseRest;
      const first = new Promise(resolve => { releaseOne = resolve; });
      const rest = new Promise(resolve => { releaseRest = resolve; });
      const r = await openReader(browser, {count: 10, options: {mode:'spread-rtl',cache:{keep:2,ahead:2}},
        gates: {2:first,3:rest,4:rest,5:rest}});
      const p = r.page;
      try {
        await shownAt(p,0);
        await p.waitForTimeout(80);
        // 将弹簧固定在已取图、尚未停稳的位置，网络请求正常推进。
        await p.evaluate(()=>{
          const start=performance.now();
          performance.now=()=>start;
          jm2Pager.turn(1);
          performance.now=()=>start+100;
        });
        for(let i=0;i<50 && !r.stats.requests.includes(4);i++)await p.waitForTimeout(10);
        assert(r.stats.requests.includes(4) && !r.stats.requests.includes(5),'同一时间至多三张在线请求');
        releaseOne();
        for(let i=0;i<50 && !r.stats.requests.includes(5);i++)await p.waitForTimeout(10);
        assert.deepEqual(await currentPage(p),[0,1]);
        assert(r.stats.requests.includes(5) && !r.stats.requests.includes(6),'下载完成先补位，不能超出预取窗口');
        await p.evaluate(()=>{delete performance.now;});
        releaseRest();
        await shownAt(p,2);
        assert.equal(new Set(r.stats.requests).size,r.stats.requests.length,'连翻时不重复请求同一张图');
      } finally { releaseOne(); releaseRest(); await r.context.close(); }
    }
    console.log('PASS 下载完成立即补位，解码等待不占网络名额');
    for (const ahead of [0,2]){
      const r=await openReader(browser,{count:8,options:{mode:'rtl',cache:{keep:1,ahead}}});
      const p=r.page;
      try{
        await shownAt(p,0);
        await p.waitForFunction(()=>document.querySelector('.jm2-page[data-page="1"][data-state="ready"]'));
        await p.evaluate(()=>jm2Pager.turn(1));
        await p.waitForTimeout(160);
        assert.equal(r.stats.requests.includes(3),ahead===2,'单页在动画结束前补齐预载窗口');
        assert(!r.stats.requests.includes(4));
        if(!ahead)assert(!r.stats.requests.includes(2),'关闭预载时不提前多取一页');
        await shownAt(p,1);
        const visible=await p.evaluate(()=>Array.from(document.querySelectorAll('#jm2-track .jm2-page'),el=>Number(el.dataset.page)).sort());
        assert.deepEqual(visible,[0,1,2],'停稳后只保留当前和相邻两组，额外预取不挂到轨道上');
      }finally{await r.context.close();}
    }
    console.log('PASS 竖屏单页提前预取、零预载和图片数量边界');
    // 延后第二张宽图，在重新分组的淡出瞬间连点。事件和当前页都应落到新的目标。
    for (const mode of ['spread-ltr', 'spread-rtl']) {
      const taps = 2;
      let unlock;
      const gate = new Promise(resolve => { unlock = resolve; });
      const specs = Array.from({length: 8}, (_, n) => ({n, w: n === 1 ? 780 : 300, h: 450}));
      const r = await openReader(browser, {count: 8, specs, gates: {1: gate}, options: {mode}, viewport: {width: 1120, height: 787}});
      const p = r.page;
      try {
        await p.waitForFunction(() => document.querySelector('.jm2-page[data-page="0"][data-state="ready"]'));
        assert.deepEqual(await currentPage(p), [0, 1]);
        await p.evaluate(({rtl, taps}) => {
          const root = document.getElementById('jm2');
          const watcher = new MutationObserver(() => {
            if (root.style.opacity !== '0') return;
            watcher.disconnect();
            for (let i = 0; i < taps; i++) {
              for (const type of ['pointerdown', 'pointerup']) {
                root.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: i + 1,
                  pointerType: 'touch', clientX: innerWidth * (rtl ? .1 : .9), clientY: innerHeight / 2}));
              }
            }
            window.wideFired = true;
          });
          watcher.observe(root, {attributes: true, attributeFilter: ['style']});
        }, {rtl: mode === 'spread-rtl', taps});
        unlock();
        await p.waitForFunction(() => window.wideFired && document.getElementById('jm2').style.opacity === '', null, {timeout: 3000});
        await settle(p);
        const actual = await currentPage(p);
        const visible = await p.evaluate(() => Array.from(document.querySelectorAll('.jm2-now .jm2-page')).map(el => +el.dataset.page));
        assert.deepEqual(visible, Array.from(new Set(actual)), '事件页码与实际画面一致');
        assert.deepEqual(actual,[4,5],mode+' 宽图重排不应吞掉快速连点');
      } finally {
        unlock();
        await r.context.close();
      }
    }
    console.log('PASS 宽图迟到期间双向连续翻页与实际落页');
    // 真实平板横竖屏尺寸。新手势只能消费自己的位移，不能把前一次剩余动画当成退页。
    for (const mode of ['horizontal','rtl','spread-ltr','spread-rtl']) {
      const spread=mode.startsWith('spread'), step=spread?2:1;
      const w=spread?1120:787,h=spread?787:1120;
      const r=await openReader(browser,{count:12,viewport:{width:w,height:h},options:{mode}});
      const p=r.page;
      await shownAt(p,0);
      const fling=(reverse,cancel)=>p.evaluate(({right,cancel})=>{
        const fire=(type,x)=>document.getElementById('jm2').dispatchEvent(new PointerEvent(type,
          {bubbles:true,clientX:x,clientY:200,pointerType:'touch',pointerId:71}));
        const a=innerWidth*(right ? .15 : .85),b=innerWidth-a;
        fire('pointerdown',a);fire('pointermove',b);fire(cancel?'pointercancel':'pointerup',b);
      },{right:mode.endsWith('rtl')!==reverse,cancel});
      await p.evaluate(()=>jm2Pager.turn(1));await p.waitForTimeout(95);
      await fling(false,false);await settle(p);
      assert.equal((await currentPage(p))[0],2*step,mode+' 连续同向甩动');
      await p.evaluate(()=>jm2Pager.turn(1));await p.waitForTimeout(95);
      await fling(true,false);await settle(p);
      assert.equal((await currentPage(p))[0],2*step,mode+' 中途反向接手');
      await fling(false,true);await settle(p);
      assert.equal((await currentPage(p))[0],2*step,mode+' 系统取消触摸应复原');
      await p.evaluate(()=>jm2Pager.turn(1));await p.waitForTimeout(120);
      await p.setViewportSize({width:h,height:w});await settle(p);
      assert.equal((await currentPage(p))[0],3*step,mode+' 翻到一半旋转，保留已提交的目标页');
      await r.context.close();
    }
    console.log('PASS 平板单双页、左右方向、连续甩动、反向接手、系统取消与翻页中旋转');
    // 1. 解扰：三个分块规则区间、来源 get_num 委托、未打乱的旧本子。
    for (const [aid, withGetNum] of [[350234, false], [500000, false], [250000, false], [350234, true], [100000, false]]) {
      const r = await openReader(browser, {aid, withGetNum, options: {initial: 2}});
      await shownAt(r.page, 2);
      assert.equal(await samePixels(r.page, 2, r.images[2].plain), 0, 'unscramble aid ' + aid);
      if (withGetNum) assert(await r.page.evaluate(() => window.getNumCalls > 0), 'delegates to source get_num');
      assert.equal(await r.page.evaluate(() => document.querySelectorAll('#container,.ad-body,.thewayhome').length), 0, 'template removed');
      assert.equal(await r.page.evaluate(() => typeof window.gtagLoaded), 'undefined');
      await r.context.close();
    }
    console.log('PASS 解扰与来源 get_num 一致，模板和广告节点已清除');

    // 2. 单页左右翻：点按分区、方向、连点不丢页、拖动与回弹。
    for (const mode of ['horizontal', 'rtl']) {
      const r = await openReader(browser, {count: 8, options: {mode}});
      const page = r.page, forward = mode === 'rtl' ? 0.1 : 0.9, back = mode === 'rtl' ? 0.9 : 0.1;
      await shownAt(page, 0);
      await tapAt(page, forward); await settle(page);
      assert.deepEqual(await currentPage(page), [1, 1], mode + ' tap forward');
      await tapAt(page, back); await settle(page);
      assert.deepEqual(await currentPage(page), [0, 0], mode + ' tap back');
      for (let i = 0; i < 4; i++) { await tapAt(page, forward); await page.waitForTimeout(40); }
      await settle(page);
      assert.deepEqual(await currentPage(page), [4, 4], mode + ' rapid taps');
      const v = await visiblePages(page);
      assert.equal(v.length, 1, mode + ' one page on screen'); assert.equal(v[0].page, 4);
      const sx = mode === 'rtl' ? [0.2, 0.8] : [0.8, 0.2];
      await drag(page, sx[0], sx[1]); await settle(page);
      assert.deepEqual(await currentPage(page), [5, 5], mode + ' swipe forward');
      await drag(page, sx[1], sx[0]); await settle(page);
      assert.deepEqual(await currentPage(page), [4, 4], mode + ' swipe back');
      await drag(page, 0.5, mode === 'rtl' ? 0.55 : 0.45, 12); await settle(page);
      assert.deepEqual(await currentPage(page), [4, 4], mode + ' short drag returns');
      assert.equal((await visiblePages(page))[0].left, (await visiblePages(page))[0].left);
      const box = (await visiblePages(page))[0];
      assert(Math.abs(box.left + box.width / 2 - 200) < 1.5, mode + ' centered after snap');
      await tapAt(page, 0.5); await page.waitForTimeout(50);
      assert(await last(page, 'jm2Menu'), 'center tap opens menu');
      await page.evaluate(() => jm2Pager.setChrome(true));
      const before = await currentPage(page);
      await tapAt(page, forward); await settle(page);
      assert.deepEqual(await currentPage(page), before, 'taps only close the menu while it is shown');
      await r.context.close();
    }
    console.log('PASS 单页点按、连点、拖动、回弹和菜单开关');

    // 流畅度：按住再松的连点不让画面停顿、动画途中不改 DOM、图片在动画途中到达时等停稳再上屏。
    {
      const r = await openReader(browser, {count: 10, options: {mode: 'horizontal', cache: {keep: 6, ahead: 8}}});
      const page = r.page;
      await shownAt(page, 0); await page.waitForTimeout(500);
      await page.evaluate(() => {
        const track = document.getElementById('jm2-track');
        window.samples = []; window.mutations = 0;
        const tick = () => { const m = /translate3d\((-?[\d.]+)px/.exec(track.style.transform); samples.push(-Number(m[1])); window.sampler = requestAnimationFrame(tick); };
        window.sampler = requestAnimationFrame(tick);
        new MutationObserver(list => { mutations += list.length; }).observe(track, {childList: true, subtree: true});
      });
      const v = page.viewportSize(), x = () => page.evaluate(() => samples[samples.length - 1]);
      await page.mouse.click(v.width * 0.9, v.height / 2);
      await page.waitForTimeout(30);
      await page.mouse.move(v.width * 0.9, v.height / 2); await page.mouse.down();
      const pressed = await x();
      await page.waitForTimeout(60);
      const held = await x();
      assert(held - pressed > 40, 'a finger resting on the screen does not freeze the turn: ' + pressed + ' -> ' + held);
      await page.mouse.up();
      for (let i = 0; i < 2; i++) {
        await page.waitForTimeout(30);
        await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up();
      }
      const during = await page.evaluate(() => mutations);
      await settle(page); await page.waitForTimeout(200);
      const xs = await page.evaluate(() => { cancelAnimationFrame(sampler); return samples; });
      assert.deepEqual(await currentPage(page), [4, 4], 'held taps still add up');
      const start = xs.findIndex(x => x > 0.5), end = xs.findIndex(x => x >= 4 * 400 - 2);
      assert(start >= 0 && end > start, 'animation reaches page 5');
      for (let k = start + 1; k <= end; k++) assert(xs[k] >= xs[k - 1] - 0.5, 'never moves backwards at frame ' + k);
      assert(during <= 3, 'at most one unit added per retarget while moving: ' + during);
      await r.context.close();
    }
    {
      let release;
      const gate = new Promise(res => { release = res; });
      const r = await openReader(browser, {count: 6, options: {mode: 'horizontal', cache: {keep: 0, ahead: 0}}, gates: {1: gate}});
      const page = r.page;
      await shownAt(page, 0); await page.waitForTimeout(200);
      await page.evaluate(() => {
        const track = document.getElementById('jm2-track');
        window.flight = [];
        new MutationObserver(() => { const m = /translate3d\((-?[\d.]+)px/.exec(track.style.transform); flight.push(-Number(m[1])); })
          .observe(track, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-state']});
        jm2Pager.turn(1);
      });
      release();
      await shownAt(page, 1); await settle(page);
      const xs = await page.evaluate(() => flight);
      assert(xs.length > 0, 'page 2 was placed');
      assert(xs.every(x => Math.abs(x - Math.round(x / 400) * 400) < 0.5), 'DOM only changes while the track is at rest: ' + xs.join(','));
      await r.context.close();
    }
    console.log('PASS 连点不停顿、动画途中不改 DOM、图片停稳后上屏');

    // 设置面板打开时画面缩到面板上方；关掉后复原。切换排版淡出淡入。
    {
      const r = await openReader(browser, {count: 6, options: {mode: 'horizontal', initial: 1}});
      const page = r.page;
      await shownAt(page, 1); await page.waitForTimeout(300);
      await page.evaluate(() => jm2Pager.setInset(300)); await page.waitForTimeout(450);
      let box = (await visiblePages(page)).find(b => b.page === 1);
      assert(box.bottom <= 640 - 300 + 1 && box.top >= 0, 'page fits above the sheet: ' + box.top + '-' + box.bottom);
      assert(Math.abs(box.left + box.width / 2 - 200) < 1.5, 'still centered horizontally');
      const hidden = await page.evaluate(() => Array.from(document.querySelectorAll('.jm2-unit')).filter(u => getComputedStyle(u).visibility === 'visible').length);
      assert.equal(hidden, 1, 'neighbours stay hidden while scaled');
      await page.evaluate(() => jm2Pager.setInset(0)); await page.waitForTimeout(500);
      box = (await visiblePages(page)).find(b => b.page === 1);
      assert(Math.abs(box.height - 600) < 1 && Math.abs(box.top - 20) < 1, 'back to full size: ' + box.top + ' ' + box.height);
      assert(!(await page.evaluate(() => document.getElementById('jm2').classList.contains('jm2-inset'))));
      await page.evaluate(() => jm2Pager.setMode('spread-ltr', 7));
      assert.equal(await page.evaluate(() => document.getElementById('jm2').style.opacity), '0', 'fades out before switching');
      await page.waitForFunction(() => events.some(e => e.type === 'jm2Mode' && e.request === 7), null, {timeout: 1000});
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.getElementById('jm2').style.opacity), '', 'fades back in');
      await page.evaluate(() => jm2Pager.setInset(260)); await page.waitForTimeout(450);
      await page.evaluate(() => jm2Pager.pair('shift', 1)); await page.waitForTimeout(450);
      box = (await visiblePages(page)).find(b => b.page === 1);
      assert(box && box.bottom <= 640 - 260 + 1, 'still fits after shifting the pairs');
      await r.context.close();
    }
    console.log('PASS 面板打开时画面缩到上方、关闭复原、切换排版淡入淡出');

    // 3. 双页：并排无缝、方向、错开一页、横版宽图自动单独显示。
    for (const mode of ['spread-ltr', 'spread-rtl']) {
      const specs = Array.from({length: 9}, (_, n) => ({n, w: n === 6 ? 600 : 300, h: n === 6 ? 300 : 450}));
      const r = await openReader(browser, {count: 9, specs, options: {mode, initial: 2, cache: {keep: 6, ahead: 6}}, viewport: {width: 640, height: 480}});
      const page = r.page;
      await shownAt(page, 2);
      assert.deepEqual(await currentPage(page), [2, 3], mode + ' default pairs from page 1');
      assert.equal(await page.locator('#jm2-track .jm2-page[data-page="6"]').count(),1,'双页保留向前两组的显示窗口');
      let v = await visiblePages(page);
      assert.deepEqual(v.map(b => b.page), mode === 'spread-rtl' ? [3, 2] : [2, 3], mode + ' order');
      assert(Math.abs(v[0].right - v[1].left) < 1, mode + ' no seam between pages');
      assert(Math.abs(v[0].height - v[1].height) < 1, mode + ' same height');
      assert(v[0].left >= 0 && v[1].right <= 640, mode + ' nothing bleeds in from neighbours');
      await page.waitForTimeout(500);
      assert.deepEqual((await last(page, 'jm2Page')).shift, {can: true, on: false, wide: false});
      // 错开一页：以第 3 页为准，3-4 变成 2-3；再按一次回到 3-4。
      await page.evaluate(() => jm2Pager.pair('shift', 2)); await settle(page);
      assert.deepEqual(await currentPage(page), [1, 2], 'page 3 now pairs with page 2');
      assert.deepEqual((await last(page, 'jm2Pairs')).singles, [0]);
      assert.equal((await last(page, 'jm2Pairs')).shift.on, true);
      await page.evaluate(() => jm2Pager.pair('shift', 2)); await settle(page);
      assert.deepEqual(await currentPage(page), [2, 3], 'shifting again restores the original pair');
      assert.deepEqual((await last(page, 'jm2Pairs')).singles, []);
      assert.equal((await last(page, 'jm2Page')).shift.on, false);
      await page.evaluate(() => jm2Pager.pair('shift', 3)); await settle(page);
      assert.deepEqual(await currentPage(page), [3, 4], 'anchoring on the right-hand page');
      // 横版跨页图之后的一段单独计算，跨页图本身不能错开。
      await page.evaluate(() => jm2Pager.go(7)); await settle(page);
      assert.deepEqual(await currentPage(page), [7, 8]);
      await page.evaluate(() => jm2Pager.pair('shift', 7)); await settle(page);
      assert.deepEqual(await currentPage(page), [7, 7], 'the run after the wide page shifts on its own');
      assert.deepEqual((await last(page, 'jm2Pairs')).singles, [0, 7]);
      await page.evaluate(() => jm2Pager.go(6)); await settle(page);
      assert.deepEqual((await last(page, 'jm2Page')).shift, {can: false, on: false, wide: true});
      await page.evaluate(() => jm2Pager.pair('reset', 2)); await settle(page);
      assert.deepEqual(await currentPage(page), [2, 3]);
      assert.deepEqual((await last(page, 'jm2Pairs')).singles, []);
      await page.evaluate(() => jm2Pager.go(4)); await shownAt(page, 4); await settle(page);
      assert.deepEqual(await currentPage(page), [4, 5]);
      assert((await last(page, 'jm2Page')).wide.includes(6), '当前页应报告相邻的横版宽图');
      await page.evaluate(() => jm2Pager.turn(1)); await settle(page);
      assert.deepEqual(await currentPage(page), [6, 6], 'wide page shown alone');
      await page.evaluate(() => jm2Pager.turn(1)); await settle(page);
      assert.deepEqual(await currentPage(page), [7, 8]);
      await r.context.close();
    }
    console.log('PASS 双页并排无缝、错开一页开了再关复原、跨页图前后分段、宽图单独显示');

    // 摩尔纹：大图缩到双页大小时按屏幕像素重采样，网点应缩成均匀的灰，不出现明暗波纹。
    {
      const specs = Array.from({length: 4}, (_, n) => ({n, w: 1200, h: 1800, tone: true}));
      const r = await openReader(browser, {count: 4, specs, options: {mode: 'spread-ltr', initial: 0}, viewport: {width: 640, height: 480}});
      const page = r.page;
      await shownAt(page, 0); await page.waitForTimeout(500);
      const measure = async () => {
        const box = (await visiblePages(page)).find(b => b.page === 0);
        const png = await page.screenshot({clip: {x: box.left + 20, y: box.top + 20, width: box.width - 40, height: box.height - 40}});
        return page.evaluate(async data => {
          const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
          const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
          const g = c.getContext('2d'); g.drawImage(img, 0, 0);
          const px = g.getImageData(0, 0, c.width, c.height).data;
          let sum = 0, sq = 0, n = 0;
          for (let k = 0; k < px.length; k += 4) { const v = px[k]; sum += v; sq += v * v; n++; }
          const mean = sum / n;
          return {mean: Math.round(mean), std: Math.sqrt(sq / n - mean * mean)};
        }, png.toString('base64'));
      };
      const flat = await measure();
      assert(flat.std < 8, 'screentone shrinks to an even grey without moire: std ' + flat.std.toFixed(1) + ', mean ' + flat.mean);
      const surface = await page.evaluate(() => { const c = document.querySelector('.jm2-page[data-page="0"]>canvas'); return c && [c.width, c.getBoundingClientRect().width * devicePixelRatio]; });
      assert(surface && Math.abs(surface[0] - surface[1]) < 2, 'shown at screen resolution: ' + surface);
      await page.evaluate(() => jm2Pager.setInset(240)); await page.waitForTimeout(700);
      const preview = await measure();
      assert(preview.std < 10, 'no moire in the settings preview either: std ' + preview.std.toFixed(1));
      await page.evaluate(() => jm2Pager.setInset(0)); await page.waitForTimeout(500);
      await r.context.close();
    }
    console.log('PASS 大图缩小按屏幕像素重采样，双页和面板预览都没有摩尔纹');

    // 4. 模式来回切换：页码保持，画面落在对应页。
    {
      const r = await openReader(browser, {count: 12, options: {mode: 'horizontal', initial: 5}});
      const page = r.page;
      await shownAt(page, 5);
      for (const [mode, expect] of [['spread-rtl', [4, 5]], ['vertical', [4, 4]], ['rtl', [4, 4]], ['spread-ltr', [4, 5]], ['horizontal', [4, 4]], ['vertical', [4, 4]], ['spread-rtl', [4, 5]]]) {
        await page.evaluate(m => jm2Pager.setMode(m, 1), mode); await settle(page);
        const res = await last(page, 'jm2Mode');
        assert(res.ok && res.mode === mode, mode);
        assert.deepEqual(await currentPage(page), expect, 'switch to ' + mode);
        const v = await visiblePages(page);
        assert(v.some(b => b.page === expect[0]), mode + ' shows page ' + (expect[0] + 1));
      }
      await r.context.close();
    }
    console.log('PASS 模式来回切换页码一致');

    // 5. 条漫：定位、点按滚屏、上方图片加载时不跳。
    {
      const specs = Array.from({length: 10}, (_, n) => ({n, w: 300, h: n % 2 ? 900 : 450}));
      const r = await openReader(browser, {count: 10, specs, options: {mode: 'vertical', initial: 5}, delay: 60});
      const page = r.page;
      await shownAt(page, 5);
      await page.waitForTimeout(500);
      const top5 = await page.evaluate(() => document.querySelector('.jm2-page[data-page="5"]').getBoundingClientRect().top);
      assert(Math.abs(top5) < 2, 'page 6 stays at the top after neighbours load: ' + top5);
      await tapAt(page, 0.9); await page.waitForTimeout(450);
      const moved = await page.evaluate(() => document.getElementById('jm2-scroll').scrollTop);
      assert(moved > 0, 'tap scrolls down');
      await page.evaluate(() => jm2Pager.go(9)); await page.waitForTimeout(300);
      assert.deepEqual(await currentPage(page), [9, 9]);
      await page.evaluate(() => { const s = document.getElementById('jm2-scroll'); s.scrollTop = s.scrollHeight; });
      await page.waitForTimeout(200);
      assert(await page.evaluate(() => !!document.querySelector('.jm2-card')), 'end card present');
      await r.context.close();
    }
    console.log('PASS 条漫定位、点按滚屏、加载补偿');
    {
      let unlock;
      const gate=new Promise(f=>unlock=f);
      const specs=Array.from({length:7},(_,n)=>({n,w:300,h:n===1?990:720}));
      const r=await openReader(browser,{count:7,specs,options:{mode:'vertical',initial:2},gates:{1:gate}});
      const p=r.page;
      await shownAt(p,2);await p.waitForTimeout(200);
      const top=()=>p.evaluate(()=>document.querySelector('.jm2-page[data-page="2"]').getBoundingClientRect().top);
      const start=await top();
      await p.evaluate(()=>jm2Pager.turn(1));
      await p.waitForTimeout(60);unlock();await settle(p);
      assert(r.stats.requests.includes(1));
      assert(Math.abs(start-await top()-Math.floor(640*.85))<3,'慢图补高后滚屏目标也应补偿');
      await p.evaluate(()=>{
        jm2Pager.turn(1);
        const el=document.getElementById('jm2');
        for(const type of ['pointerdown','pointercancel'])el.dispatchEvent(new PointerEvent(type,
          {pointerId:12,clientX:300,clientY:320,pointerType:'touch',bubbles:true}));
      });
      const interrupted=await top();await settle(p);
      assert(Math.abs(interrupted-await top())<2,'浏览器接管原生滚动后不能继续旧动画');
      await r.context.close();
    }
    console.log('PASS 条漫滚屏中迟到的上方图片和原生滑动接管');

    // 5b. 关闭“点按翻页”后：条漫左右点按不滚屏，中间仍然开关菜单，运行时打开可恢复。
    {
      const specs = Array.from({length: 10}, (_, n) => ({n, w: 300, h: n % 2 ? 900 : 450}));
      const r = await openReader(browser, {count: 10, specs, options: {mode: 'vertical', initial: 5, tapTurn: false}, delay: 60});
      const page = r.page;
      const top = () => page.evaluate(() => document.getElementById('jm2-scroll').scrollTop);
      await shownAt(page, 5);
      await page.waitForTimeout(500);
      const before = await top();
      await tapAt(page, 0.9); await page.waitForTimeout(450);
      assert.equal(await top(), before, '关掉后右侧点按不滚屏');
      await tapAt(page, 0.1); await page.waitForTimeout(450);
      assert.equal(await top(), before, '关掉后左侧点按不滚屏');
      await tapAt(page, 0.5); await page.waitForTimeout(50);
      assert(await last(page, 'jm2Menu'), '关掉后中间点按仍然开关菜单');
      await page.evaluate(() => jm2Pager.setTapTurn(true));
      await tapAt(page, 0.9); await page.waitForTimeout(450);
      assert(await top() > before, '运行时重新打开后点按恢复滚屏');
      await r.context.close();
    }
    console.log('PASS 关闭点按翻页后条漫左右点按不滚屏、中间点按照旧');

    // 覆盖短滑误触、重新挂载与运行时切换方向。三个偏好值都以字符串穿过桥接层。
    {
      const r=await openReader(browser,{aid:100000,count:12,options:{mode:'vertical',initial:4,tapTurn:'paged',reduceMotion:true}});
      const p=r.page, top=()=>p.evaluate(()=>document.getElementById('jm2-scroll').scrollTop);
      await shownAt(p,4);await settle(p);
      const saved=await top();
      async function tiny(){
        await p.mouse.move(360,320);await p.mouse.down();await p.mouse.move(360,315);await p.mouse.up();
        await p.waitForTimeout(100);
      }
      await tiny();assert.equal(await top(),saved);
      await p.evaluate(()=>jm2Pager.setChrome(true));await tapAt(p,0.1);
      await p.waitForFunction(()=>events.some(e=>e.type==='jm2Menu'));
      await p.evaluate(()=>{jm2Pager.setChrome(false);jm2Pager.setAuto(10,99);});
      await tiny();assert.equal((await last(p,'jm2Auto')).reason,'touch');assert.equal(await top(),saved);
      await p.mouse.wheel(0,180);await p.waitForFunction(scroll=>document.getElementById('jm2-scroll').scrollTop>scroll,saved);
      await p.evaluate(()=>jm2Pager.setTapTurn('1'));const before=await top();await tiny();assert(await top()>before);
      let serial=10;
      for(const mode of ['horizontal','rtl','spread-ltr','spread-rtl']){
        await p.evaluate(([mode,n])=>{jm2Pager.setTapTurn('paged');jm2Pager.setMode(mode,n,true);jm2Pager.go(4);},[mode,++serial]);
        await p.waitForTimeout(140);
        const start=await currentPage(p),forward=mode.includes('rtl')?0.1:0.9;
        await tapAt(p,forward);await p.waitForTimeout(130);
        const next=await currentPage(p);assert(next[0]>start[0],mode);
        await p.evaluate(()=>jm2Pager.setTapTurn('0'));
        await tapAt(p,0.9);await tapAt(p,0.1);await p.waitForTimeout(130);
        assert.deepEqual(await currentPage(p),next);
        await drag(p,forward,1-forward);await settle(p);
        assert((await currentPage(p))[0]>next[0],mode+' 关闭点按后仍可拖动');
        await p.evaluate(()=>jm2Pager.turn(-1));await settle(p);assert.deepEqual(await currentPage(p),next);
      }
      await r.context.close();
    }
    console.log('PASS 三档点按、边缘短滑、菜单、暂停、双向单页双页、拖动和按键指令');

    // 6. 章节过渡页与自动翻页。
    {
      const r = await openReader(browser, {count: 3, options: {mode: 'horizontal', next: {title: '第 2 话'}, prev: {title: '第 0 话'}}});
      const page = r.page;
      await shownAt(page, 0);
      await page.evaluate(() => jm2Pager.turn(-1)); await settle(page);
      assert(await page.evaluate(() => Array.from(document.querySelectorAll('.jm2-card-sub')).some(n => n.textContent.indexOf('第 0 话') >= 0)));
      await page.evaluate(() => jm2Pager.turn(-1)); await page.waitForTimeout(50);
      assert.equal((await last(page, 'jm2Chapter')).delta, -1, 'previous chapter from the first card');
      await page.evaluate(() => jm2Pager.go(0)); await settle(page);
      await page.evaluate(() => jm2Pager.setAuto(2, 3));
      await page.waitForFunction(() => events.some(e => e.type === 'jm2Page' && e.page === 1), null, {timeout: 4000});
      await page.waitForFunction(() => events.some(e => e.type === 'jm2Auto' && e.reason === 'end'), null, {timeout: 7000});
      assert.deepEqual(await currentPage(page), [2, 2], 'auto stops on the last page');
      await page.evaluate(() => jm2Pager.turn(1)); await settle(page);
      await page.evaluate(() => jm2Pager.turn(1)); await page.waitForTimeout(50);
      assert.equal((await last(page, 'jm2Chapter')).delta, 1, 'next chapter after the end card');
      await r.context.close();
    }
    console.log('PASS 过渡页进出章节、自动翻页到末页停止');

    // 7. 缓存窗口：远处的图会释放，向后预加载按设置进行。
    {
      const r = await openReader(browser, {count: 20, options: {mode: 'horizontal', cache: {keep: 1, ahead: 3}}});
      const page = r.page;
      await shownAt(page, 0); await page.waitForTimeout(400);
      assert.deepEqual(r.stats.requests.slice().sort((a, b) => a - b), [0, 1, 2, 3], 'preloads three ahead');
      await page.evaluate(() => jm2Pager.go(15)); await shownAt(page, 15); await page.waitForTimeout(300);
      const live = await page.evaluate(() => Array.from(document.querySelectorAll('.jm2-page canvas')).length);
      assert(live <= 6, 'old surfaces released: ' + live);
      await r.context.close();
    }
    console.log('PASS 预加载与释放');

    // 双指缩放：放大后单指拖动平移，点侧边翻页时复原。
    {
      const r = await openReader(browser, {count: 4, options: {mode: 'horizontal'}});
      const page = r.page, cdp = await r.context.newCDPSession(page);
      await shownAt(page, 0);
      const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map((p, id) => ({x: p[0], y: p[1], id}))});
      await touch('touchStart', [[170, 320], [230, 320]]);
      for (let i = 1; i <= 6; i++) await touch('touchMove', [[170 - i * 15, 320], [230 + i * 15, 320]]);
      await touch('touchEnd', []);
      const scale = await page.evaluate(() => { const m = /scale\(([\d.]+)\)/.exec(document.querySelector('.jm2-zoom').style.transform); return m ? Number(m[1]) : 1; });
      assert(scale > 2 && scale <= 4, 'pinch zooms in: ' + scale);
      assert.deepEqual(await currentPage(page), [0, 0], 'pinching does not turn the page');
      await touch('touchStart', [[200, 300]]);
      for (let i = 1; i <= 5; i++) await touch('touchMove', [[200 + i * 12, 300]]);
      await touch('touchEnd', []);
      await settle(page);
      assert.deepEqual(await currentPage(page), [0, 0], 'dragging a zoomed page pans instead of turning');
      await tapAt(page, 0.9); await settle(page);
      assert.deepEqual(await currentPage(page), [1, 1]);
      assert.equal(await page.evaluate(() => Array.from(document.querySelectorAll('.jm2-zoom')).filter(z => z.style.transform).length), 0, 'zoom resets after turning');
      await r.context.close();
    }
    console.log('PASS 双指缩放、放大后平移、翻页复原');

    // 8. 本地图包：file:// 页面、按需解压、释放时通知删除、读取失败上报。
    {
      const os = require('node:os'), {pathToFileURL} = require('node:url');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jm2-engine-local-'));
      try {
        const imgs = await makeImages(browser, Array.from({length: 1}, (_, n) => ({n, w: 260, h: 380, slices: 1})));
        const count = 8, rows = [];
        for (let i = 0; i < count; i++) {
          rows.push('<section class=scramble-page id=page_' + i + '><img id=album_photo_' + i + " data-original='p" + i + ".jpg'></section>");
          fs.writeFileSync(path.join(dir, 'p' + i + '.jpg'), imgs[0].plain);
        }
        fs.writeFileSync(path.join(dir, 'index.html'), "<!doctype html><html><head><meta name=viewport content='width=device-width, initial-scale=1'><meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; img-src file:; style-src 'unsafe-inline'\"><style>body{margin:0}</style></head><body><main id=photo-container>" + rows.join('') + '</main></body></html>');
        const context = await browser.newContext({viewport: {width: 400, height: 640}});
        const page = await context.newPage();
        await page.addInitScript(() => {
          window.events = []; window.extracted = new Set(); window.failPage = -1;
          window.ReactNativeWebView = {postMessage(raw) {
            const msg = JSON.parse(raw); events.push(msg);
            if (msg.type === 'jm2ZipPage') { extracted.add(msg.index); setTimeout(() => jm2Pager.zipPage(msg.index, msg.ticket, msg.index !== failPage), 15); }
            else if (msg.type === 'jm2ZipDrop') extracted.delete(msg.index);
          }};
        });
        await page.addInitScript(`;(${protect})();(${engine})(${JSON.stringify({session: 4, count, mode: 'spread-rtl', initial: 3, offline: true, cache: {keep: 0, ahead: 0}})});`);
        await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
        await shownAt(page, 2);
        assert.deepEqual(await currentPage(page), [2, 3], 'offline spread restores the saved pair');
        assert.deepEqual(await page.evaluate(() => Array.from(extracted).sort()), [2, 3, 4, 5], 'only current and next pair extracted');
        await page.evaluate(() => { window.failPage = 7; jm2Pager.go(6); });
        await page.waitForFunction(() => events.some(e => e.type === 'jm2ZipError' && e.index === 7), null, {timeout: 6000});
        assert(await page.evaluate(() => !extracted.has(2) && !extracted.has(3)), 'released pages are dropped');
        assert(await page.evaluate(() => !extracted.has(7)), '失败图页在重试前释放旧票据');
        await page.evaluate(() => { window.failPage = -1; document.querySelector('.jm2-fail').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 1, clientX: 100, clientY: 300, button: 0, pointerType: 'mouse'})); document.querySelector('.jm2-fail').dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 1, clientX: 100, clientY: 300, button: 0, pointerType: 'mouse'})); });
        await shownAt(page, 6);
        await context.close();
      } finally { fs.rmSync(dir, {recursive: true, force: true}); }
    }
    console.log('PASS 本地图包按需解压、释放、失败重试');

    // 7. 平板横屏（1120x787）：条漫居中限宽、右侧面板避让 (bottom=0, right=380)、横竖切换保留页码。
    {
      const r = await openReader(browser, {
        count: 6,
        viewport: {width: 1120, height: 787},
        options: {mode: 'vertical'}
      });
      await shownAt(r.page, 0);
      const colFull = await r.page.evaluate(() => document.getElementById('jm2-column').getBoundingClientRect());
      assert(colFull.width >= 680 && colFull.width <= 920, 'tablet landscape strip width capped: ' + colFull.width);
      assert(Math.abs((colFull.left + colFull.right) / 2 - 560) < 2, 'tablet landscape strip centered');
      await r.page.evaluate(() => jm2Pager.setInset(0, 380));
      await r.page.waitForTimeout(80);
      const colInset = await r.page.evaluate(() => document.getElementById('jm2-column').getBoundingClientRect());
      assert(colInset.right <= 742, 'strip avoids right-docked panel: ' + colInset.right);
      await r.page.evaluate(() => jm2Pager.setInset(0, 0));
      await r.page.waitForTimeout(80);
      const colRestored = await r.page.evaluate(() => document.getElementById('jm2-column').getBoundingClientRect());
      assert(Math.abs(colRestored.width - colFull.width) < 2, 'strip width restored');
      await r.context.close();
    }
    {
      const r = await openReader(browser, {
        count: 6,
        viewport: {width: 1120, height: 787},
        options: {mode: 'spread-rtl', initial: 2}
      });
      await shownAt(r.page, 2);
      await r.page.evaluate(() => jm2Pager.setInset(0, 380));
      await r.page.waitForTimeout(350);
      const unitRect = await r.page.evaluate(() => {
        const el = document.querySelector('.jm2-unit.jm2-now .jm2-zoom');
        return el.getBoundingClientRect();
      });
      assert(unitRect.right <= 742, 'spread preview clears right-docked settings panel: ' + unitRect.right);
      await r.page.evaluate(() => jm2Pager.setInset(0, 0));
      await r.page.waitForTimeout(350);
      await r.page.setViewportSize({width: 787, height: 1120});
      await r.page.waitForTimeout(120);
      assert.deepEqual(await currentPage(r.page), [2, 3], 'portrait resize keeps current spread pages');
      await r.page.setViewportSize({width: 1120, height: 787});
      await r.page.waitForTimeout(120);
      assert.deepEqual(await currentPage(r.page), [2, 3], 'landscape resize keeps current spread pages');
      // 手动合页：封面 + 封底（[5, 0] 在右起双页下仍严格按 [左=5, 右=0] 排布），对调，删除，以及即时无闪烁切换模式。
      await r.page.evaluate(() => jm2Pager.pair('custom', 0, [[5, 0]]));
      await settle(r.page);
      const customEv = await last(r.page, 'jm2Pairs');
      assert.deepEqual(customEv.customPairs, [[5, 0]]);
      assert.equal(customEv.custom, true);
      assert.deepEqual(customEv.pages, [5, 0]);
      assert.equal(customEv.shift.custom, true);
      assert.equal(customEv.shift.can, false);
      let visCustom = await visiblePages(r.page);
      assert.deepEqual(visCustom.map(b => b.page), [5, 0], 'custom pair preserves explicit left/right visual order even in spread-rtl');
      assert(visCustom[0].left < visCustom[1].left, 'page 6 on left, page 1 on right');
      // 对调左右顺序 -> [0, 5]
      await r.page.evaluate(() => jm2Pager.pair('custom', 0, [[0, 5]]));
      await settle(r.page);
      visCustom = await visiblePages(r.page);
      assert.deepEqual(visCustom.map(b => b.page), [0, 5], 'swapped custom pair flips left/right immediately');
      // 任意非相邻两页 [1, 4] + 清除后恢复默认相邻配对
      await r.page.evaluate(() => jm2Pager.pair('custom', 1, [[1, 4]]));
      await settle(r.page);
      assert.deepEqual((await visiblePages(r.page)).map(b => b.page), [1, 4]);
      await r.page.evaluate(() => jm2Pager.pair('custom', 0, []));
      await settle(r.page);
      assert.deepEqual((await last(r.page, 'jm2Pairs')).customPairs, []);
      // 即时模式切换（用于横竖屏自动双页）：不触发黑屏淡出动画
      const opInstant = await r.page.evaluate(() => {
        jm2Pager.setMode('rtl', 99, true);
        return document.getElementById('jm2').style.opacity;
      });
      assert.equal(opInstant, '', 'instant mode switch avoids fading to black');
      assert.equal((await last(r.page, 'jm2Mode')).request, 99);
      // 快速换向时，淡出队列里的旧模式不能盖掉新的即时模式。
      await r.page.evaluate(() => {
        jm2Pager.setMode('horizontal', 100);
        jm2Pager.setMode('spread-rtl', 101, true);
        jm2Pager.setInset(0, 440);
      });
      await settle(r.page);
      assert.equal((await last(r.page, 'jm2Mode')).request, 101);
      const preview = () => r.page.evaluate(() => document.querySelector('.jm2-now .jm2-zoom').getBoundingClientRect().toJSON());
      assert((await preview()).right <= 681);
      // 原生面板先回报竖屏高度，WebView 随后才收到新视口。
      await r.page.evaluate(() => jm2Pager.setInset(850, 0));
      await r.page.setViewportSize({width: 787, height: 1120});
      await settle(r.page);
      assert((await preview()).bottom <= 271);
      await r.context.close();
    }
    {
      const specs = Array.from({length: 6}, (_, n) => ({n, w: 300, h: 1350}));
      const {page, context} = await openReader(browser, {
        count: 6, specs, viewport: {width: 1120, height: 787},
        options: {mode: 'vertical', initial: 2, prev: {title: '上一话'}}
      });
      await shownAt(page, 2);
      await page.evaluate(() => { document.getElementById('jm2-scroll').scrollTop += 1900; });
      const fraction = () => page.evaluate(() => {
        const box = document.querySelector('.jm2-page[data-page="2"]').getBoundingClientRect();
        return -box.top / box.height;
      });
      const before = await fraction();
      assert(before > 0.5 && before < 0.55);
      for (const update of [
        () => page.evaluate(() => jm2Pager.setInset(0, 390)),
        () => page.evaluate(() => jm2Pager.setInset(0, 0)),
        () => page.setViewportSize({width: 787, height: 1120}),
        () => page.setViewportSize({width: 1120, height: 787})
      ]) {
        await update();
        await page.waitForTimeout(150);
        assert(Math.abs(await fraction() - before) < 0.002, '长图页内位置应保持');
        assert.deepEqual(await currentPage(page), [2, 2]);
      }
      await context.close();
    }
    console.log('PASS 平板长图页内定位、横竖屏快速切换、面板双向避让和手动合页');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
