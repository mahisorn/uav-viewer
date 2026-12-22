// Move the actual panel, including its canvases and listeners. The dashboard
// remains the sole owner of telemetry, timers, plot buffers and route state.
const panels=new Map(),outside=new Map()
const $=id=>document.getElementById(id)||outside.get(id)
const reviewing=location.search==='?review'
function arrangePanels(){
 const side=panels.has('accuracy')||panels.has('telemetry')
 $('telemetry').hidden=accuracyOn&&!side
 $('accuracy').hidden=!accuracyOn&&!side
 $('back').hidden=side
 $('accuracyBtn').classList.toggle('active',accuracyOn)
 for(const id of ['view','plots','telemetry','accuracy']){
  $('dashboard').classList.toggle('out-'+id,panels.has(id))
 }
 $('windowBar').hidden=!panels.size&&!$('windowWarning').textContent
}
function updateWindows(){
 for(const win of panels.values()){
  if(win.child.closed){win.restore();continue}
  win.status.textContent=[$('status').textContent,$('vehicle').textContent].join(' · ')
  win.status.className=$('status').className
 }
}
function popPanel(id,title,width,height){
 const panel=$(id),child=window.open('','_blank','popup,width='+width+',height='+height)
 text('windowWarning',child?'':'Allow pop-ups for this page and try again.')
 if(!child)return arrangePanels()
 const doc=child.document
 doc.title=title+' · Vector'
 const css=doc.createElement('link')
 css.rel='stylesheet';css.href=new URL('style.css',location.href).href
 doc.head.append(css)
 doc.body.className=reviewing?'detached review':'detached'
 const bar=doc.createElement('div'),status=doc.createElement('span')
 const dock=doc.createElement('button'),recall=document.createElement('button')
 bar.className='panelBar'
 dock.textContent='Dock'
 recall.textContent='Dock '+title
 $('windowBar').append(recall)
 bar.append(status,dock)
 const anchor=document.createComment(id)
 panel.before(anchor)
 const elements=[panel,...panel.querySelectorAll('[id]')]
 const editor=id==='accuracy'?$('editor'):null
 if(editor){
  elements.push(editor,...editor.querySelectorAll('[id]'))
  doc.body.append(editor)
 }
 for(const el of elements)outside.set(el.id,el)
 doc.body.append(bar,panel)
 function restore(){
  if(panels.get(id)?.child!==child)return
  panels.delete(id)
  anchor.replaceWith(panel)
  if(editor){editor.close();document.body.append(editor)}
  for(const el of elements)outside.delete(el.id)
  recall.remove()
  if(id==='telemetry'&&!panels.has('accuracy')&&!run&&!drawing)accuracyOn=false
  if(id==='accuracy')accuracyOn=true
  arrangePanels()
 }
 dock.onclick=recall.onclick=()=>{restore();child.close()}
 child.addEventListener('pagehide',restore,{once:true})
 panels.set(id,{child,status,restore})
 // A background dashboard can lose its animation callbacks. Let visible
 // child windows drive the same rate-limited update when that happens.
 function refresh(){
  if(panels.get(id)?.child!==child)return
  if(document.hidden)refreshDashboard()
  child.requestAnimationFrame(refresh)
 }
 child.requestAnimationFrame(refresh)
 if(id==='telemetry'||id==='accuracy')accuracyOn=true
 arrangePanels()
 updateWindows()
}
function setupWindows(){
 $('popView').onclick=()=>popPanel('view','Display',1080,760)
 $('popTelemetry').onclick=()=>popPanel('telemetry','Telemetry',440,700)
 $('popAccuracy').onclick=()=>popPanel('accuracy','Accuracy',460,780)
 $('popPlots').onclick=()=>popPanel('plots','Plots',960,580)
 window.addEventListener?.('pagehide',()=>{
  for(const win of panels.values()){win.restore();win.child.close()}
 })
}
