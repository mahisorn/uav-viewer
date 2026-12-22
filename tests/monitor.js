// Optional Chrome integration test. Serve fixtures inside Playwright only.
const {chromium}=require('../.test-sitl/ui/node_modules/playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs')
const {fmt,sample,attitude}=require('./analysis')
function logBytes(){
 const rows=[fmt(10,'ATT','QBcC','I,Roll,Yaw',16),fmt(11,'POS','QLLff','Lat,Lng,Alt,RelHomeAlt',27)]
 for(let i=0;i<=100;i++){
  const row=sample(11,i*100000,27)
  row.writeInt32LE(137000000+i*100,11)
  row.writeInt32LE(1000000000,15)
  row.writeFloatLE(120+i,19)
  row.writeFloatLE(i,23)
  rows.push(attitude(i*100000,i*20),row)
 }
 return Buffer.concat(rows)
}
async function test(){
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}})
  const errors=[],requests=[]
  context.setDefaultTimeout(7500)
  context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)))
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url())
   const path='static'+url.pathname
   if(url.origin!=='https://viewer.test'||!fs.existsSync(path)){
    requests.push(url.href)
    return route.abort()
   }
   if(path==='static/index.html'){
    const body=fs.readFileSync(path,'utf8').replace('<html lang','<html data-viewer-server lang')
    return route.fulfill({body,contentType:'text/html'})
   }
   return route.fulfill({path})
  })
  await context.addInitScript(()=>{
   window.EventSource=class{
    constructor(){window.receiver=this}
   }
  })
  const page=await context.newPage()
  await page.goto('https://viewer.test/index.html')
  const send=alt=>page.evaluate(alt=>{
   const data={armed:true,mode:'AUTO',lat:13.7,lon:100,alt,roll:4,pitch:3,heading:12,navRoll:5}
   window.receiver.onmessage({data:JSON.stringify({session:1,data,system:7,events:[]})})
  },alt)
  await send(40)
  await page.click('#analyze')
  await page.selectOption('#fields','Navigation')
  await page.waitForFunction(()=>document.querySelector('#channelRows').textContent.includes('Desired roll'))
  const open=async selector=>{
   const [p]=await Promise.all([page.waitForEvent('popup'),page.click(selector)])
   return p
  }
  const telemetry=await open('#popTelemetry'),accuracy=await open('#popAccuracy')
  const plots=await open('#popPlots'),display=await open('#popView')
  await send(62)
  await telemetry.waitForFunction(()=>document.querySelector('#alt').innerText==='62.0')
  await plots.click('#pause')
  await display.click('#two')
  assert(await accuracy.isVisible('#edit'))
  assert.match(await plots.innerText('.panelBar'),/System 7/)
  await display.close()
  await plots.click('.panelBar button')
  await accuracy.close()
  await telemetry.close()
  await page.waitForSelector('#map')
  await page.waitForSelector('#telemetry')
  assert.equal(await page.getAttribute('#pause','title'),'Resume plots')
  await page.click('#pause')
  await page.click('#accuracyBtn')
  await page.waitForSelector('#accuracy')
  console.log('PASS detached panels share telemetry, respond to controls and dock on close')
  const review=await open('#logLink')
  await review.waitForSelector('#browseLog')
  assert(await review.evaluate(()=>!window.receiver))
  const upload=buffer=>review.setInputFiles('#logFile',{name:'test.BIN',mimeType:'application/octet-stream',buffer})
  await upload(logBytes())
  await review.waitForSelector('#channelRows td')
  const seek=ms=>review.locator('#seek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},ms)
  await seek(7000)
  assert.equal(await review.innerText('#alt'),'70.0')
  assert.equal(await review.innerText('#roll'),'14.0°')
  await seek(1000)
  assert.equal(await review.innerText('#alt'),'10.0')
  await review.fill('#findField','RelHomeAlt')
  await review.selectOption('#addField','POS.RelHomeAlt')
  const box=await review.locator('#graph').boundingBox()
  await review.mouse.move(box.x+110,box.y+20)
  await review.mouse.down()
  await review.mouse.move(box.x+340,box.y+40)
  await review.mouse.up()
  await review.waitForSelector('#resetZoom:enabled')
  const [download]=await Promise.all([review.waitForEvent('download'),review.click('#saveData')])
  const csv=fs.readFileSync(await download.path(),'utf8')
  assert.match(csv,/POS.RelHomeAlt/)
  assert(!csv.includes('10.000000,'))
  await upload(Buffer.alloc(20))
  await review.waitForSelector('#cancelLog:visible')
  await review.click('#cancelLog')
  assert.equal(await review.innerText('#alt'),'10.0')
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('PASS isolated offline review, seek, field selection, zoom, CSV and invalid-file recovery')
 }finally{await browser.close()}
}
test().catch(err=>{console.error(err);process.exitCode=1})
