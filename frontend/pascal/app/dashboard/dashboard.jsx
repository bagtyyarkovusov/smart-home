import {visiblePreset} from './automation.mjs'
import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import HomeScene from './home-scene'
import {Music, speakerRooms} from './music'
import Automation from './automation.jsx'
import {Maximize2, Minimize2, LogOut, Box, Scan, Sun, PencilLine, Moon, House, DoorOpen, SlidersHorizontal} from 'lucide-react'
import { DeviceCard, describeDevice } from './device-card'
import { placedDevices } from './placement.mjs'
import { apiFetch, request } from '../client.mjs'
import { HavenBrand, HavenLanguage } from '../haven-brand'
import { copy } from './copy.mjs'
import { languageKey, localizedName, savedLanguage, setDocumentLanguage } from '../language.mjs'
import { FurnitureSymbol, PlanBalcony, PlanDevice, PlanFinishes, PlanLight, PlanWall } from './plan-art'
import { furnitureName } from '../furniture-labels.mjs'
import { api, useDevices } from '../use-devices'
import { deviceId } from '../scene.mjs'
import { balcony } from './balcony.mjs'
import { lightAt, rooms } from './model.mjs'
import {useAccount} from '../session'
import {EnergyPage, useEnergy} from './energy'
import {Household} from './household'
import {RoomPresets} from './presets'
import {SecurityBanner, SecurityPage, useSecurityDrill} from './security'
import {Outdoors, useOutdoor} from './outdoors'
import {measurements} from './layers.mjs'
import {villaLayout, floorPlans, utilityRoom} from './villa.mjs'
import {LayoutDashboard, Boxes, Sparkles, Thermometer, Zap, CarFront, History, Users, BatteryMedium,
  Droplets, Sofa, CookingPot, BedDouble, Bath, Monitor, DoorClosed, Utensils, Shirt, ShieldCheck, Shield, TreeDeciduous, UserRound, Layers, ChevronRight, Headphones} from 'lucide-react'
import './dashboard.css'
import './estate.css'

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

function Plan(props) {
  const {plan,mode,room,selectRoom,bindings,controls:all,lampOn,hour,language,t,metrics}=props
  const { x, z, w, d } = plan
  if (mode === '3D') return <HomeScene {...props}/>
  const controls=all.filter(c=>c.level===plan.level)
  const { sun, angle } = lightAt(hour)
  return <svg viewBox={`${x - .48} ${z - .48} ${w + .96} ${d + .96}`} aria-label={t("家具布置户型图")}>
    <PlanFinishes />
    <defs><filter id="plan-furniture-shadow" x="-30%" y="-25%" width="160%" height="155%">
      <feDropShadow dx={Math.cos(angle) * .15} dy=".10" stdDeviation=".039" floodColor="#47372c" floodOpacity={.20 + sun * .16} />
    </filter></defs>
    {plan.levelId && <g stroke="#495978" strokeWidth=".02">
      <rect x="8.01" y=".03" width="3.34" height="1.5" fill="#eee2ce"/>
      {Array.from({length:16},(_,i)=><path key={i} d={`M${8.13+i*.204} .09v1.38`}/>)}
      <path d="M11 .8H8.5l.26 -.22m-.26 .22 .26 .22" fill="none" strokeWidth=".05"/>
    </g>}
    {plan.rooms.map((r) => <g key={r.id} role="button" tabIndex="0" aria-label={localizedName(r, language)}
      onClick={() => selectRoom(r.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectRoom(r.id) } }}>
      <rect x={r.x} y={r.z} width={r.w} height={r.d} fill={metrics[r.id]?.color || (['kitchen', 'bath', balcony.id].includes(r.id) ? 'url(#plan-tile)' : 'url(#plan-wood)')} />
      {r.id === room && <rect x={r.x + .075} y={r.z + .075} width={Math.max(0, r.w - .15)} height={Math.max(0, r.d - .15)} fill="#efb991" fillOpacity=".24" stroke="#8c5534" strokeWidth=".03" />}

    </g>)}
    <PlanLight {...{ plan, hour, controls }} />
    {plan.rooms.some(({id})=>id===balcony.id) &&
      <PlanBalcony plan={plan} lit={controls.find(({id})=>id==='balcony-light')?.active}/>}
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
    {plan.rooms.filter(r=>!utilityRoom(r.id)).map(r => <text key={r.id} pointerEvents="none" x={r.x+r.w/2} y={r.z+r.d*.69}
      paintOrder="stroke" stroke="#fffaf4" strokeWidth=".11" fontWeight="700" fontSize=".24" textAnchor="middle"
      fill="#26304a">{localizedName(r, language)} {metrics[r.id]?.value}</text>)}
    {controls.map((control) => <PlanDevice key={control.id} control={control} language={language} />)}
  </svg>
}

const navIcons={overview:LayoutDashboard,devices:Boxes,scenes:Sparkles,climate:Thermometer,
  energy:Zap,garage:CarFront,music:Headphones,outdoors:TreeDeciduous,security:Shield,activity:History,household:Users}
const roomIcons={living:Sofa,kitchen:CookingPot,bath:Bath,ensuite:Bath,bedroom:BedDouble,guest:BedDouble,
  study:Monitor,foyer:DoorClosed,dining:Utensils,wardrobe:Shirt,laundry:Shirt,suite:BedDouble}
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
  const {username,role}=useAccount()
  const admin=role==='admin'
  const security=useSecurityDrill()
  const outdoor=useOutdoor()
  const energy=useEnergy()
  const data=energy.data
  const [view,setView]=useState('exterior')
  const [layer,setLayer]=useState('')
  const tabs = {overview:t('总览'), devices:say('设备管理','Devices'), scenes:say('房间场景','Room scenes'),
    climate:say('温湿度调控','Climate control'),energy:say('家庭能源','Energy'),garage:say('车库','Garage'),music:say('音乐','Music'),
    outdoors:say('庭院','Outdoors'),security:say('安防演练','Security drill'),
    ...(admin?{activity:t('运行日志'),household:say('用户与系统','Household')}: {})}
  const [audioZone,setAudioZone] = useState('living')
  const [tab, setTab] = useState('overview')
  const [sample] = useState(villaLayout)
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [layoutError,setLayoutError] = useState(false)
  const [error,setError] = useState('')
  const [saving,setSaving] = useState(false)
  const [room,setRoom] = useState('living')
  const [selected,setSelected] = useState('')
  const [search,setSearch] = useState('')
  const [category,setCategory] = useState('')
  const [mode,setMode] = useState('3D')
  const [zoom,setZoom] = useState(100)
  const [full,setFull] = useState(false)
  const [fit,setFit] = useState(0)
  const [lighting,setLighting] = useState(false)
  const [previewHour,setHour] = useState(19.7)
  const hour=previewHour ?? data?.hour ?? 12
  const [liveTime,setLiveTime] = useState(false)
  const [fullWalls,setFullWalls] = useState(false)
  const [showLabels,setShowLabels] = useState(false)
  const [motion,setMotion] = useState(true)
  const [runId,setRunId] = useState(null)
  const [starting,setStarting] = useState(false)
  const live = useDevices()
  const {home,refresh,offline} = useHouse()
  const doc = saved || sample
  const plans=useMemo(()=>floorPlans(doc),[doc])
  const villa=plans.length===2
  const currentView=villa ? view : 'ground'
  const plan=plans[Number(currentView==='upper')]
  const placed=plans.flatMap(floor=>placedDevices(doc,floor,home?.devices).map(d=>({...d,level:floor.level})))
  const filterRooms=plan.sample ? plans.flatMap(f=>f.rooms.filter(r=>!utilityRoom(r.id))) : rooms.filter(r=>placed.some(d=>d.room===r.id))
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
    if(next==='energy'){setLiveTime(false);setHour(null)}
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
      if (['Home','Away','Evening','Sleep','Movie'].includes(scene.id)) {
        window.dispatchEvent(new CustomEvent('haven:scene',{detail:scene.id}))
      }
      await refresh()
      return result
    } finally { setStarting(false) }
  }
  const send = (id,key,value) => live.device(id).request(key,value)
  function selectRoom(id) {
    const target=plans.find(f=>f.rooms.some(r=>r.id===id))
    if(layer==='solar')setLayer('')
    setRoom(utilityRoom(id)?'':id);setSelected('')
    if(id && villa) setView(target?.level?'upper':'ground')
    if(!id && mode==='3D') {setView('exterior');setLayer('')}
  }
  function changeView(next) {
    setRoom('');setSelected('');setZoom(100)
    if(next!=='exterior' && layer==='solar')setLayer('')
    if(next==='2D') {
      setMode('2D')
      if(view!=='upper') setView('ground')
    } else {
      setMode('3D');setView(next)
    }
    if(next==='exterior') setLayer('')
  }
  function focusDevice(device) {
    setFull(false);selectRoom(device.room);setSelected(device.id)
    requestAnimationFrame(()=>{
      const item = document.getElementById('device-'+device.id)
      item?.focus({preventScroll:true})
      item?.scrollIntoView({block:'nearest'})
    })
  }
  const controls = devices.map(d=>({...d,label:room===(d.physicalRoom||d.room)||selected===d.id,
    select:()=>focusDevice(d),status:[d.status,d.result].filter(Boolean).join(' · ')}))
  const selectedRoom=filterRooms.some(r=>r.id===room)?room:''
  const filters = <select aria-label={t('按房间筛选')} value={selectedRoom} onChange={e=>selectRoom(e.target.value)}>
    <option value="">{t('全屋')}</option>{filterRooms.map(r=><option key={r.id} value={r.id}>{describe(r)}</option>)}
  </select>
  const visible = devices.filter(d=>(!selectedRoom||selectedRoom===d.room) && (!category||d.type===category) &&
    (d.name+' '+roomName(d.room)+' '+d.id).toLowerCase().includes(search.trim().toLowerCase()))
  const cards = visible.map(d=><DeviceCard key={d.id} device={d} roomName={roomName(d.room)}
    history={admin?id=>navigate('activity',id):null} send={send} selected={selected===d.id}/>)
  const stats = Object.values(home?.climate || {}).filter(c=>!c.offline)
  const mean = key=>Math.round(stats.reduce((sum,c)=>sum+c[key],0)/stats.length*10)/10
  const status = {pending:say('执行中','Running'),failed:say('执行失败','Failed'),succeeded:say('已完成','Completed'),
    partial:say('部分完成','Partially applied'),skipped:say('已跳过','Skipped')}
  const scenes = home?.scenes || []
  const typeNames = {Light:'照明',Appliance:'环境设备',Climate:'空调',Curtains:'窗帘',TV:'电视',Sensor:'传感器',Vacuum:'扫地机器人',Hood:'油烟机',Outlet:'插座',Router:'路由器'}
  const metrics=measurements(layer,filterRooms,devices,home?.climate,data,language==='en')
  const exterior=currentView==='exterior' && mode==='3D'
  const onGarage=()=>{setFull(false);navigate('garage')}
  const viewOptions=villa ? {exterior:say('外观','Exterior'),ground:say('一楼','Ground'),upper:say('二楼','Upper'),split:say('分层','Exploded'),'2D':'2D'} : {'3D':'3D','2D':'2D'}
  const layers={'':say('标准视图','Standard'),temperature:say('温度','Temperature'),humidity:say('湿度','Humidity'),
    lights:say('照明','Lighting'),power:say('实时用电','Power'),presence:say('人员感应','Presence'),
    security:say('传感器与安全','Security'),...(villa?{solar:say('光伏','Solar')}: {})}
  const modelProps={plan,plans,room,selectRoom,bindings:doc.bindings,controls,mode,hour,fullWalls,motion,
    language,t,showLabels,view:currentView,metrics,energy:data,outdoor:outdoor.state,onGarage,
    speakerRooms,onAudioZone:id=>{setFull(false);setAudioZone(id);navigate('music')},lampOn:controls.find(d=>d.id===deviceId)?.active}
  function renderReplay(frame) {
    const sampleControls=controls.map(device=>({
      ...device,
      active:device.room===frame.room && (device.type==='Light' || device.type==='Sensor'),
      brightness:55,
    }))
    const home=frame.mode!=='away'
    const garage={parked:home, position:0, connected:home, charging:frame.evKW>0}
    return <HomeScene {...modelProps} controls={sampleControls} view="exterior" room=""
      hour={frame.hour} energy={{...frame,garage}} demoFrame={frame} metrics={{}}
      onGarage={undefined} onAudioZone={undefined} outdoor={undefined}
      lampOn={frame.room==='living'} showLabels={false}/>
  }
  const exteriorTitle=villa?say('云栖别墅','Willow House'):t('户型图')
  const roleName=admin?say('管理员','Administrator'):say('住户','Resident')
  const RoleIcon=admin?ShieldCheck:UserRound
  return <main className="dashboard" data-role={role}>
    <aside className="home-nav">
      <HavenBrand language={language}/>
      <nav aria-label={t('控制台导航')}>{Object.entries(tabs).map(([id,name])=>{
        const Icon=navIcons[id]
        return <button key={id} aria-current={tab===id?'page':undefined} onClick={()=>navigate(id)}><Icon size={18}/>{name}</button>
      })}</nav>
      <div className="profile-box"><RoleIcon size={20}/><span>{username}<small>{roleName}</small></span>
        <button title={say('退出登录','Sign out')} aria-label={say('退出登录','Sign out')} onClick={async()=>{
          try {
            await request('/api/session',{method:'DELETE'})
            try{localStorage.setItem('haven-account',String(Date.now()))}finally{location.reload()}
          } catch {setError(say('退出失败，请重试。','Could not sign out. Try again.'))}
        }}><LogOut size={18}/></button>
      </div>
    </aside>
    <div className="dash-content">
      <header className="home-top">
        <div className="home-title">
          <h1>{tab==='overview'?exteriorTitle:tabs[tab]}</h1>
          {tab==='overview' && villa && <p>{say('两层住宅','2 floors')}</p>}
        </div>
        {stats.length>0 && <div className="top-numbers">
          <button onClick={()=>navigate('climate')}><Thermometer/>{mean('temperature')}°C <Droplets/>{mean('humidity')}%</button>
          {data && <button onClick={()=>navigate('energy')}><Zap/>{data.homeKW+data.evKW<1?Math.round(1000*(data.homeKW+data.evKW))+' W':(data.homeKW+data.evKW).toFixed(2)+' kW'} <BatteryMedium/>{Math.round(data.batteryPct)}%</button>}
        </div>}
        <span className="haven-connection" data-connected={live.link==='connected'}><span>{t(linkLabels[live.link])}</span><small>{live.link==='connected'?say('在线','Online'):t(linkLabels[live.link])}</small></span>
        <HavenLanguage language={language} onChange={setLanguage}/>
        {admin && <button className="dash-primary" disabled={saving||loading||layoutError} onClick={openEditor}>
          <PencilLine size={15}/>{say('编辑户型','Edit floor plan')}</button>}
      </header>
      {(offline||layoutError||error) && <div role="alert" className="dash-notice">{error||say('数据暂不可用，请重新加载。','Home data unavailable. Reload to continue.')}
        <button onClick={()=>{setError('');refresh();load()}}>{say('重试','Retry')}</button></div>}
      <Music language={language} visible={!unavailable&&tab==='music'} zone={audioZone} setZone={setAudioZone}/>
      {tab!=='security' && <SecurityBanner {...{security,language}} open={()=>navigate('security')}/>}
      {tab==='security' ? <SecurityPage {...{security,language}}/> : tab==='outdoors' ?
        <Outdoors {...{outdoor,language,hour}} renderPreview={(camera, previewHour)=>
          villa ? <HomeScene {...modelProps} view={camera} hour={previewHour} room="" metrics={{}}
            modelFallback={say('浏览器无法启动三维视图。庭院控制仍可使用。','3D is unavailable. The outdoor controls are still available.')}/> :
            <p className="home-no-webgl">{say('示例双层住宅包含三维庭院。','The furnished two-storey sample includes the 3D property.')}</p>}/>
      : unavailable ? <p role="status">{!offline&&!layoutError && t('正在加载户型')}</p> : tab==='music' ? null : tab==='overview' ? <>
        <div className="dash-grid">
          <section className="dash-panel dash-plan" data-full={full}>
            <header>
              <div className="home-heading"><Box size={15}/><h2>{
                room && !exterior && mode==='3D' && plan.sample ? roomName(room) :
                  viewOptions[mode==='2D'?'2D':currentView] || viewOptions[mode]
              }</h2></div>
              <div className="view-tabs">{Object.entries(viewOptions).map(([id,label])=>
                <button key={id} aria-pressed={mode==='2D'?id==='2D':villa?view===id:id==='3D'} onClick={()=>changeView(id)}>{label}</button>)}</div>
            </header>
            <div className="map-tools dash-tools">
              {plan.sample && <label><Layers size={15}/><select aria-label={say('信息图层','Map layer')} value={layer} onChange={e=>{
                const next=e.target.value
                if(next==='presence')changeView('ground')
                else if(next==='solar'){changeView('exterior');setLiveTime(false);setHour(null)}
                else if(next && exterior)changeView('ground')
                setLayer(next)
              }}>{Object.entries(layers).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
              {mode==='3D'&&exterior ? <button onClick={onGarage}><CarFront size={16}/>{data?.garage.open?say('车库已开','Garage open'):say('查看车库','View garage')}</button> :
                mode==='3D'?<>
                  <button aria-pressed={fullWalls} onClick={()=>setFullWalls(!fullWalls)}>{t(fullWalls?'完整墙体':'剖切墙体')}</button>
                  <button aria-pressed={showLabels} onClick={()=>setShowLabels(!showLabels)}>{say(plan.sample && (!room || room==='hall') ? '房间标签' : '设备标签','Labels')}</button>
                </>:<>
                  <button disabled={zoom<=75} aria-label={t('缩小')} onClick={()=>setZoom(zoom-25)}>−</button>
                  <button onClick={()=>setZoom(100)}>{zoom}%</button>
                  <button disabled={zoom>=200} aria-label={t('放大')} onClick={()=>setZoom(zoom+25)}>+</button>
                </>}
                <button aria-expanded={lighting} onClick={()=>setLighting(!lighting)}><Sun size={16}/>{timeLabel(hour)}</button>
                <button aria-label={say('适配视图','Fit view')} onClick={()=>{setFit(fit+1);setZoom(100);setRoom('');setSelected('')}}><Scan size={17}/></button>
                <button aria-label={say('全屏','Fullscreen')} aria-pressed={full} onClick={()=>setFull(!full)}>{full?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
              </div>
            {lighting && <div className="dash-daylight">
              <button aria-pressed={previewHour==null} onClick={()=>{setLiveTime(false);setHour(null)}}>{say('能源时钟','Energy clock')}</button>
              <label>{say('光影预览','Light preview')}<input type="range" min="0" max="23.75" step=".25" value={hour} disabled={liveTime} onChange={e=>setHour(+e.target.value)}/></label>
              {[14,17.5,21].map(h=><button key={h} onClick={()=>{setLiveTime(false);setHour(h)}}>{h===17.5?say('日落','Sunset'):t(h===14?'白天':'夜晚')}</button>)}
              <label><input type="checkbox" checked={liveTime} onChange={e=>setLiveTime(e.target.checked)}/> {t('跟随系统时间')}</label>
            </div>}
            <div className={'dash-map dash-map-'+mode}><div style={mode==='2D'?{width:zoom+'%',height:zoom+'%'}:undefined}>
              <Plan key={fit} {...modelProps}/>
              {exterior && data && <button className="solar-chip" onClick={()=>{setFull(false);navigate('energy')}}>
                <Sun size={17}/>{previewHour!=null ? say('光影预览','Light preview')+' · '+timeLabel(hour) :
                  say('太阳能','Solar')+' '+data.solarKW.toFixed(2)+' kW'}
                {previewHour==null && layer==='solar' && ' · '+Math.round(data.batteryPct)+'% '+say('电量','stored')}</button>}
              {layer==='security' && data && <button className="solar-chip" onClick={onGarage}>
                {say('车库','Garage')} · {data.fault?say('故障','Fault'):data.garage.obstructed?say('有障碍物','Blocked'):data.garage.position?say('未关闭','Unsecured'):say('已关闭','Closed')}</button>}
            </div></div>
            <footer>{plan.sample ? <div className="room-strip" role="group" aria-label={say('房间视图','Room views')}>
              <button aria-pressed={!room} onClick={()=>selectRoom('')}><House size={17}/>{t('全屋')}</button>
              {filterRooms.map(r=>{
                const Icon=roomIcons[r.id]||House
                return <button key={r.id} aria-pressed={room===r.id && !exterior} onClick={()=>selectRoom(r.id)}><Icon size={17}/>{describe(r)}</button>
              })}
            </div> : say('拖动旋转，滚动缩放。','Drag to orbit, scroll to zoom.')}</footer>
          </section>
          <div className="estate-controls">
            <section className="dash-panel dash-list"><header>
                <div className="zone-heading">
                  {selectedRoom && <small>{plans.find(f=>f.rooms.some(r=>r.id===selectedRoom))?.level?say('二楼','Upper floor'):say('一楼','Ground floor')}</small>}
                  <h2>{selectedRoom?roomName(selectedRoom):t('房间设备')}</h2>
                </div>{filters}</header>
              <div key={room}>
                <RoomPresets {...{room,home,language,runScene,run,devices,refresh,admin}}/>
                {cards.length?cards:<p>{say('此处暂无设备','No devices here')}</p>}
              </div>
            </section>
          </div>
        </div>
        <section className="dash-scenes" aria-label={t('场景')}>
          <header><b>{say('快捷场景','Quick scenes')}</b><button onClick={()=>navigate('scenes')}>{say('全部场景','All scenes')} <ChevronRight size={14}/></button></header>
          {scenes.filter(s=>!s.room && visiblePreset(s,admin)).map(s=>{
            const Icon=sceneIcons[s.id]||SlidersHorizontal
            return <button key={s.id} disabled={starting || run?.status==='pending'||!devices.length}
              onClick={()=>runScene(s).catch(e=>setError(e.message))}><Icon size={16}/>{describe(s)}</button>
          })}

          {run && <span role="status" data-result={run.status}>{describe(run)} · {status[run.status]}
            {run.actions.some(a=>a.status==='timed_out') && ' · '+t('命令超时')}</span>}
        </section>
      </> : tab==='energy'||tab==='garage' ? <EnergyPage {...{energy,language,admin}} renderReplay={villa?renderReplay:null} garage={tab==='garage'}
        preview={tab==='garage' && <HomeScene {...modelProps} view="garage" room="" metrics={{}}
          showLabels={false} onGarage={undefined}/>} />
      : tab==='household' && admin ? <Household {...{say,home,devices,energy}}/> : tab==='devices' ? <section className="dash-panel">
        <header><input type="search" aria-label={say('搜索设备','Search devices')} value={search} placeholder={say('搜索设备或房间','Search devices or rooms')} onChange={e=>setSearch(e.target.value)}/>
          {filters}<select aria-label={say('类别','Category')} value={category} onChange={e=>setCategory(e.target.value)}>
            <option value="">{say('所有类别','All categories')}</option>
            {[...new Set(devices.map(d=>d.type))].map(type=><option key={type} value={type}>{say(typeNames[type]||type,type)}</option>)}
          </select>
          <button onClick={()=>{selectRoom('');setSearch('');setCategory('')}}>{say('重置','Reset')}</button>
        </header>
        <div className="device-directory">{cards.length?cards:<p>{say('没有匹配设备','No matching devices')}</p>}</div>
      </section> : <Automation key={tab} {...{tab,language,room,home,refresh,devices,runScene,run,send,live,admin,username}} selectedDevice={selected}/>}
    </div>
  </main>
}
