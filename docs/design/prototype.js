/* Standalone mockup. This page never requests access to a vault. */
const $ = s => document.querySelector(s)
const esc = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
const paths = {
  home:'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  grid:'M3 4q0-1 1-1h6v7H3z M14 3h6q1 0 1 1v6h-7z M3 14h7v7H4q-1 0-1-1z M14 14h7v6q0 1-1 1h-6z',
  panel:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M9 4v16',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  plus:'M5 12h14M12 5v14',down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',chevrons:'m8 9 4-4 4 4m-8 6 4 4 4-4',
  moon:'M21 13.5A9 9 0 0 1 10.5 3 9 9 0 1 0 21 13.5z',sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  play:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 8.5l5.5 3.5-5.5 3.5z',
  tasks:'M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6q0-2 2-2h10M9 10l3.5 3.5L21 5',
  check:'m5 12 4.5 4.5L19 7',close:'m6 6 12 12M6 18 18 6',
  daily:'M5 5h14a2 2 0 0 1 2 2v12q0 2-2 2H5q-2 0-2-2V7a2 2 0 0 1 2-2M7 3v4M17 3v4M3 10h18M8 15h3',
  notes:'M6 3h11q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM8 3v18M11 8h5M11 12h3',
  file:'M6 3h8l5 5v11q0 2-2 2H6q-2 0-2-2V5q0-2 2-2ZM13 3v6h6M8 13h7M8 17h5',
  projects:'M4 5h6l2 2h8q1.5 0 1.5 1.5v10Q21.5 20 20 20H4q-1.5 0-1.5-1.5V6.5Q2.5 5 4 5ZM3 10h18',
  bookmarks:'M7 3h10q2 0 2 2v16l-7-4.5L5 21V5q0-2 2-2Z',
  vault:'m2 8 10-5 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  edit:'M12 4H6q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-6M16.5 5.5l2 2M10 12l8-8a1.7 1.7 0 1 1 2.5 2.5l-8 8-3.5 1z',
  corner:'M20 5v8q0 2-2 2H4m5-5-5 5 5 5',
  rocket:'M9 15l-3-3Q12 2 21 3q.5 9-9 15zM8 9l-3 .2L2.5 13l4 1M15 16l-.2 3L11 21.5l-1-4M6.5 17.5 4 20M17 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  book:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14',
  camera:'M4 7h4l2-3h4l2 3h4q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  recent:'M3 10a9 9 0 1 1 2 8M3 5v5h5m4-3v5l3 2',
  inbox:'M2 14 6 5h12l4 9v6H2zM2 14h6l1.5 3h5l1.5-3h6',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  arrow:'M4 12h16m-7-7 7 7-7 7'
}
const icon = (name,c='') => '<svg class="ico '+c+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(i=>{i.outerHTML=icon(i.dataset.icon,i.className)})
const today = new Date()
const pad = n => String(n).padStart(2,'0')
const iso = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const yesterday = new Date(today)
yesterday.setDate(today.getDate()-1)
const pages = {home:'工作台',tasks:'我的任务',daily:'日记',notes:'笔记',projects:'项目',bookmarks:'收藏',vault:'本地资产库'}
const types = {projects:'项目',daily:'日记',notes:'笔记',bookmarks:'收藏',tasks:'任务'}
const folder = {projects:'Projects',daily:'Daily',notes:'Notes',bookmarks:'Bookmarks',tasks:'Inbox'}
const data = []
function file(kind,name,color,shape,content,when,dir=folder[kind],url='') {
  const f = {id:data.length,kind,name,color,shape,content,when,dir,url,tasks:[],path:dir+'/'+name+'.md'}
  data.push(f)
  return f
}
const space=file('projects','Xiaomingxing Space','blue','rocket','一个在本地运行的个人工作台。界面可以更换，文件始终可以独立阅读。','刚刚')
const photos=file('projects','城市漫游摄影集','mint','camera','用一组照片记录街道在不同时间的光线。','昨天')
const books=file('projects','年度阅读计划','gold','book','把读过的书整理成一份可以反复翻阅的私人书单。','周一')
const log=file('daily',iso(today),'gold','daily','上午整理了桌上的手稿。今天想给工作台留出清晰的阅读空间。\n\n## 习惯\n- 散步\n\n## 时间记录\n- 09:00–09:30 阅读','12 分钟前')
const article=file('notes','关于数字花园的几点想法','blue','file','从一条有用的笔记出发，沿着链接找到相关的内容。\n\n## 想试试的事\n- 每周重新读一篇旧笔记\n- 把孤立的想法和手头的项目连起来','5 分钟前')
const palette=file('notes','工作台视觉设计规范','violet','file','星球蓝用在当前选中项和主要操作上。橙色留给小卫星和少量点缀。\n\n## 动效\n开屏结束后，星球落到工作台的左上角。','1 小时前')
const saved=file('bookmarks','Obsidian 使用手册','mint','link','查阅本地仓库、附件和 Markdown 链接的用法。','昨天','Bookmarks','https://help.obsidian.md/')
file('notes','《设计心理学》读书笔记','gold','book','在适当的位置，给出清晰且及时的反馈。','昨天')
file('bookmarks','React 官方文档','blue','link','组件设计与状态管理的参考资料。','3 天前','Bookmarks','https://react.dev/')
file('daily',iso(yesterday),'gold','daily','把未整理的灵感放进收件箱，周末再分类。','昨天')
const recent=[article,log,palette,saved]
let current='home', filter='全部', draft='', opened=null, mode='read', timer
const allTasks=[]
function task(f,label,done=false,scheduled=false) {
  const t={id:allTasks.length,f,label,done,scheduled}
  f.tasks.push(t)
  allTasks.push(t)
  return t
}
task(space,'完善工作台开屏动画',false,true)
task(photos,'筛选周末街拍的照片',false,true)
task(books,'整理《设计心理学》读书笔记',false,true)
task(space,'确认首页布局',true,true)
task(log,'梳理本周的灵感清单',true,true)
task(photos,'确定第一组拍摄地点',true)
task(photos,'完成老城区取景',true)
task(photos,'为照片补上拍摄地点')
task(photos,'整理摄影集封面')
task(books,'确定今年的阅读主题',true)
task(books,'列出年度书单',true)
task(books,'读完第一本书',true)
function touch(f) {
  f.when='刚刚'
  const i=recent.indexOf(f)
  if(i!==-1) recent.splice(i,1)
  recent.unshift(f)
}
function summary(f) {return f.tasks.filter(t=>t.done).length}
function markdown(f) {
  const type = {projects:'project',daily:'daily',notes:'note',bookmarks:'bookmark'}[f.kind]
  const meta = ['---','type: '+type]
  if(f.kind==='projects') meta.push('status: active')
  if(f.url) meta.push('url: '+f.url)
  meta.push('---','','# '+f.name)
  if(f.content) meta.push('',f.content)
  if(f.tasks.length) meta.push('','## 下一步',...f.tasks.map(t=>'- ['+(t.done?'x':' ')+'] '+t.label+(t.scheduled?' 📅 '+iso(today):'')))
  return meta.join('\n')+'\n'
}
function noteName(f){return f===log?'今日日记 · '+f.name:f.name}
function titleButton(act,label,symbol) {
  return '<button class="iconbtn" title="'+label+'" aria-label="'+label+'" data-act="'+act+'">'+icon(symbol)+'</button>'
}
function row(f,detail=false) {
  return '<button class="file-row '+f.color+'" data-act="file" data-id="'+f.id+'"><span class="tile">'+icon(f.shape)+'</span><span class="ellipsis"><span class="title ellipsis">'+esc(noteName(f))+'</span>'+(detail?'<small>'+esc(f.path)+'</small>':'')+'</span><time>'+f.when+'</time></button>'
}
function check(t) {
  return '<button role="checkbox" aria-checked="'+t.done+'" aria-label="'+esc(t.label)+'" class="check '+(t.done?'selected':'')+'" data-act="toggle" data-id="'+t.id+'">'+(t.done?icon('check'):'')+'</button>'
}
function taskRow(t,compact=false) {
  const f=t.f
  const short=({0:'Space',1:'摄影集',2:'阅读'})[f.id]
  const attr=short?' data-short="'+short+'"':''
  const label= f.kind==='daily'?'日记':f.kind==='projects'?f.name:'收件箱'
  return '<div class="task '+(t.done?'done':'')+'">'+check(t)+'<button class="task-title" title="查看来源 · '+esc(f.path)+'" data-act="'+(compact?'toggle':'file')+'" data-id="'+(compact?t.id:f.id)+'"><span class="ellipsis">'+esc(t.label)+'</span></button>'+(compact?'':'<button'+attr+' title="'+esc(f.path)+'" class="tag '+f.color+'" data-act="file" data-id="'+f.id+'">'+esc(label)+'</button>')+'</div>'
}
function project(f) {
  const n=summary(f), len=f.tasks.length
  return '<button class="project '+f.color+'" data-act="file" data-id="'+f.id+'"><span class="tile">'+icon(f.shape)+'</span><span class="prow"><span class="ptitle"><span class="ellipsis">'+esc(f.name)+'</span><small>'+n+' / '+len+'</small></span><span class="track"><span style="width:'+(len?100*n/len:0)+'%"></span></span></span></button>'
}
function head(symbol,name,more='',extra='') {
  return '<div class="card-head">'+icon(symbol)+'<h2>'+name+'</h2>'+extra+'<div class="fill"></div>'+more+'</div>'
}
function more(page){return '<button class="more" data-act="page" data-key="'+page+'">全部'+icon('right')+'</button>'}
function nav() {
  $('#nav').innerHTML=Object.keys(pages).slice(0,-1).map(k=>'<button class="navrow '+(current===k?'active':'')+'" data-act="page" data-key="'+k+'">'+icon(k==='home'?'grid':k)+pages[k]+(k==='tasks'?'<small>'+allTasks.filter(t=>!t.done).length+'</small>':'')+'</button>').join('')
  $('#pinned').innerHTML=[space,palette,books].map(f=>'<button class="navrow pin '+f.color+'" data-act="file" data-id="'+f.id+'">'+icon(f.shape)+'<span class="ellipsis">'+esc(f.name)+'</span></button>').join('')
  $('#vaultcount').textContent='示例库 · '+data.length+' 个文件'
  $('#breadcrumb').textContent=pages[current]
  document.title=pages[current]+' · Xiaomingxing Space'
}
function home() {
  const list=allTasks.filter(t=>t.scheduled)
  const done=list.filter(t=>t.done).length
  const hour=new Date().getHours()
  const greet=hour<5?'夜深了':hour<12?'早上好':hour<18?'下午好':'晚上好'
  const date=(today.getMonth()+1)+' 月 '+today.getDate()+' 日　星期'+'日一二三四五六'[today.getDay()]
  const meta='<div class="meta">'+icon('daily')+date+'<span class="midline"></span><button data-act="page" data-key="tasks">'+(list.length-done?'还有 <strong>'+(list.length-done)+'</strong> 项待办':'今日任务已完成')+'</button></div>'
  const progress='<div class="counter"><span style="--progress:'+done/list.length*360+'deg"></span>'+done+' / '+list.length+'</div>'
  const hero='<div class="hero"><div class="hero-copy"><h1>'+greet+'，小明星<svg class="rays" viewBox="0 0 31 31" fill="none" stroke="#ff8849" stroke-width="3.6" stroke-linecap="round"><path d="M4 12 7 3m6 15L24 7m-6 19 10-2"/></svg></h1>'+meta+'</div><img class="hero-art" src="./orbit.svg" alt=""></div>'
  const tasks='<section class="card">'+head('tasks','今日任务',titleButton('create-task','添加今日任务','plus'),progress)+'<div class="card-body">'+list.map(t=>taskRow(t)).join('')+'</div></section>'
  const files='<section class="card">'+head('recent','最近打开',more('vault'))+'<div class="card-body">'+recent.slice(0,3).map(f=>row(f)).join('')+'</div></section>'
  const memo='<section class="card note">'+head('edit','随手记',titleButton('expand','展开编辑','expand'))+'<div class="paper"><textarea id="draft" aria-label="随手记" placeholder="记下此刻的想法…" maxlength="4000">'+esc(draft)+'</textarea></div><div class="notefoot">'+icon('inbox')+'收件箱<div class="fill"></div><span class="checkhint">Ctrl + Enter</span><button data-act="save-note" class="primary">保存'+icon('corner')+'</button></div></section>'
  const projects='<section class="card">'+head('projects','进行中的项目',more('projects'))+'<div class="pile">'+data.filter(f=>f.kind==='projects').slice(0,3).map(project).join('')+'</div></section>'
  return hero+'<div class="dash"><div class="stack">'+tasks+files+'</div><div class="stack">'+memo+projects+'</div></div>'
}

function section() {
  let body='', tabs=[]
  const button='<button class="primary" data-act="create" data-key="'+(current==='vault'?'notes':current)+'">'+icon('plus')+(current==='daily'?'今日日记':'新建'+(types[current]||'笔记'))+'</button>'
  if(current==='tasks') {
    tabs=['全部','今天','未完成','已完成']
    const tasks=allTasks.filter(t=>filter==='全部'||(filter==='今天'?t.scheduled:filter==='已完成'?t.done:!t.done))
    body=tasks.map(t=>taskRow(t)).join('')
  } else if(current==='vault') {
    tabs=['全部',...new Set(data.map(f=>f.dir))]
    body=[...new Set([...recent,...data])].filter(f=>filter==='全部'||filter===f.dir).map(f=>row(f,true)).join('')
  } else {
    const list=data.filter(f=>f.kind===current)
    body=list.map(f=>current==='projects'?project(f):row(f,true)).join('')
  }
  const menu=tabs.map(t=>'<button class="'+(filter===t?'selected':'')+'" data-act="filter" data-key="'+t+'">'+t+'</button>').join('')
  const info=current==='vault'?'<div class="vault-info">'+icon('vault')+'<span>当前为示例库，刷新后还原。打开文件可查看并下载 Markdown 原文。</span></div>':''
  return '<div class="page-top"><h1>'+pages[current]+'</h1>'+button+'</div>'+info+'<section class="card list">'+(menu?'<div class="tabs">'+menu+'</div>':'')+(body||'<div class="empty">这里暂时没有内容</div>')+'</section>'
}
function render() {
  nav()
  $('#body').innerHTML=current==='home'?home():section()
}
function go(key) {
  current=key
  filter='全部'
  $('#shell').classList.remove('open')
  render()
  window.scrollTo(0,0)
}
function toast(msg) {
  const box=$('#toast')
  box.textContent=msg
  box.hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>box.hidden=true,2300)
}
function mdLines(f) {
  return markdown(f).split('\n').map(str=>{
    const cls=str.startsWith('- [')?'mdtask':str.startsWith('#')?'mdtitle':''
    return '<span class="'+cls+'">'+(esc(str)||' ')+'</span>'
  }).join('')
}
function fileView(f,tab='read',track=true) {
  if(track) {
    touch(f)
    render()
  }
  mode=tab
  opened=f
  const el=$('#sheet')
  const reader='<div class="document"><div class="typesig">'+icon(f.shape)+types[f.kind]+'</div><h1>'+esc(f.name)+'</h1>'+(f.url?'<p class="url">'+esc(f.url)+'</p>':'')+'<p>'+esc(f.content).replace(/^## (.+)$/gm,'<b>$1</b>')+'</p>'+(f.tasks.length?'<h2>下一步 <small>'+summary(f)+' / '+f.tasks.length+'</small></h2>'+f.tasks.map(t=>taskRow(t,true)).join(''):'')+'</div>'
  el.innerHTML='<div class="sheethead">'+icon('file')+'<span class="ellipsis">'+esc(f.path)+'</span><div class="fill"></div>'+titleButton('download','下载 Markdown 文件','download')+titleButton('close','关闭','close')+'</div><div class="sheetbody"><div class="switch"><button class="'+(mode==='read'?'selected':'')+'" data-act="read">阅读</button><button class="'+(mode==='md'?'selected':'')+'" data-act="md">'+icon('code')+'Markdown</button></div>'+(mode==='read'?reader:'<pre>'+mdLines(f)+'</pre>')+'</div><div class="sheetfoot">'+icon('vault')+'示例文件，刷新后还原<div class="fill"></div><button class="subbtn" data-act="download">'+icon('download')+'下载 .md</button></div>'
  if(!el.open)el.showModal()
}
function saveFile() {
  const a=document.createElement('a')
  const href=URL.createObjectURL(new Blob([markdown(opened)],{type:'text/markdown;charset=utf-8'}))
  a.href=href
  a.download=opened.name+'.md'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(href),2000)
}
const dialog=$('#popup')
function search() {
  dialog.innerHTML='<div class="dialogtitle">'+icon('search')+'<input aria-label="搜索文件和任务" id="query" placeholder="搜索文件、任务或内容…" autocomplete="off">'+titleButton('close','关闭','close')+'</div><div class="results"></div>'
  function list() {
    const q=$('#query').value.toLowerCase().trim()
    const found=q?data.filter(f=>(f.path+' '+markdown(f)).toLowerCase().includes(q)):recent
    $('.results').innerHTML='<div class="searchcaption">'+(q?'匹配文件 · '+found.length:'最近打开')+'</div>'+(found.map(f=>row(f,true)).join('')||'<div class="empty">没有找到匹配的文件</div>')
  }
  $('#query').oninput=list
  list()
  dialog.showModal()
  $('#query').focus()
}
function uniqueName(raw) {
  const title=raw.replace(/[\\/:*?"<>|#\[\]]/g,' ').replace(/\s+/g,' ').trim().slice(0,55)||'未命名'
  let name=title, n=1
  while(data.some(f=>f.name===name)) name=title+' '+(++n)
  return name
}
function memo() {
  if(!draft.trim()) {$('#draft')?.focus();return}
  const f=file('notes',uniqueName(draft.trim().split('\n')[0].slice(0,24)),'blue','file',draft.trim(),'刚刚','Inbox')
  draft=''
  touch(f)
  dialog.close()
  render()
  toast('已存入示例库 · '+f.path)
}
function create(k) {
  if(k==='daily') {fileView(log);return}
  const isTask=k==='tasks', isMemo=k==='memo', projectList=data.filter(f=>f.kind==='projects')
  const field=isTask?'<label>写入文件<select id="target">'+[log,...projectList].map(f=>'<option value="'+f.id+'">'+esc(f.path)+'</option>').join('')+'</select></label>':'<label>'+(isMemo?'存入收件箱':'内容')+'<textarea '+(isMemo?'required':'')+' maxlength="4000" id="longtext" placeholder="记下此刻的想法…">'+(isMemo?esc(draft):'')+'</textarea></label>'
  const name='<label>'+(isTask?'任务':'名称')+'<input autocomplete="off" id="shorttext" required maxlength="90" placeholder="'+(isTask?'接下来要做什么？':'输入名称')+'"></label>'
  const url=k==='bookmarks'?'<label>网址<input id="url" type="url" required placeholder="https://"></label>':''
  dialog.innerHTML='<div class="dialogtitle"><h2>'+(isMemo?'随手记':'新建'+types[k])+'</h2><div class="fill"></div>'+titleButton('close','关闭','close')+'</div><form>'+(isMemo?'':name)+url+field+'<footer><small>仅保存在示例库中</small><div class="fill"></div><button class="primary">'+(isTask?'添加到今天':'保存')+'</button></footer></form>'
  dialog.showModal()
  dialog.querySelector('input,textarea').focus()
  if(isMemo)$('#longtext').oninput=e=>{draft=e.target.value;$('#draft').value=draft}
  dialog.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    if(isMemo){memo();return}
    const value=$('#shorttext').value.trim()
    if(!value){$('#shorttext').focus();return}
    let f
    if(isTask) {
      f=data[Number($('#target').value)]
      task(f,value,false,true)
      filter='全部'
    } else {
      f=file(k,uniqueName(value),k==='projects'?'violet':'blue',k==='notes'?'file':k,$('#longtext').value,'刚刚',folder[k],$('#url')?.value||'')
    }
    touch(f)
    dialog.close()
    render()
    if(isTask)toast('已添加到 '+f.path)
    else fileView(f)
  }
}
$('#newmenu').innerHTML=['tasks','notes','projects','daily','bookmarks'].map(k=>'<button data-act="create" data-key="'+k+'">'+icon(k)+(k==='daily'?'今日日记':'新建'+types[k])+'</button>').join('')
$('#sheet').addEventListener('close',()=>{if(!$('#sheet').open)opened=null})
for(const el of [$('#sheet'),dialog]) el.addEventListener('click',e=>{
  const r=el.getBoundingClientRect()
  if(e.target===el && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))el.close()
})
document.addEventListener('input',e=>{if(e.target.id==='draft')draft=e.target.value})
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]')
  if(!e.target.closest('#new'))$('#newmenu').hidden=true
  if(!b)return
  const {act,id,key}=b.dataset
  switch(act){
    case 'page':go(key);break
    case 'home':case 'vault':go(act);break
    case 'sidebar':$('#shell').classList.toggle(matchMedia('(max-width:880px)').matches?'open':'closed');break
    case 'theme':$('#theme').innerHTML=icon(document.documentElement.classList.toggle('dark')?'sun':'moon');break
    case 'filter':filter=key;render();break
    case 'file':
      $('#shell').classList.remove('open')
      if(dialog.open)dialog.close()
      fileView(data[id])
      break
    case 'md':case 'read':fileView(opened,act,false);break
    case 'search':$('#shell').classList.remove('open');search();break
    case 'new':$('#newmenu').hidden=!$('#newmenu').hidden;break
    case 'create':create(key);break
    case 'create-task':create('tasks');break
    case 'expand':create('memo');break
    case 'save-note':memo();break
    case 'close':b.closest('dialog').close();break
    case 'download':saveFile();break
    case 'toggle':{
      const t=allTasks[id]
      t.done=!t.done
      touch(t.f)
      render()
      if(opened)fileView(opened,mode,false)
      const root=opened?$('#sheet'):$('#body')
      if(e.detail===0)root.querySelector('[data-act="toggle"][data-id="'+id+'"]')?.focus({preventScroll:true})
      break
    }
    case 'intro':intro();break
  }
})
document.addEventListener('keydown',e=>{
  if(!$('#splash').hidden) {
    if(['Escape',' ','Enter'].includes(e.key)){e.preventDefault();skip()}
    return
  }
  if(e.key==='Escape'){$('#newmenu').hidden=true;$('#shell').classList.remove('open')}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!opened&&!dialog.open){e.preventDefault();search()}
  if(e.key==='Enter'&&e.target.id==='query')$('.results .file-row')?.click()
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&['draft','longtext'].includes(e.target.id)){
    e.preventDefault()
    if(dialog.open)dialog.querySelector('form').requestSubmit()
    else memo()
  }
})

const splash=$('#splash'), wordmark=$('#wordmark'), planet=$('#planet')
wordmark.querySelector('strong').innerHTML=Array.from('Xiaomingxing').map(c=>'<span>'+c+'</span>').join('')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let animationSet=[], introClock
function skip() {
  clearTimeout(introClock)
  animationSet.forEach(a=>a.cancel())
  animationSet=[]
  splash.hidden=true
  $('#shell').inert=false
  $('#shell').classList.remove('starting')
}
function intro() {
  skip()
  $('#shell').inert=true
  splash.hidden=false
  if(reduced.matches){introClock=setTimeout(skip,550);return}
  $('#shell').classList.add('starting')
  const animate=(el,frames,duration,delay=0,easing='cubic-bezier(.24,.72,.23,1)')=>{
    const a=el.animate(frames,{duration,delay,easing,fill:'both'})
    animationSet.push(a)
  }
  const start=planet.getBoundingClientRect()
  const target=$('#destination').getBoundingClientRect()
  const mobile=target.width===0
  const x=target.left+target.width/2-start.left-start.width/2
  const y=target.top+target.height/2-start.top-start.height/2
  const end=mobile?'scale(.85)':'translate('+x+'px,'+y+'px) scale('+(target.width/start.width)+')'
  animate(planet,[{opacity:0,transform:'scale(.72)'},{opacity:1,transform:'scale(1.04)',offset:.68},{opacity:1,transform:'scale(1)'}],520)
  const orbit=Array.from({length:80},(_,i)=>{
    const a=-.9+i/79*Math.PI*2, v=-26*Math.PI/180
    const x=58*Math.cos(a),y=15*Math.sin(a)
    return {transform:'translate('+(x*Math.cos(v)-y*Math.sin(v)-36)+'px,'+(x*Math.sin(v)+y*Math.cos(v)+32)+'px)'}
  })
  orbit[0]=orbit[79]={transform:'translate(0,0)'}
  animate($('#satellite'),orbit,970,120,'cubic-bezier(.4,.1,.25,1)')
  animate($('#sparkle'),[{transform:'scale(.4) rotate(-24deg)'},{transform:'scale(1.16) rotate(4deg)',offset:.6},{transform:'scale(1)'}],580,210)
  wordmark.querySelectorAll('strong span').forEach((s,i)=>animate(s,[{opacity:0,transform:'translateY(12px)',filter:'blur(5px)'},{opacity:1,transform:'none',filter:'blur(0px)'}],360,290+i*28))
  animate(wordmark.querySelector('i'),[{clipPath:'inset(0 100% 0 0)',opacity:.4},{clipPath:'inset(0 -5% 0 0)',opacity:1}],540,640)
  introClock=setTimeout(()=>{
    animate(wordmark,[{opacity:1},{opacity:0,transform:'translateY(-10px)'}],240)
    animate(planet,[{transform:'scale(1)',opacity:1},{transform:end,opacity:mobile?0:1}],610,55,'cubic-bezier(.64,0,.25,1)')
    animate(splash,[{backgroundColor:'var(--splash)'},{backgroundColor:'transparent'}],440,130)
    animate($('#right'),[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],420,210)
    animate($('#side'),[{opacity:0},{opacity:1}],390,190)
    introClock=setTimeout(skip,680)
  },1320)
}
splash.addEventListener('click',skip)
render()
if(!reduced.matches&&!location.search.includes('skip'))intro()
