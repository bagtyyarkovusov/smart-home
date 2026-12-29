import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import HomeScene from './home-scene'
import Automation from './automation.jsx'
import {Maximize2, Minimize2, LogOut, Scan, Sun, PencilLine, Moon, House, DoorOpen, SlidersHorizontal} from 'lucide-react'
import { DeviceCard, describeDevice } from './device-card'
import { placedDevices } from './placement.mjs'
import { apiFetch, request } from '../client.mjs'
import { HavenBrand, HavenLanguage } from '../haven-brand'
import { copy } from './copy.mjs'
import { languageKey, localizedName, savedLanguage, setDocumentLanguage } from '../language.mjs'
import { FurnitureSymbol, PlanDevice, PlanFinishes, PlanLight, PlanWall } from './plan-art'
import { furnitureName } from '../furniture-labels.mjs'
import { api, useDevices } from '../use-devices'
import { deviceId } from '../scene.mjs'
import { lightAt, planGeometry, sampleLayout, rooms } from './model.mjs'
import './dashboard.css'

const layoutUrl = `${api}/api/layouts/week-13/pascal`
const linkLabels = { connected: '后端已连接', connecting: '连接中', disconnected: '连接已断开', paused: '已暂停' }
function timeOfDay() {
  const now = new Date()
  return now.getHours() + now.getMinutes() / 60
}

function timeLabel(hour) {
  const minutes = Math.round(hour * 60) % 1440
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

function Plan({ plan, mode, room, selectRoom, lampOn, bindings, controls, hour, fullWalls, motion, language, t, showLabels }) {
  const { x, z, w, d } = plan
  if (mode === '3D') return <HomeScene {...{ plan, room, selectRoom, lampOn, bindings, controls, hour, fullWalls, motion, language, t, showLabels }} />
  const { sun, angle } = lightAt(hour)
  return <svg viewBox={`${x - .48} ${z - .48} ${w + .96} ${d + .96}`} aria-label={t("家具布置户型图")}>
    <PlanFinishes />
    <defs><filter id="plan-furniture-shadow" x="-30%" y="-25%" width="160%" height="155%">
      <feDropShadow dx={Math.cos(angle) * .15} dy=".10" stdDeviation=".039" floodColor="#47372c" floodOpacity={.20 + sun * .16} />
    </filter></defs>
    {plan.rooms.map((r) => <g key={r.id} role="button" tabIndex="0" aria-label={localizedName(r, language)}
      onClick={() => selectRoom(r.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectRoom(r.id) } }}>
      <rect x={r.x} y={r.z} width={r.w} height={r.d} fill={['kitchen', 'bath'].includes(r.id) ? 'url(#plan-tile)' : 'url(#plan-wood)'} />
      {r.id === room && <rect x={r.x + .075} y={r.z + .075} width={Math.max(0, r.w - .15)} height={Math.max(0, r.d - .15)} fill="#a4abfc" fillOpacity=".22" stroke="#4748c4" strokeWidth=".03" />}

    </g>)}
    <PlanLight {...{ plan, hour, controls }} />
    <g filter="url(#plan-furniture-shadow)">
    {[...plan.items].sort((a, b) => Number(b.asset.id === 'rug') - Number(a.asset.id === 'rug')).map(({ id, asset, position, rotation, scale }) => {
      const [ix, , iz] = position
      const lamp = bindings[id] === deviceId
      return <g key={id} pointerEvents="none" transform={`translate(${ix} ${iz}) rotate(${-rotation[1] * 180 / Math.PI}) scale(${scale?.[0] ?? 1} ${scale?.[2] ?? 1})`}>
        <title>{lamp ? `${language === 'en' ? 'Floor lamp' : '落地灯'} · ${t(lampOn ? '开启' : '关闭')}` : furnitureName(asset, language)}</title>
        <FurnitureSymbol {...{ asset, lamp, lampOn }} />
      </g>
    })}
    </g>
    {plan.walls.map((wall) => <PlanWall key={wall.id} wall={wall} openings={plan.openingsByWall.get(wall.id)} t={t} />)}
    {plan.rooms.map(r => <text key={r.id} pointerEvents="none" x={r.x+r.w/2} y={r.z+r.d*.69}
      paintOrder="stroke" stroke="#fffaf4" strokeWidth=".11" fontWeight="700" fontSize=".24" textAnchor="middle"
      fill="#26304a">{localizedName(r, language)}</text>)}
    {controls.map((control) => <PlanDevice key={control.id} control={control} language={language} />)}
  </svg>
}

const sceneIcons = { Home:House, Away:DoorOpen, Sleep:Moon }

function useHouse() {
  const [home,setHome] = useState(null)
  const [offline,setOffline] = useState(false)
  const last = useRef(0)
  const refresh = useCallback(async () => {
    const seq = ++last.current
    try {
      const data = await request('/api/home')
      if (seq === last.current) { setHome(data); setOffline(false) }
    } catch { if (seq === last.current) setOffline(true) }
  },[])
  useEffect(() => {
    let stopped = false, timer
    async function poll() {
      await refresh()
      if (!stopped) timer = setTimeout(poll,2000)
    }
    poll()
    return () => { stopped=true; clearTimeout(timer) }
  },[refresh])
  return {home,refresh,offline}
}

export default function Dashboard() {
  const [language, setLanguage] = useState(savedLanguage)
  const t = (zh) => language === 'en' ? copy[zh] || zh : zh
  const say = (zh, en) => language === 'en' ? en : zh
  const describe = entry => localizedName(entry, language)
  const tabs = {overview:t('总览'), devices:say('设备管理','Devices'), scenes:say('房间场景','Room scenes'),
    climate:say('温湿度调控','Climate control'),activity:t('运行日志')}
  const [tab, setTab] = useState('overview')
  const [sample] = useState(sampleLayout)
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [layoutError,setLayoutError] = useState(false)
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  const [room,setRoom] = useState('')
  const [selected,setSelected] = useState('')
  const [search,setSearch] = useState('')
  const [category,setCategory] = useState('')
  const [mode,setMode] = useState('3D')
  const [zoom,setZoom] = useState(100)
  const [full,setFull] = useState(false)
  const [fit,setFit] = useState(0)
  const [lighting,setLighting] = useState(false)
  const [hour,setHour] = useState(14)
  const [liveTime,setLiveTime] = useState(false)
  const [fullWalls,setFullWalls] = useState(false)
  const [showLabels,setShowLabels] = useState(false)
  const [motion,setMotion] = useState(true)
  const [runId,setRunId] = useState(null)
  const [starting,setStarting] = useState(false)
  const live = useDevices()
  const {home,refresh,offline} = useHouse()
  const doc = saved || sample
  const plan = useMemo(()=>planGeometry(doc),[doc])
  const placed = placedDevices(doc,plan,home?.devices)
  const filterRooms = plan.sample ? plan.rooms : rooms.filter(room=>placed.some(d=>d.room===room.id))
  const roomName = id => describe(filterRooms.find(r=>r.id===id) || plan.rooms[0])
  const devices = placed.map(d=>describeDevice({...d,name:describe(d)}, live, home?.devices[d.id],language))
  const run = home?.runs?.[0]?.status === 'pending' ? home.runs[0] : home?.runs?.find(r=>r.id===runId)
  const unavailable = loading || layoutError || offline || !home

  useEffect(()=>{
    setDocumentLanguage(language)
    try { localStorage.setItem(languageKey,language) }
    catch { setError(say('无法保存界面语言','Language preference could not be stored')) }
  },[language])
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await apiFetch(layoutUrl)
      if (!response.ok && response.status !== 404) throw new Error()
      const data = response.ok ? await response.json() : null
      if (data && (!data.scene?.nodes || !data.bindings || data.version !== 1)) throw new Error()
      setSaved(data)
      setLayoutError(false)
    } catch { setLayoutError(true) }
    finally { setLoading(false) }
  },[])
  useEffect(()=>{load()},[load])
  useEffect(()=>{
    if (!liveTime) return
    const update = () => setHour(timeOfDay())
    update()
    const timer = setInterval(update,15000)
    return () => clearInterval(timer)
  },[liveTime])
  useEffect(()=>{
    const pref = matchMedia('(prefers-reduced-motion: reduce)')
    const update = ()=>setMotion(!pref.matches)
    const escape = e=>{ if(e.key==='Escape') setFull(false) }
    update()
    pref.addEventListener('change',update)
    window.addEventListener('keydown',escape)
    return ()=>{pref.removeEventListener('change',update);window.removeEventListener('keydown',escape)}
  },[])
  function navigate(next,id='') {
    setTab(next);setSelected(id);setSearch('');setCategory('');setError('')
    window.scrollTo(0,0)
  }
  async function openEditor() {
    setSaving(true)
    try {
      if (!saved) {
        const response = await apiFetch(layoutUrl,{method:'PUT',headers:{'Content-Type':'application/json','If-None-Match':'*'},body:JSON.stringify(sample)})
        if (!response.ok && response.status!==412) throw new Error()
      }
      window.location.assign('/')
    } catch {setError(say('保存示例失败，请重试。','Could not save the sample. Try again.'));setSaving(false)}
  }
  async function runScene(scene) {
    setStarting(true);setError('')
    try {
      const result = await request('/api/scenes/'+scene.id+'/run',{method:'POST',body:{deviceIds:devices.map(d=>d.id)}})
      setRunId(result.id)
      await refresh()
      return result
    } finally { setStarting(false) }
  }
  const send = (id,key,value) => live.device(id).request(key,value)
  function selectRoom(id) {setRoom(plan.sample ? id : '');setSelected('')}
  function focusDevice(device) {
    setFull(false);setRoom(device.room);setSelected(device.id)
    requestAnimationFrame(()=>{
      const item = document.getElementById('device-'+device.id)
      item?.focus({preventScroll:true})
      item?.scrollIntoView({block:'nearest'})
    })
  }
  const controls = devices.map(d=>({...d,label:room===d.room||selected===d.id,
    select:()=>focusDevice(d),status:[d.status,d.result].filter(Boolean).join(' · ')}))
  const filters = <select aria-label={t('按房间筛选')} value={room} onChange={e=>{setRoom(e.target.value);setSelected('')}}>
    <option value="">{t('全屋')}</option>{filterRooms.map(r=><option key={r.id} value={r.id}>{describe(r)}</option>)}
  </select>
  const visible = devices.filter(d=>(!room||room===d.room) && (!category||d.type===category) &&
    (d.name+' '+roomName(d.room)+' '+d.id).toLowerCase().includes(search.trim().toLowerCase()))
  const cards = visible.map(d=><DeviceCard key={d.id} device={d} roomName={roomName(d.room)}
    history={id=>navigate('activity',id)} send={send} selected={selected===d.id}/>)
  const stats = Object.values(home?.climate || {}).filter(c=>!c.offline)
  const mean = key=>Math.round(stats.reduce((sum,c)=>sum+c[key],0)/stats.length*10)/10
  const status = {pending:say('执行中','Running'),failed:say('执行失败','Failed'),succeeded:say('已完成','Completed'),
    partial:say('部分完成','Partially applied'),skipped:say('已跳过','Skipped')}
  const scenes = home?.scenes || []
  const typeNames = {Light:'照明',Appliance:'环境设备',Climate:'空调',Curtains:'窗帘',TV:'电视',Sensor:'传感器',Vacuum:'扫地机器人',Hood:'油烟机',Outlet:'插座',Router:'路由器'}
  return <main className="dashboard">
    <header className="haven-header dash-header">
      <HavenBrand language={language}/>
      <nav aria-label={t('控制台导航')}>{Object.entries(tabs).map(([id,name])=>
        <button key={id} aria-current={tab===id?'page':undefined} onClick={()=>navigate(id)}>{name}</button>)}</nav>
      <div className="dash-header-controls">
        <span className="haven-connection" data-connected={live.link==='connected'}>{t(linkLabels[live.link])}</span>
        <HavenLanguage language={language} onChange={setLanguage}/>
        <button title={say('退出登录','Sign out')} aria-label={say('退出登录','Sign out')} onClick={async()=>{
          try { await request('/api/session',{method:'DELETE'}); location.reload() }
          catch(e) { setError(e.message) }
        }}><LogOut size={18}/></button>
      </div>
    </header>
    <div className="dash-content">
      <section className="dash-hero">
        <h1>{tab==='overview'?t('住宅控制台'):tabs[tab]}</h1>
        {tab==='overview' && <div className="dash-meta">
          <span>{say('模拟住宅','Simulated home')}</span>
          {stats.length>0 && <span>{say('室内平均','Indoor average')} · {mean('temperature')} °C · {mean('humidity')}%</span>}
        </div>}
        <button className="dash-primary" disabled={saving||loading||layoutError} onClick={openEditor}>
          <PencilLine size={16}/>{say('编辑户型','Edit floor plan')}
        </button>
      </section>
      {(offline||layoutError||error) && <div role="alert" className="dash-notice">{error||say('数据暂不可用，请重新加载。','Home data unavailable. Reload to continue.')}
        <button onClick={()=>{setError('');refresh();load()}}>{say('重试','Retry')}</button></div>}
      {unavailable ? <p role="status">{!offline&&!layoutError && t('正在加载户型')}</p> : tab==='overview' ? <>
        <section className="dash-scenes" aria-label={t('场景')}>
          {scenes.filter(s=>!s.room).map(s=>{
            const Icon=sceneIcons[s.id]||SlidersHorizontal
            return <button key={s.id} disabled={starting || run?.status==='pending'||!devices.length}
              onClick={()=>runScene(s).catch(e=>setError(e.message))}><Icon size={16}/>{describe(s)}</button>
          })}
          <button onClick={()=>navigate('scenes')}>{say('房间预设','Room presets')} →</button>
          {run && <span role="status" data-result={run.status}>{describe(run)} · {status[run.status]}
            {run.actions.some(a=>a.status==='timed_out') && ' · '+t('命令超时')}</span>}
        </section>
        <div className="dash-grid">
          <section className="dash-panel dash-plan" data-full={full}>
            <header><div><h2>{room && room!=='hall' && mode==='3D' && plan.sample ? roomName(room) : t('户型图')}</h2><small>{saved?t('已保存的户型'):t('示例户型')}</small></div>
              <div className="dash-tools">
                {['2D','3D'].map(view=><button key={view} aria-pressed={mode===view} onClick={()=>setMode(view)}>{view}</button>)}
                {mode==='3D'?<>
                  <button aria-pressed={fullWalls} onClick={()=>setFullWalls(!fullWalls)}>{t(fullWalls?'完整墙体':'剖切墙体')}</button>
                  <button aria-pressed={showLabels} onClick={()=>setShowLabels(!showLabels)}>{say(plan.sample && (!room || room==='hall') ? '房间标签' : '设备标签','Labels')}</button>
                </>:<>
                  <button disabled={zoom<=75} aria-label={t('缩小')} onClick={()=>setZoom(zoom-25)}>−</button>
                  <button onClick={()=>setZoom(100)}>{zoom}%</button>
                  <button disabled={zoom>=200} aria-label={t('放大')} onClick={()=>setZoom(zoom+25)}>+</button>
                </>}
                <button aria-expanded={lighting} onClick={()=>setLighting(!lighting)}><Sun size={16}/>{timeLabel(hour)}</button>
                <button aria-label={say('适配视图','Fit view')} onClick={()=>{setFit(fit+1);setZoom(100);selectRoom('')}}><Scan size={17}/></button>
                <button aria-label={say('全屏','Fullscreen')} aria-pressed={full} onClick={()=>setFull(!full)}>{full?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
              </div>
            </header>
            {lighting && <div className="dash-daylight">
              <label>{t('光影时间')}<input type="range" min="0" max="23.75" step=".25" value={hour} disabled={liveTime} onChange={e=>setHour(+e.target.value)}/></label>
              {[14,21].map(h=><button key={h} onClick={()=>{setLiveTime(false);setHour(h)}}>{t(h===14?'白天':'夜晚')}</button>)}
              <label><input type="checkbox" checked={liveTime} onChange={e=>setLiveTime(e.target.checked)}/> {t('跟随系统时间')}</label>
            </div>}
            <div className={'dash-map dash-map-'+mode}><div style={mode==='2D'?{width:zoom+'%',height:zoom+'%'}:undefined}>
              <Plan key={fit} {...{plan,mode,room,selectRoom,controls,hour,fullWalls,motion,language,t,showLabels}}
                lampOn={controls.find(d=>d.id===deviceId)?.active} bindings={doc.bindings}/>
            </div></div>
            <footer>{plan.sample ? <div className="room-strip" role="group" aria-label={say('房间视图','Room views')}>
              <button aria-pressed={!room} onClick={()=>selectRoom('')}>{t('全屋')}</button>
              {plan.rooms.filter(r=>r.id!=='hall').map(r=>
                <button key={r.id} aria-pressed={room===r.id} onClick={()=>selectRoom(r.id)}>{describe(r)}</button>)}
            </div> : mode==='2D'?t('点击房间筛选设备，点击设备标记定位控制项。'):say('拖动旋转，滚动缩放。','Drag to orbit, scroll to zoom.')}</footer>
          </section>
          <section className="dash-panel dash-list"><header><h2>{t('房间设备')} · {visible.length}</h2>{filters}</header>
            <div>{cards.length?cards:<p>{say('此处暂无设备','No devices here')}</p>}</div>
          </section>
        </div>
      </> : tab==='devices' ? <section className="dash-panel">
        <header><input type="search" aria-label={say('搜索设备','Search devices')} value={search} placeholder={say('搜索设备或房间','Search devices or rooms')} onChange={e=>setSearch(e.target.value)}/>
          {filters}<select aria-label={say('类别','Category')} value={category} onChange={e=>setCategory(e.target.value)}>
            <option value="">{say('所有类别','All categories')}</option>
            {[...new Set(devices.map(d=>d.type))].map(type=><option key={type} value={type}>{say(typeNames[type]||type,type)}</option>)}
          </select>
          <button onClick={()=>{selectRoom('');setSearch('');setCategory('')}}>{say('重置','Reset')}</button>
        </header>
        <div className="device-directory">{cards.length?cards:<p>{say('没有匹配设备','No matching devices')}</p>}</div>
      </section> : <Automation key={tab} {...{tab,language,room,home,refresh,devices,runScene,run,send,live}} selectedDevice={selected}/>}
    </div>
  </main>
}
