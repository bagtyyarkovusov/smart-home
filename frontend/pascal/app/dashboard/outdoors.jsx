import {useEffect, useReducer, useState} from 'react'
import {DoorOpen, Droplets, Lightbulb, Sprout, Sun, Thermometer} from 'lucide-react'
import {newOutdoor, pumpMinutes, updateOutdoor} from './outdoor.mjs'
import './outdoors.css'

export function useOutdoor() {
  const [state, dispatch] = useReducer(updateOutdoor, null, newOutdoor)
  const [now, setNow] = useState(Date.now)
  const act = (type, options) => {
    const at = Date.now()
    setNow(at)
    dispatch({type, now:at, ...options})
  }
  useEffect(() => {
    if (!state.pumpUntil && !state.irrigationUntil) return
    const tick = () => {
      const at = Date.now()
      setNow(at)
      dispatch({type:'tick', now:at})
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [state.pumpUntil, state.irrigationUntil])
  return {state, act, now}
}

function remaining(until, now) {
  const seconds = Math.ceil(Math.max(0,until - now) / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0')
}

export function Outdoors({outdoor, language, renderPreview, hour}) {
  const {state, act, now} = outdoor
  const [view, setView] = useState('outdoor')
  const [night, setNight] = useState(false)
  const [sceneHour, setSceneHour] = useState(null)
  const [minutes, setMinutes] = useState(15)
  const say = (zh, en) => language === 'en' ? en : zh
  const scenes = {
    swim:say('午后游泳','Pool afternoon'),
    terrace:say('露台夜景','Terrace evening'),
    garden:say('花园浇灌','Water garden'),
  }
  const irrigating = state.irrigationUntil !== null
  const previewHour = night ? 21 : sceneHour ?? hour
  const reading = Math.round(18 + 7 * Math.max(0,Math.cos((previewHour - 15) * Math.PI / 12)) - (state.shade ? 2 : 0))
  return <div className="outdoors-page">
    <section className="outdoors-preview">
      <header><div>
        <h2>{say('庭院视图','Property view')}</h2>
        <p>{say('模拟设备 · 仅本次会话','Simulated devices in this browser session')}</p>
      </div>
        <div className="outdoors-actions" role="group" aria-label={say('相机视图','Camera view')}>
          <button aria-pressed={view==='outdoor'} onClick={()=>setView('outdoor')}>{say('后院','Backyard')}</button>
          <button aria-pressed={view==='gate'} onClick={()=>setView('gate')}>{say('入口','Entrance')}</button>
          <button aria-pressed={night} onClick={()=>setNight(!night)}>{say('夜景预览','Night preview')}</button>
        </div>
      </header>
      <div className="outdoors-canvas">{renderPreview(view,previewHour)}</div>
      <footer>
        <button aria-pressed={state.gate} onClick={()=>{act('gate');setView('gate')}}>
          <DoorOpen size={17} aria-hidden="true"/>{state.gate ? say('关闭人行门','Close pedestrian gate') : say('打开人行门','Open pedestrian gate')}
        </button>
      </footer>
    </section>
    <div className="outdoors-controls">
      <section>
        <h2>{say('泳池','Pool')}</h2>
        <div className="outdoors-actions">
          <button aria-pressed={state.poolLights} onClick={()=>act('poolLights')}>
            <Lightbulb size={16} aria-hidden="true"/>{say('水下灯','Pool lights')}
          </button>
          <button aria-pressed={state.pump} onClick={()=>act('pump')}>
            <Droplets size={16} aria-hidden="true"/>{say('循环泵','Pump')}
          </button>
        </div>
        <div className="outdoors-actions">
          <select value={minutes} aria-label={say('运行时长','Pump duration')} onChange={e=>setMinutes(Number(e.target.value))}>
            {pumpMinutes.map(value=><option key={value} value={value}>{value} {say('分钟','min')}</option>)}
          </select>
          <button onClick={()=>act('pumpTimer',{minutes})}>{say('定时运行','Start timer')}</button>
          {state.pumpUntil !== null && <output role="timer" aria-label={say('循环泵剩余时间','Pump time remaining')}>{remaining(state.pumpUntil,now)}</output>}
        </div>
      </section>
      <section>
        <h2>{say('露台','Patio')}</h2>
        <div className="outdoors-actions">
          <button aria-pressed={state.patioLights} onClick={()=>act('patioLights')}>
            <Lightbulb size={16} aria-hidden="true"/>{say('露台灯','Patio lights')}
          </button>
          <button aria-pressed={state.shade} onClick={()=>act('shade')}>
            <Sun size={16} aria-hidden="true"/>{say('展开遮阳布','Extend shade')}
          </button>
        </div>
        <dl className="outdoors-readings">
          <div><dt><Thermometer size={15} aria-hidden="true"/>{say('凉棚温度','Pergola air')}</dt><dd>{reading} °C</dd></div>
          <div><dt><Thermometer size={15} aria-hidden="true"/>{say('烧烤探针','BBQ probe')}</dt><dd>{state.probe ? 58 : 24} °C</dd></div>
        </dl>
        <button aria-pressed={state.probe} onClick={()=>act('probe')}>{say('模拟探针读数','Simulate probe reading')}</button>
      </section>
      <section>
        <h2>{say('花园','Garden')}</h2>
        <div className="outdoors-actions">
          <button aria-pressed={irrigating} onClick={()=>act('irrigation')}><Sprout size={16} aria-hidden="true"/>
            {irrigating?say('停止灌溉','Stop irrigation'):say('灌溉 5 分钟','Water for 5 min')}
          </button>
          {irrigating && <output role="timer" aria-label={say('灌溉剩余时间','Irrigation time remaining')}>{remaining(state.irrigationUntil,now)}</output>}
        </div>
      </section>
      <section>
        <h2>{say('庭院场景','Outdoor scenes')}</h2>
        <div className="outdoors-actions">
          {Object.entries(scenes).map(([scene,label])=><button key={scene} onClick={()=>{
            act('scene',{scene});setView('outdoor')
            if (scene==='terrace') setNight(true)
            if (scene==='swim') { setSceneHour(15);setNight(false) }
          }}>{label}</button>)}
        </div>
        {state.scene && <p role="status">{say('已运行 ','Ran ')}{scenes[state.scene]}</p>}
      </section>
    </div>
  </div>
}
