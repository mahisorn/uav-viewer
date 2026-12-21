const {chromium}=require('../.test-sitl/ui/node_modules/playwright-core'), assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
 try{
 const page=await browser.newPage({viewport:{width:1390,height:910}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('requestfailed',r=>console.log('FAIL',r.url()))
 await page.goto('http://127.0.0.1:8080')
 await page.waitForFunction(()=>document.querySelector('#coords').innerText.includes('°'))
 const caption=s=>page.waitForFunction(t=>document.getElementById('caption').innerText.includes(t),s,{timeout:25000})
 await page.waitForFunction(()=>typeof origin==='object'&&origin&&Math.abs(origin.lat+35.363262)<.005&&Math.abs(origin.lon-149.165237)<.005,null,{timeout:5000})
 await page.selectOption('#layer','satellite')
 await caption('3D terrain')
 const relief=await page.evaluate(()=>{
  let lowest=Infinity,highest=-Infinity
  scene.traverseVisible(m=>{
   if(!m.material?.map || !m.geometry)return
   const p=m.geometry.attributes.position
   for(let i=0;i<p.count;i++){lowest=Math.min(lowest,p.getY(i));highest=Math.max(highest,p.getY(i))}
  })
  return highest-lowest
 })
 assert(relief>1)
 console.log('Visible terrain elevation range',relief.toFixed(1),'m')
 await page.screenshot({path:'.test-sitl/ui/refined.jpg'})
 await page.click('#two');await caption('North up · Satellite')
 await page.click('#accuracyBtn')
 await page.click('#draw')
 const box=await page.locator('#map').boundingBox()
 const x=box.x+box.width*.35,y=box.y+box.height*.43
 await page.mouse.click(x,y)
 const pt=await page.evaluate(()=>projection().project(route.at(-1)))
 const predicted=await page.evaluate(pt=>[map.clientWidth/2+(pt.x-center.x)*map.clientHeight/(distance*3),map.clientHeight/2+(pt.z-center.z)*map.clientHeight/(distance*3)],pt)
 assert(Math.hypot(predicted[0]+box.x-x,predicted[1]+box.y-y)<2)
 console.log('Map click and projected reference agree',predicted)
 await page.click('#draw')
 await page.selectOption('#layer','street');await caption('Streets')
 await page.screenshot({path:'.test-sitl/ui/street-fixed.jpg'})
 await page.click('#three');await caption('3D terrain')
 await page.selectOption('#layer','offline')
 await page.waitForFunction(()=>grid.visible)
 // Start cold so the preceding layer switches cannot mask the simulated outage.
 await page.evaluate(()=>geography.reset())
 await page.route('https://server.arcgisonline.com/**',r=>r.fulfill({status:503}))
 await page.selectOption('#layer','satellite')
 await caption('unavailable')
 assert(await page.evaluate(()=>grid.visible))
 assert.deepEqual(errors,[])
 console.log('PASS live layers, route, offline and network failure')
 }finally{await browser.close()}
})()
