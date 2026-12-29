// ==UserScript==
// @name         赛后信息审核 · 填报与证书导出
// @namespace    local.award.review
// @version      2.0.0
// @description  按当前检索条件读取全部页，保存填报、人员顺位、证书图片与离线对照页。不会提交审核。
// @match        http://218.197.101.13/*
// @match        https://218.197.101.13/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
 'use strict';
 const ID='award-review-export-v2';
 if(window!==window.top||document.getElementById(ID))return;
 const $=(e,s)=>e?.querySelector(s), all=(e,s)=>e?[...e.querySelectorAll(s)]:[];
 const text=e=>e?.textContent.trim()||'';
 const visible=e=>!!e?.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const site=()=>location.hostname==='218.197.101.13'&&/^\/award\/review\/?$/.test(location.pathname);
 const fail=m=>{throw new Error(m)};
 const disabled=b=>!b||b.disabled||b.getAttribute('aria-disabled')==='true'||b.classList.contains('is-disabled');
 const rowsOf=e=>all(e,'table.el-table__body tbody tr').filter(r=>r.querySelector('td'));
 const cols=r=>[...r.children].filter(c=>c.tagName==='TD');
 const hdr=e=>all(e,'table.el-table__header th').map(text);
 const fields=['序号','获奖年度','获奖时间','赛项名称','项目负责人','项目名称','赛制层次','获奖等级','获奖证书','审核状态','审核意见','操作'];
 const dialogs=()=>all(document,'.el-dialog').filter(visible);
 const team=()=>dialogs().find(e=>text($(e,'.el-dialog__title'))==='团队成员信息');
 const byName=(e,n)=>all(e,'button').find(b=>text(b)===n&&visible(b)&&!disabled(b));
 const busy=e=>all(e,'.el-loading-mask').some(visible);
 const tabData=t=>{const h=hdr(t);return rowsOf(t).map(r=>Object.fromEntries(cols(r).map((c,i)=>[h[i],text(c)]).filter(([k])=>k)))};
 function read(row,headers){
  return Object.fromEntries(cols(row).map((c,i)=>[headers[i],text(c)]).filter(([k])=>k&&!['操作','获奖证书'].includes(k)));
 }
 // 页内序号每页可能从 1 开始。图片也可能延迟加载，二者都不能作为翻页依据。
 function identity(data){
  return JSON.stringify(['获奖年度','获奖时间','赛项名称','项目负责人','项目名称','赛制层次','获奖等级','审核状态','审核意见'].map(k=>data[k]));
 }
 const getRoot=()=>all(document,'.baseTable').find(e=>visible(e)&&text($(e,'.el-table__header')).includes('获奖证书'));
 function snapshot(){
  const root=getRoot(),pager=$(root,'.el-pagination');
  if(!root||!pager||busy(root))return null;
  const headers=hdr(root);
  if(fields.some(k=>!headers.includes(k)))return null;
  const num=x=>Number((x||'').replace(/[,，\s]/g,'').match(/\d+/)?.[0]);
  const page=num(text($(pager,'li.is-active'))||text($(pager,'li[aria-current="true"]'))||$(pager,'.el-pagination__jump input')?.value);
  const count=num(text($(pager,'.el-pagination__total')));
  const size=num(text($(pager,'.el-pagination__sizes')));
  const rows=rowsOf(root);
  if(!page||!count||!rows.length)return null;
  const data=rows.map(r=>read(r,headers));
  if(data.some(r=>!r.赛项名称||!r.项目负责人))return null;
  return {root,pager,headers,page,count,size,rows,data,sig:data.map(identity).join('\n')};
 }
 function safe(){
  if(!site())fail('已离开审核页');
  if(all(document,'.el-message-box,.el-message--error,.el-notification').some(e=>visible(e)&&/登录|过期|权限不足|未授权/.test(text(e))))fail('登录失效或权限不足，请重新登录后导出');
 }
 function filterKey(){
  const scope=getRoot()?.closest('.page')||document;
  return JSON.stringify(all(scope,'.el-form-item').filter(n=>visible(n)&&!n.closest('.el-dialog,.el-pagination')).map(n=>[text($(n,'label')),text($(n,'.el-select__selected-item:not(.is-hidden)')),all(n,'input').map(i=>i.value||'')]));
 }
 const host=document.createElement('div');
 host.id=ID;
 host.style.cssText='position:fixed;right:20px;top:12px;z-index:2147483600;max-width:92vw;font:14px/1.6 system-ui;color:#18344b;text-align:left';
 document.body.append(host);
 const box=host.attachShadow?host.attachShadow({mode:'open'}):host;
 const make=(p,tag,s,css)=>{const e=document.createElement(tag);e.style.cssText=css;e.textContent=s;p.append(e);return e};
 const btn=(p,label,fn)=>{let b=make(p,'button',label,'border:0;border-radius:7px;background:#006c68;color:white;font:600 14px/1.5 system-ui;cursor:pointer;padding:8px 13px;margin:3px 5px 3px 0;box-shadow:0 2px 6px #122d4024');b.type='button';b.onclick=fn;return b};
 const launch=btn(box,'导出全部筛选结果',begin);
 launch.title='自动回到第 1 页，导出所有符合当前检索条件的项目及证书';
 const panel=make(box,'section','','width:320px;max-width:80vw;padding:17px;border:1px solid #b2cdcc;border-radius:12px;box-shadow:0 8px 30px #16354330;background:white;display:none');
 make(panel,'b','填报与证书导出','font-size:17px');
 const msg=make(panel,'div','','margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere');
 const bar=make(panel,'progress','','display:block;width:100%;margin:12px 0;accent-color:#006c68');
 const actions=make(panel,'div','','');
 let running=false,stopping=false,urls=[];
 function sync(){
  const root=site()?getRoot():null,shown=panel.style.display!=='none';
  const slot=!shown&&root?$(root,'.header .handleRight'):null;
  const target=slot||document.body;
  if(host.parentNode!==target)target.append(host);
  host.style.display=shown||root?'block':'none';
  host.style.position=slot?'static':'fixed';
  host.style.top=shown?'auto':'10px';
  host.style.bottom=shown?'54px':'auto';
 }
 sync();setInterval(sync,1100);
 function reset(){
  if(running)return;
  const old=urls;urls=[];setTimeout(()=>old.forEach(x=>URL.revokeObjectURL(x)),60000);
  actions.replaceChildren();panel.style.display='none';launch.style.display='';sync()
 }
 async function begin(){
  if(running||!site())return;
  if(dialogs().length)return alert('请先关闭弹窗。');
  if(!snapshot())return alert('未找到已加载的检索结果。请确认已完成检索，并且列表有记录。');
  running=true;stopping=false;
  launch.style.display='none';panel.style.display='block';bar.value=0;
  msg.textContent='正在确认检索结果，请保持页面打开。';
  const stop=btn(actions,'停止并打包',()=>{stopping=true;stop.disabled=true;stop.textContent='正在收尾…'});
  sync();
  try{await run()}catch(e){msg.textContent='导出失败：'+e.message}
  finally{stop.remove();running=false;btn(actions,'关闭',reset);sync()}
 }
 async function run(){
  const items=[],files=[],issues=[],seen=new Set();
  let expected=0,size=0,query='',page=0,report='',scanned=0;
  let headers=[],pageCount=0;
  const stamp=new Date().toISOString().replace(/\D/g,'').slice(0,14);
  const guard=()=>{safe();if(query&&getRoot()&&filterKey()!==query)fail('筛选条件已改变，已停止以免混入其他结果')};
  async function until(fn,ms,reason,check=safe){
   const end=Date.now()+ms;
   do{check();const value=fn();if(value)return value;await pause(140)}while(Date.now()<end);
   fail(reason)
  }
  // 分页器、表格乃至整块组件都可能重建。每次轮询重新读取，允许切页时短暂空表或总数归零。
  async function stable(target,previous='',timeout=24000){
   let last='',since=0,why='页面正在加载';
   return until(()=>{
    if(stopping)fail('手动停止');
    const s=snapshot();
    if(!s){last='';return}
    if(target&&s.page!==target){last='';why='当前仍为第 '+s.page+' 页';return}
    if(expected&&s.count!==expected){last='';why='总条数由 '+expected+' 变为 '+s.count;return}
    if(size&&s.size&&s.size!==size){last='';why='每页条数发生变化';return}
    const n=s.size||size;
    if(n&&s.rows.length!==Math.min(n,s.count-(s.page-1)*n)){
     last='';why='本页记录还没有加载齐';return
    }
    if(previous&&s.sig===previous){last='';why='页码已变化，但仍显示上一页内容';return}
    const signature=s.page+'|'+s.count+'|'+s.sig;
    if(last!==signature){last=signature;since=Date.now();return}
    if(Date.now()-since>=550)return s
   },timeout,'等待页面稳定超时').catch(e=>{if(e.message==='等待页面稳定超时')fail('第 '+(target||'当前')+' 页读取超时，'+why);throw e})
  }
  async function navigate(current,target){
   msg.textContent='正在加载第 '+target+' 页，已读取 '+items.length+' 条。';
   const from=current.page;
   for(let attempt=0;attempt<3;attempt++){
    safe();
    if(stopping)fail('手动停止');
    const now=snapshot();
    if(now&&now.page===from){
     const number=all(now.pager,'li.number').find(n=>Number(text(n))===target&&!disabled(n));
     const next=target===from+1?$(now.pager,'.btn-next'):null;
     const control=attempt===0&&next&&!disabled(next)?next:number;
     if(control&&!disabled(control))control.click();
     else if(next&&!disabled(next))next.click();
    }
    try{
     const result=await stable(target,current.sig,attempt===0?12000:18000);
     guard();return result
    }catch(e){
     if(!e.message.includes('读取超时')||attempt===2)throw e;
     msg.textContent='第 '+target+' 页正在重试（'+(attempt+1)+'/2）。已保留 '+items.length+' 条。';
     // 跳转已经生效时只等待，绝不连续点“下一页”而越过目标页。
     const p=snapshot()?.page;
     if(p&&p!==from&&p!==target)fail('页码发生外部变化，目标是第 '+target+' 页');
    }
   }
  }
  async function at(index,signature){
   return until(()=>{
    const root=getRoot(),pager=$(root,'.el-pagination');
    if(!root||busy(root)||Number(text($(pager,'li.is-active'))||text($(pager,'li[aria-current="true"]'))||$(pager,'.el-pagination__jump input')?.value)!==page)return;
    const row=rowsOf(root)[index];
    if(row&&identity(read(row,headers))===signature)return row;
   },8000,'列表发生变化，未能定位第 '+page+' 页第 '+(index+1)+' 条记录',guard)
  }
  function people(d,owner){
   const tabs=all(d,'.el-table'),students=tabs.find(t=>hdr(t).includes('学号')),teachers=tabs.find(t=>hdr(t).includes('工号'));
   if(!students)return null;
   const s=tabData(students),t=teachers?tabData(teachers):[];
   const [name,no]=owner.split(/[:：]/).map(x=>x.trim());
   if(!s.some(x=>x.姓名===name&&(!no||x.学号===no)))return null;
   return {学生:s,教师:t}
  }
  async function details(row,rec){
   if(dialogs().length)fail('有其他弹窗处于打开状态');
   const view=byName(cols(row)[headers.indexOf('操作')],'查看');
   if(!view){rec.提示.push('没有可用的查看按钮');return}
   view.click();
   try{
    await pause(550);
    let prev='',since=0;
    const p=await until(()=>{
     const d=team();
     if(!d||busy(d)){prev='';return}
     const a=people(d,rec.项目负责人),str=JSON.stringify(a);
     if(str!==prev){prev=str;since=Date.now();return}
     if(a&&Date.now()-since>=(a.教师.length?260:950))return a
    },9500,'详情未加载或负责人不符',guard);
    Object.assign(rec,p);
    if(!p.教师.length)rec.提示.push('指导老师为空');
    for(const a of [p.学生,p.教师])if(a.some(x=>!x.姓名||!x.排序)||new Set(a.map(x=>x.排序)).size!==a.length)rec.提示.push('顺位或姓名需复核');
   }catch(e){
    if(e.message!=='详情未加载或负责人不符')throw e;
    rec.提示.push(e.message)
   }finally{
    const d=team();
    if(d){
     const close=byName(d,'关闭')||$(d,'.el-dialog__headerbtn');
     if(!close)fail('没有找到团队详情关闭按钮');
     close.click();await until(()=>!team(),5500,'团队详情未关闭')
    }
   }
  }
  function viewState(){
   msg.textContent='第 '+page+' / '+pageCount+' 页　已读取 '+scanned+' / '+expected+' 条\n证书 '+files.length+' 张　待核 '+issues.length+' 条\n导出时请勿更改检索条件或审核记录。';
   bar.value=scanned
  }

 function imageType(a){
  const has=(...b)=>b.every((v,i)=>a[i]===v);
  if(has(255,216,255))return 'jpg';if(has(137,80,78,71))return 'png';if(has(71,73,70))return 'gif';
  if(has(82,73,70,70)&&String.fromCharCode(...a.slice(8,12))==='WEBP')return 'webp';
  if(has(66,77))return 'bmp';return ''
 }
 async function loadImage(img){
  const src=img.currentSrc||img.src;
  if(!src)fail('图片没有地址');
  const u=new URL(src,location.href);
  if(!['http:','https:','blob:','data:'].includes(u.protocol))fail('图片地址格式不支持');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
  try{
   const resp=await fetch(u.href,{method:'GET',credentials:'same-origin',referrerPolicy:'no-referrer',redirect:'error',cache:'force-cache',signal:controller.signal});
   if(!resp.ok)fail('图片响应 '+resp.status);
   const buf=new Uint8Array(await resp.arrayBuffer()),ext=imageType(buf);
   if(!ext)fail('返回值不是可识别的证书图片');
   const bm=await createImageBitmap(new Blob([buf],{type:'image/'+(ext==='jpg'?'jpeg':ext)}));
   const width=bm.width,height=bm.height;bm.close();
   return {buf,ext,width,height}
  }finally{clearTimeout(timer)}
 }
 function note(rec){if(rec.提示.length)issues.push([rec.编号,rec.项目负责人,rec.项目名称,rec.提示.join('；')])}

  async function certificates(images,rec,code){
     for(const [k,img] of images.entries()){
      const label='证书 '+(k+1);
      let pic;
      for(let tryNo=0;tryNo<2;tryNo++){
       try{pic=await loadImage(img);break}catch(e){if(tryNo)rec.提示.push(label+' 未保存：'+e.message);else await pause(400)}
      }
      if(!pic){
       if(img.complete&&img.naturalWidth&&img.naturalHeight){
        try{
         const cv=document.createElement('canvas');
         cv.width=img.naturalWidth;cv.height=img.naturalHeight;
         cv.getContext('2d').drawImage(img,0,0);
         const blob=await new Promise(done=>cv.toBlob(done,'image/png'));
         if(blob){pic={buf:new Uint8Array(await blob.arrayBuffer()),width:cv.width,height:cv.height,ext:'png'};rec.提示.pop();rec.提示.push(label+' 已按页面原尺寸转存为 PNG')}
        }catch{}
       }
       if(!pic)continue
      }
      const {buf,ext,width,height}=pic;
      const path='证书/'+code+'-'+(k+1)+'.'+ext;
      if(Math.max(width,height)<700)rec.提示.push(label+' 分辨率偏低');
      rec.证书.push({文件:path,宽:width,高:height});
      files.push([path,buf]);
     }

  }
  try{
   let current=await stable(0);
   expected=current.count;
   size=current.size|| (current.page===1?current.rows.length:0);
   if(!size)fail('无法确定每页条数，请回第 1 页重试');
   pageCount=Math.ceil(expected/size);bar.max=expected;
   query=filterKey();
   if(current.page!==1)current=await navigate(current,1);
   for(page=1;page<=pageCount&&!stopping;page++){
    guard();
    if(current.page!==page||seen.has(current.sig))fail('第 '+page+' 页与已读取页面重复或页码不符');
    seen.add(current.sig);headers=current.headers;
    for(const [j,data] of current.data.entries()){
     if(stopping)break;
     guard();
     const signature=identity(data);
     let row=await at(j,signature);
     row.scrollIntoView({block:'center',behavior:'instant'});
     await pause(120);
     row=await at(j,signature);
     const code='P'+String(page).padStart(3,'0')+'-'+String(j+1).padStart(3,'0');
     const rec={...data,编号:code,总序号:items.length+1,页码:page,学生:[],教师:[],证书:[],提示:[]};
     items.push(rec);
     try{
      await details(row,rec);
      row=await at(j,signature);
      const certCell=()=>cols(row)[headers.indexOf('获奖证书')];
      const pictures=()=>all(certCell(),'img');
      for(let t=0;t<25&&(!pictures().length||pictures().some(i=>!i.getAttribute('src')));t++){
       if(!$(certCell(),'.el-image')&&t>=2)break;
       await pause(140);row=await at(j,signature)
      }
      const images=pictures();
      rec.证书应有=Math.max(images.length,all(certCell(),'.el-image').length);
      if(!images.length)rec.提示.push('未发现证书图片');
      else if(rec.证书应有>images.length)rec.提示.push('部分图片未加载');
      await certificates(images,rec,code);
      scanned++
     }catch(e){rec.提示.push('本条未完成：'+e.message);throw e}
     finally{note(rec);viewState()}
    }
    if(stopping||scanned===expected)break;
    if(page<pageCount)current=await navigate(current,page+1)
   }
   if(stopping)report='手动停止';
   else if(scanned!==expected)report='条数不符，已保存部分记录';
  }catch(e){report='中断：'+e.message}
  if(!items.length){msg.textContent=report||'没有可导出的记录。';return}
  msg.textContent='正在打包 '+items.length+' 条记录和 '+files.length+' 张图片…';
  await pause(60);

 function csv(rows){
  return '\ufeff'+rows.map(r=>r.map(v=>{let x=String(v??'');if(/^\s*[=+\-@]/.test(x)||/^0\d+$|^\d{15,}$/.test(x))x="'"+x;return '"'+x.replace(/"/g,'""')+'"'}).join(',')).join('\r\n')
 }
 const ordered=a=>a.slice().sort((x,y)=>Number(x.排序)-Number(y.排序));
 const names=a=>ordered(a).map(t=>t.排序+'.'+t.姓名).join('、');
 const baseCols=['总序号','编号','页码',...fields.filter(f=>f!=='操作'&&f!=='获奖证书')];
 const sheet=[[...baseCols,'学生顺位','指导老师顺位','证书张数','证书相对路径','导出提示']];
 const persons=[['编号','项目负责人','项目名称','身份','排序','姓名','学号或工号','类型','所在学院']];
 const index=[['编号','项目负责人','相对路径','图片宽度','图片高度']];
 for(const r of items){
  sheet.push([...baseCols.map(k=>r[k]),names(r.学生),names(r.教师),r.证书.length,r.证书.map(x=>x.文件).join('；'),r.提示.join('；')]);
  for(const role of ['学生','教师'])for(const t of ordered(r[role]))persons.push([r.编号,r.项目负责人,r.项目名称,role,t.排序,t.姓名,t.学号||t.工号,t.类型,t.所在学院]);
  for(const z of r.证书)index.push([r.编号,r.项目负责人,z.文件,z.宽,z.高])
 }
 const summary=(report||'列表已遍历')+'\n已完成 '+scanned+' / '+expected+' 条，已导出 '+items.length+' 条，证书 '+files.length+' 张，待核 '+issues.length+' 条。';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const offline='<!doctype html><html lang="zh"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src \'self\' file:;style-src \'unsafe-inline\'"><title>证书与申报顺位</title><style>body{font:16px/1.7 system-ui;color:#192f40;margin:4% auto;width:92%;max-width:1140px}article{display:grid;grid-template-columns: minmax(260px,1fr) 1.6fr;gap:3em;padding:2em 0;border-top:1px solid #a9c0c7;break-inside:avoid}img{width:100%;max-height:720px;object-fit:contain}b{color:#166a64}strong{color:#aa471a}h2{line-height:1.4}p{overflow-wrap:anywhere}</style><h1>填报项目与证书</h1><p>'+esc(summary)+'</p>'+items.map(r=>'<article><section><b>'+r.编号+'　'+esc(r.项目负责人)+'</b><h2>'+esc(r.项目名称)+'</h2><p>'+esc([r.赛项名称,r.获奖时间,r.赛制层次,r.获奖等级,r.审核状态].join('　'))+'</p><p>学生　'+esc(names(r.学生))+'</p><p>教师　'+esc(names(r.教师))+'</p><strong>'+esc(r.提示.join('；'))+'</strong></section><section>'+r.证书.map(z=>'<a target="_blank" href="'+z.文件+'"><img loading="lazy" src="'+z.文件+'" alt="打开证书"></a>').join('')+'</section></article>').join('')+'</html>';
 const entries=[['对照查看.html',offline],['填报汇总.csv',csv(sheet)],['人员顺位.csv',csv(persons)],['证书索引.csv',csv(index)],['异常清单.csv',csv([['编号','项目负责人','项目名称','待核原因'],...issues])],['填报详情.json',JSON.stringify({导出时间:new Date().toISOString(),说明:summary,记录:items},null,2)]];
 function zip(entries){
  const enc=new TextEncoder(),parts=[],central=[];
  const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i});
  let offset=0;
  const now=new Date(),day=(now.getFullYear()-1980)*512+(now.getMonth()+1)*32+now.getDate(),clock=now.getHours()*2048+now.getMinutes()*32+(now.getSeconds()>>1);
  function pack(...pairs){let a=new Uint8Array(pairs.reduce((s,v,i)=>i%2?s:s+v,0)),d=new DataView(a.buffer),k=0;for(let i=0;i<pairs.length;i+=2){let n=pairs[i];d['setUint'+n*8](k,pairs[i+1],true);k+=n}return a}
  for(const [name,val] of entries){
   const path=enc.encode(name),data=typeof val==='string'?enc.encode(val):val;
   let crc=-1;for(let k=0;k<data.length;k++)crc=(crc>>>8)^table[(crc^data[k])&255];crc=~crc;
   const h=pack(2,20,2,2048,2,0,2,clock,2,day,4,crc,4,data.length,4,data.length,2,path.length,2,0);
   parts.push(pack(4,0x04034b50),h,path,data);
   central.push(pack(4,0x02014b50,2,20),h,pack(2,0,2,0,2,0,4,0,4,offset),path);
   offset+=30+path.length+data.length
  }
  const size=central.reduce((a,b)=>a+b.length,0);
  return new Blob([...parts,...central,pack(4,0x06054b50,2,0,2,0,2,entries.length,2,entries.length,4,size,4,offset,2,0)],{type:'application/zip'})
 }
  const contests=[...new Set(items.map(r=>r.赛项名称))];
  const clean=s=>s.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,50);
  const prefix='获奖填报_'+(contests.length===1?clean(contests[0]):'多赛项')+'_'+(report?'部分_':'')+stamp;
  function offer(blob,name,label,auto){
   const url=URL.createObjectURL(blob);urls.push(url);
   const download=()=>{const a=document.createElement('a');a.href=url;a.download=name;panel.append(a);a.click();a.remove()};
   btn(actions,label,download);
   if(auto)download()
  }
  try{
   // 大型查询按容量分包。所有分包解压到同一文件夹即可使用相对路径。
   const packs=[entries.slice()];let n=0;
   for(const f of files){
    if(n+f[1].length>850*1024*1024&&n){packs.push([]);n=0}
    packs[packs.length-1].push(f);n+=f[1].length
   }
   msg.textContent=summary+(packs.length>1?'\n已启动第 1 包下载。请逐一下载其余包，解压到同一文件夹。':'\n解压 ZIP 后打开“对照查看.html”。');
   for(const [i,p] of packs.entries()){
    const name=prefix+(packs.length===1?'':'_第'+(i+1)+'包共'+packs.length+'包')+'.zip';
    offer(zip(p),name,packs.length===1?'再次下载 ZIP':'下载第 '+(i+1)+' 包',i===0)
   }
  }catch(e){
   msg.textContent='打包失败：'+e.message+'。请下载明细，再缩小范围重试。';
   offer(new Blob([entries[5][1]],{type:'application/json'}),prefix+'.json','保存明细 JSON',false)
  }
 }
})();
