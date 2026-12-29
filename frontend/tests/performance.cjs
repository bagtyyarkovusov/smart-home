// Rendering exercise only. Inject a 50-item sample into GET without replacing any save.
const { chromium } = require('playwright')
;(async()=>{
 const { sampleLayout } = await import('../pascal/app/dashboard/model.mjs')
 const doc=sampleLayout()
 const nodes=doc.scene.nodes
 const count=Object.values(nodes).filter(n=>n.type==='item').length
 const stool=Object.values(nodes).find(n=>n.asset?.id==='stool')
 for(let i=0;i<50-count;i++){
   const id='item_perf_'+i
   nodes[id]={...stool,id,position:[.5+i%8*1.1,0,1+Math.floor(i/8)*1.5]}
   nodes.level_demo.children.push(id)
 }
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--enable-gpu']})
 try {
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  const base='http://127.0.0.1:8160/api'
  if(process.env.SMART_HOME_PASSWORD) await page.request.post(base+'/session',{data:{password:process.env.SMART_HOME_PASSWORD}})
  await page.route('**/api/layouts/week-13/pascal',r=>r.request().method()==='GET'?r.fulfill({json:doc,headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:3160','Access-Control-Allow-Credentials':'true'}}):r.abort())
  const start=Date.now()
  await page.goto('http://127.0.0.1:3160/dashboard')
  await page.locator('.dash-grid canvas').waitFor()
  console.log('50 items · cold navigation to dashboard canvas',Date.now()-start,'ms')
  await page.waitForTimeout(3500)
  const report=await page.evaluate(async()=>{
    const gl=document.querySelector('.dash-grid canvas').getContext('webgl2')
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    const time=performance.now()
    let frames=0
    while(performance.now()-time<5000){ await new Promise(requestAnimationFrame); frames++ }
    return {gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),fps:frames*1000/(performance.now()-time)}
  })
  console.log(report)
 }finally{ await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1})
