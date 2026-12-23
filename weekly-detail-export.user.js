// ==UserScript==
// @name         武理周报 · 只读逐项导出
// @namespace    whut.oa.weekly.read
// @version      1.0.0
// @description  在查看窗口按表格标签读取周报明细，按流水号在本机暂存，下载 Excel 可打开的 UTF-8 CSV
// @match        http://db.whut.edu.cn/seeyon/cap4/businessTemplateController.do*
// @match        https://db.whut.edu.cn/seeyon/cap4/businessTemplateController.do*
// @noframes
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// ==/UserScript==
(function () {
 'use strict';
 const fields=['任务名称','任务目标','总体完成率','周报告完成率','承办部门','工作计划','工作小结','上传附件'];
 const headers=['报告流水','责任单位','事项名称','计划开始','计划完成','任务序号',...fields];
 const clean=s=>String(s??'').replace(/[\u200b\ufeff\ue000-\uf8ff]/g,'').replace(/\r\n?/g,'\n').trim();
 const label=s=>clean(s).replace(/[:：%％\s]/g,'').replace('周报完成率','周报告完成率').replace('办理计划','工作计划');
 function parse(cells) {
   const start=cells.findIndex(x=>label(x)==='周报明细');
   if(start<0||!cells.slice(0,start).some(v=>clean(v)==='武汉理工大学工作周报'))return;
   const base=cells.slice(0,start);
   const after=l=>{const i=base.findIndex(c=>label(c)===l);return i<0?'':base[i+1]};
   const serial=base.find(x=>/^\d{10,20}$/.test(x));
   const unit=after('责任单位'),title=after('事项名称');
   const dates=base.slice(base.findIndex(c=>label(c)==='计划阶段')+1).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x));
   if(!serial||!unit||!title||dates.length<2)return;
   const rows=[];
   let row=null;
   for(let i=start+1;i<cells.length;i++){
     const key=label(cells[i]);
     if(!fields.includes(key))continue;
     if(key==='任务名称'){row=[];rows.push(row)}
     if(!row||fields[row.length]!==key||i+1>=cells.length)return;
     const v=clean(cells[++i]);
     if(key.endsWith('率')&&v&&!/^[+-]?\d+(?:\.\d+)?\s*[%％]?$/.test(v))return;
     row.push(v);
   }
   if(!rows.length||rows.some(t=>t.length!==fields.length))return;
   return {serial,unit,title,begin:dates[0],end:dates[1],rows};
 }
 function encode(r) {
   const quote=x=>{let t=String(x??'');if(/^\s*[=+\-@＝＋－＠]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
   const lines=[headers.map(quote).join(',')];
   for(const d of r)d.rows.forEach((t,i)=>{
     if(!t.some(v=>v!==''))return;
     const data=t.map((v,j)=>j===2||j===3?v?v.replace(/\s*[%％]?$/,'')+'%':'':v);
     lines.push([d.serial,d.unit,d.title,d.begin,d.end,i+1,...data].map(quote).join(','));
   });
   return '\ufeff'+lines.join('\r\n');
 }
 if(typeof window==='undefined'&&typeof module!=='undefined'){module.exports={parse,encode};return}
 const q=new URL(location.href).searchParams;
 if(q.get('method')!=='formContent'||q.get('type')!=='browse')return;
 const ns='whut-read-v1:';
 const keys=()=>GM_listValues().filter(k=>k.startsWith(ns));
 const visible=e=>e.getClientRects().length>0&&e.ownerDocument.defaultView.getComputedStyle(e).visibility!=='hidden';
 function docs(d=document,result=[]){
   result.push(d);
   for(const frame of d.querySelectorAll('iframe,frame')){
     try{if(visible(frame)&&frame.contentDocument)docs(frame.contentDocument,result)}catch{}
   }
   return result;
 }
 function value(td){
   const v=Array.from(td.querySelectorAll('textarea,input:not([type=hidden])')).filter(el=>visible(el)&&clean(el.value)).map(el=>clean(el.value));
   if(v.length)return v.join('\n');
   return clean(td.innerText)||Array.from(td.querySelectorAll('a[title],span[title]')).filter(visible).map(a=>clean(a.title)).filter(Boolean).join('\n');
 }
 function read(){
   for(const d of docs()){
     if(!d.body?.innerText.includes('周报明细'))continue;
     const tds=Array.from(d.querySelectorAll('td,th')).filter(c=>!c.querySelector('td,th')&&visible(c));
     const cells=tds.map(value);
     if(!cells.some(s=>s==='武汉理工大学工作周报')&&d.body.innerText.includes('武汉理工大学工作周报'))cells.unshift('武汉理工大学工作周报');
     if(!cells.includes('周报明细')&&cells.some(x=>label(x)==='任务名称'))cells.splice(cells.findIndex(x=>label(x)==='任务名称'),0,'周报明细');
     const data=parse(cells);if(data)return data;
   }
 }
 function next(){
   for(const d of docs()){
     const a=Array.from(d.querySelectorAll('a,button,span,div,li,[title="下一条"]')).filter(el=>
       visible(el)&&!el.closest('[disabled],[aria-disabled=true],.disabled')&&
       (clean(el.innerText)==='下一条'||el.title==='下一条'));
     const b=a.find(el=>!a.some(other=>other!==el&&el.contains(other)));
     if(b)return b;
   }
 }
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let busy=false,stop=false;
 const panel=document.createElement('section');
 panel.style.cssText='position:fixed;right:14px;bottom:18px;z-index:2147483646;font:13px/1.6 Microsoft YaHei,sans-serif;color:#163455;background:white;box-shadow:0 3px 22px #0c28452b;border:1px solid #9abbd5;border-radius:10px;padding:12px;width:292px;text-align:left';
 const info=document.createElement('div');
 function show(msg){info.textContent=msg+' ｜ 已暂存 '+keys().length+' 份'}
 function btn(name,action){
   const b=document.createElement('button');b.type='button';b.textContent=name;
   b.style.cssText='margin:6px 4px 3px 0;padding:6px 9px;font:13px Microsoft YaHei;background:#185783;color:white;border:0;border-radius:5px;cursor:pointer';
   b.onclick=e=>{e.stopPropagation();action()};panel.append(b);
 }
 async function run(count){
   if(busy)return;
   busy=true;stop=false;
   try{
     const seen=new Set();let previous='';
     for(let i=0;i<count&&!stop;i++){
       let d,last='',deadline=Date.now()+14000;
       show('等待表单加载');
       while(Date.now()<deadline&&!stop){
         const now=read();
         if(now&&now.serial!==previous){
           const stamp=JSON.stringify(now);
           if(last===stamp){d=now;break}
           last=stamp;
         }else last='';
         await sleep(430);
       }
       if(stop)break;
       if(!d){show(previous?'已到页尾或加载超时，请核对末条后继续':'字段未读全，已停止');return}
       if(seen.has(d.serial)){show('已返回重复记录，停止');return}
       seen.add(d.serial);
       GM_setValue(ns+d.serial,JSON.stringify(d));
       previous=d.serial;
       show(d.unit+' · '+d.rows.length+' 行');
       if(i+1===count||stop)return;
       const b=next();if(!b){show('已到页尾或未找到下一条');return}
       b.click();
     }
     show('已停止');
   }catch(e){show('已停止 · '+e.message)}finally{busy=false}
 }
 const init=setInterval(()=>{
   if(!docs().some(d=>d.body?.innerText.includes('武汉理工大学工作周报')))return;
   clearInterval(init);
   panel.append('周报明细导出 · 只读',info);
   btn('仅本份',()=>run(1));btn('连续读取 200 份',()=>run(200));btn('停止',()=>{stop=true});
   btn('下载累计 CSV',()=>{
     const list=keys().map(k=>JSON.parse(GM_getValue(k))).sort((a,b)=>b.begin.localeCompare(a.begin)||a.serial.localeCompare(b.serial));
     if(!list.length){show('请先读取周报');return}
     const content=encode(list),u=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
     const link=document.createElement('a');link.href=u;link.download='周报页面明细-'+list.length+'份.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
   });
   btn('清空本机暂存',()=>{if(!busy&&confirm('只删除本脚本暂存的周报数据，已下载的文件不受影响。是否继续？')){keys().forEach(k=>GM_deleteValue(k));show('已清空')}});
   show('请从本页首条开始');document.body.append(panel);
 },1200);
 setTimeout(()=>clearInterval(init),120000);
})();

