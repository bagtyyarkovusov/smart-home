// Run with an isolated new DB in success mode, then restart against the
// same DB with SMART_HOME_SIMULATOR_MODE=timeout and pass --timeout.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const api = 'http://127.0.0.1:8160/api'
const timeout = process.argv.includes('--timeout')

async function check() {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--enable-gpu']})
  const page = await browser.newPage({viewport:{width:1366,height:768}})
  const btn = name=>page.getByRole('button',{name,exact:true})
  page.setDefaultTimeout(30000)
  const capture = async name=>{
    if (process.env.HAVEN_SCREENSHOTS) await page.screenshot({path:path.join(process.env.HAVEN_SCREENSHOTS,name+'.png')})
  }
  async function expand(){
    const button=btn('Expand panel')
    await page.locator('.power-panel').or(button).first().waitFor()
    if (await button.isVisible()) await button.click()
  }
  async function ready(){
    await page.locator('.editor-save:enabled').waitFor()
    await page.locator('[data-floorplan-scene]').first().waitFor({state:'attached'})
  }
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  try {
    await page.request.post(api+'/session',{data:{password:process.env.SMART_HOME_PASSWORD}})
    const layout = api+'/layouts/week-13/pascal'
    const initial = await page.request.get(layout)
    assert.equal(initial.status(),timeout?200:404,'Use a fresh test database for placement and reuse it for timeout.')
    await page.goto('http://127.0.0.1:3160/')
    await btn('English').click()
    await ready()
    if (!timeout) {
      await page.locator('input[type=file]').first().setInputFiles(path.resolve(__dirname,'../../docs/contracts/week-13/layout.v1.json'))
      await page.locator('.device-list').getByText(/lamp-7/).waitFor()
      await btn('Furniture catalog').click()
      async function place(name,x,z) {
        await btn(name).focus()
        await page.keyboard.press('Enter')
        await page.locator('.catalog-coordinates input[name=x]').fill(String(x))
        await page.locator('.catalog-coordinates input[name=z]').fill(String(z))
        await btn('Place at coordinates').click()
      }
      await place('Wall AC',108,174)
      await page.locator('.device-list').getByText(/ac-1/).waitFor()
      await place('Smart curtain',220,320)
      await page.locator('.device-list').getByText(/shade-living/).waitFor()
      await btn('Save layout').click()
      await page.locator('.editor-save-status[data-state=saved]').waitFor()
      const doc=await (await page.request.get(layout)).json()
      assert.deepEqual(Object.values(doc.bindings).sort(),['ac-1','lamp-7','shade-living'])
      await page.reload()
      await ready()
      await page.locator('.device-list').getByText(/shade-living/).click()
      await expand()
      await page.locator('.power-panel select').selectOption('40')
      await page.locator('.device-list').getByText('40%',{exact:true}).waitFor()
      const invalid = await page.evaluate(async url=>{
        const r=await fetch(url,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({requestId:crypto.randomUUID(),capability:'targetTemperature',value:99})})
        return [r.status,(await r.json()).error.code]
      },api+'/devices/ac-1/commands')
      assert.deepEqual(invalid,[422,'invalid_command'])
    }
    await page.locator('.device-list').getByText(/ac-1/).click()
    await expand()
    if(timeout) await btn('Pause live updates').click()
    const post=page.waitForResponse(r=>r.request().method()==='POST' && r.url().endsWith('/ac-1/commands'))
    await page.locator('.power-panel').getByRole('button',{name:timeout?'Off':'On',exact:true}).click()
    const accepted=await (await post).json()
    if(timeout){
      await page.waitForTimeout(1400)
      await btn('Reconnect live updates').click()
      await page.locator('.power-panel').getByText('Command timed out').waitFor()
    }else{
      await page.locator('.power-panel').getByText('Command confirmed').waitFor()
    }
    const result=await (await page.request.get(api+'/devices/ac-1/commands/'+accepted.requestId)).json()
    assert.equal(result.status,timeout?'timed_out':'succeeded')
    assert.match(await page.locator('.device-list').innerText(),/On · Cool/)
    await capture(timeout?'ac-timeout':'ac-placed')
    assert.deepEqual(errors,[])
    console.log(timeout?'Confirmed On preserved through timeout and reconnect':'Saved AC and curtain, reopened, 40% opening, HTTP 422 for 99°C, confirmed AC On')
  }catch(e){
    console.log((await page.locator('body').innerText()).slice(0,1300))
    await capture('wall-error')
    throw e
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
