import { useEffect, useState } from 'react'
import HomeScene from './home-scene'
import CustomScene from './custom-scene'
import { HavenBrand, HavenLanguage } from '../haven-brand'
import { copy } from './copy.mjs'
import { languageKey, localizedName, savedLanguage, setDocumentLanguage } from '../language.mjs'
import { FurnitureSymbol, PlanDevice, PlanFinishes, PlanLight, PlanWall } from './plan-art'
import { furnitureName } from '../furniture-labels.mjs'
import { api, useLamp } from '../use-lamp'
import { deviceId } from '../scene.mjs'
import { curtainMount, devices, lightAt, planGeometry, rooms, sampleLayout, scenes } from './model.mjs'
import './dashboard.css'

const layoutUrl = `${api}/api/layouts/week-13/pascal`
const storageKey = 'smart-home-dashboard-v1'
const linkLabels = { connected: '后端已连接', connecting: '连接中', disconnected: '连接已断开', paused: '已暂停' }
const sceneLabels = { Home: '回家', Away: '离家', Sleep: '睡眠', Focus: '专注', Movie: '观影' }
const statusLabels = { rejected: '已拒绝', timed_out: '命令超时' }
const types = { Light: '◉', Outlet: '⏻', Sensor: '◎', Climate: '❄', Curtains: '▤', TV: '▣', Hood: '≋', Vacuum: '◌', Router: '⌁' }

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
      {r.id === room && <rect x={r.x + .075} y={r.z + .075} width={Math.max(0, r.w - .15)} height={Math.max(0, r.d - .15)} fill="#a0bfaa" fillOpacity=".22" stroke="#43836f" strokeWidth=".03" />}
      <text x={r.x + .22} y={r.z + .48} fontWeight="700" fontSize=".24" fill="#3f473f">{localizedName(r, language)}</text>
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
    {controls.map((control) => <PlanDevice key={control.id} control={control} language={language} />)}
  </svg>
}

export default function Dashboard() {
  const [language, setLanguage] = useState(savedLanguage)
  const t = (zh) => language === 'en' ? copy[zh] || zh : zh
  const say = (zh, en) => language === 'en' ? en : zh
  const describe = (entry) => localizedName(entry, language)
  useEffect(() => {
    localStorage.setItem(languageKey, language)
    setDocumentLanguage(language)
  }, [language])
  const lamp = useLamp()
  const [sample] = useState(sampleLayout)
  const [savedLayout, setSavedLayout] = useState(null)
  const [layoutStatus, setLayoutStatus] = useState('正在加载户型')
  const [saving, setSaving] = useState(false)
  const [room, setRoom] = useState('')
  const [selectedDevice, setSelectedDevice] = useState(null)
  const [mode, setMode] = useState('3D')
  const [tab, setTab] = useState('总览')
  const [zoom, setZoom] = useState(100)
  const [temperature, setTemperature] = useState(24)
  const [sceneNote, setSceneNote] = useState('')
  const [queuedLamp, setQueuedLamp] = useState(null)
  const [activeScene, setActiveScene] = useState('')
  const [sceneEditor, setSceneEditor] = useState(null)
  const [hour, setHour] = useState(14)
  const [liveTime, setLiveTime] = useState(false)
  const [fullWalls, setFullWalls] = useState(false)
  const [showLabels, setShowLabels] = useState(false)
  const [motion, setMotion] = useState(true)
  const [local, setLocal] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || { settings: {}, log: [] } }
    catch { return { settings: {}, log: [] } }
  })

  useEffect(() => {
    const request = new AbortController()
    async function load() {
      try {
        const response = await fetch(layoutUrl, { cache: 'no-store', signal: request.signal })
        if (response.status === 404) { setLayoutStatus('示例户型'); return }
        if (!response.ok) throw new Error()
        setSavedLayout(await response.json())
        setLayoutStatus('已保存的户型')
      } catch {
        if (!request.signal.aborted) setLayoutStatus('户型暂不可用 · 正在显示示例')
      }
    }
    void load()
    return () => request.abort()
  }, [])

  useEffect(() => {
    if (!liveTime) return
    const update = () => setHour(timeOfDay())
    update()
    const timer = setInterval(update, 15000)
    return () => clearInterval(timer)
  }, [liveTime])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setMotion(!preference.matches)
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => { localStorage.setItem(storageKey, JSON.stringify(local)) }, [local])
  const plan = planGeometry(savedLayout || sample)
  const pending = lamp.command?.status === 'pending'
  const lampReady = lamp.link === 'connected' && Boolean(lamp.state) && !pending

  useEffect(() => {
    if (queuedLamp == null || !lampReady) return
    setQueuedLamp(null)
    if (lamp.state.value !== queuedLamp) lamp.requestPower(queuedLamp)
  }, [queuedLamp, lampReady, lamp.state, lamp.requestPower])

  function record(message, changes = {}) {
    const entry = { id: crypto.randomUUID(), time: Date.now(), message }
    setLocal((current) => {
      const settings = { ...current.settings }
      for (const [id, value] of Object.entries(changes)) settings[id] = { ...settings[id], ...value }
      return { ...current, settings, log: [entry, ...current.log].slice(0, 50) }
    })
  }

  async function openEditor() {
    if (savedLayout || layoutStatus !== '示例户型') { window.location.assign('/'); return }
    setSaving(true)
    try {
      const response = await fetch(layoutUrl, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample),
      })
      if (!response.ok) throw new Error()
      window.location.assign('/')
    } catch {
      setLayoutStatus('示例保存失败，可打开空白编辑器')
      setSaving(false)
    }
  }

  const customScenes = local.customScenes || []
  const allScenes = [
    ...Object.entries(scenes).map(([id, scene]) => ({ ...scene, id, name: t(sceneLabels[id]) })),
    ...customScenes,
  ]
  function runScene(scene) {
    const changesLamp = scene.lamp != null && lamp.state?.value !== scene.lamp
    record(say(`已应用「${scene.name}」场景`, `Applied “${scene.name}”`), scene.changes)
    if (scene.lamp != null && lamp.link === 'connected') setQueuedLamp(scene.lamp)
    setActiveScene(scene.id)
    setSceneNote(changesLamp && lamp.link !== 'connected' ? say(`「${scene.name}」已应用，落地灯暂不可用`, `Applied “${scene.name}” · floor lamp unavailable`) : say(`已切换到「${scene.name}」`, `Switched to “${scene.name}”`))
  }

  function saveScene(scene) {
    setLocal((current) => ({
      ...current,
      customScenes: [...(current.customScenes || []).filter(({ id }) => id !== scene.id), scene],
    }))
    setSceneEditor(null)
    setSceneNote(say(`已保存「${scene.name}」`, `Saved “${scene.name}”`))
  }

  const displayDocument = savedLayout || sample
  const boundLamp = plan.items.find((item) => displayDocument.bindings[item.id] === deviceId)
  const curtainMounts = new Map(plan.sample ? devices.filter(({ type }) => type === 'Curtains')
    .map((device) => [device.id, curtainMount(plan, device)]) : [])
  const availableDevices = devices.filter((device) =>
    device.type === 'Curtains' ? Boolean(curtainMounts.get(device.id)) :
      plan.sample ? plan.rooms.some(({ id }) => id === device.room) : device.id === deviceId)
  const controls = availableDevices.flatMap((device) => {
    if (device.id === deviceId && !boundLamp) return []
    const setting = { ...device, ...local.settings[device.id] }
    const positions = {
      tv: [4.70, 1.32, 1.49], outlet: [.4, .5, 3.05], presence: [2.48, 1.55, .16],
      vacuum: [3.54, .42, 3.42], hood: [5.72, 1.84, .28], router: [.79, 1.24, 4.61],
      'kitchen-light': [7, 1.32, 1.35], ac: [2.86, 1.69, 4.93],
      'bed-light': plan.expanded ? [7.17, 1.03, 5.63] : [7.17, 1, 4.56],
      'guest-light': [9.57, 1.26, 5.70], 'bath-light': [9.63, 1.42, 3.06],
    }
    const mount = curtainMounts.get(device.id)
    const position = device.id === deviceId
      ? [boundLamp.position[0], boundLamp.position[1] + boundLamp.asset.dimensions[1] + .22, boundLamp.position[2]]
      : mount?.position ?? positions[device.id]
    const active = device.id === deviceId ? !!lamp.state?.value : setting.on ?? (setting.opening > 0 || setting.occupied === true)
    const status = device.id === deviceId && pending ? '确认中' : setting.type === 'Sensor' ? (setting.occupied ? '有人' : '无人') :
      setting.type === 'Curtains' ? `${setting.opening}%` : device.id === deviceId && !lamp.state ? '待确认' : controlState(setting, active)
    return [{ ...setting, name: describe(device), active, language, mount, status: t(status), position, yOffset: -.24, select: () => {
      setRoom(device.room)
      setSelectedDevice(device.id)
    } }]
  })
  const visibleDevices = availableDevices.filter((device) => !room || room === device.room)
  function controlState(device, active) {
    if (device.type === 'Vacuum') return active ? '清扫中' : '已停靠'
    if (device.type === 'Router') return active ? '在线' : '离线'
    return active ? '开启' : '关闭'
  }
  const cards = (list) => list.map((device) => {
    const setting = { ...device, ...local.settings[device.id] }
    const isLamp = device.id === deviceId
    const on = isLamp ? lamp.state?.value : setting.on
    const status = isLamp && pending ? '等待确认' : isLamp && !lamp.state ? '等待设备状态' :
      device.type === 'Sensor' ? (setting.occupied ? '检测到有人' : '未检测到人') : device.type === 'Curtains' ? say(`${setting.opening}% 开合`, `${setting.opening}% open`) : controlState(device, on)
    function set(values, label) { record(`${describe(device)} · ${t(label)}`, { [device.id]: values }) }
    return <article className="dash-device" data-selected={selectedDevice === device.id} key={device.id}>
      <span className="dash-icon" aria-hidden="true">{types[device.type]}</span>
      <div><strong>{describe(device)}</strong><small>{t(status)} · {describe(rooms.find((entry) => entry.id === device.room))}{isLamp ? '' : ` · ${t('模拟')}`}</small>
        {isLamp && lamp.state && <small>{say('确认于', 'Confirmed at')} {new Date(lamp.state.updatedAt).toLocaleTimeString(language === 'en' ? 'en' : 'zh-CN')}</small>}
        {device.type === 'Climate' && <div className="dash-climate">
          <label>{t('模式')} <select value={setting.mode} onChange={(e) => set({ mode: e.target.value }, { Cool: '制冷', Heat: '制热', Fan: '送风' }[e.target.value])}>
            <option value="Cool">{t('制冷')}</option><option value="Heat">{t('制热')}</option><option value="Fan">{t('送风')}</option>
          </select></label>
          <label>{t('目标温度')} <select value={setting.target} onChange={(e) => set({ target: Number(e.target.value) }, `${e.target.value} °C`)}>
            {Array.from({ length: 15 }, (_, i) => i + 16).map((value) => <option key={value} value={value}>{value} °C</option>)}
          </select></label>
        </div>}
        {device.type === 'Hood' && <div className="dash-climate"><label>{t('风速')} <select value={setting.speed}
          onChange={(e) => set({ speed: Number(e.target.value) }, ['低速', '中速', '高速'][Number(e.target.value) - 1])}>
          {['低速', '中速', '高速'].map((name, index) => <option key={name} value={index + 1}>{t(name)}</option>)}
        </select></label></div>}
        {device.type === 'Curtains' && <input aria-label={t('窗帘开度')} type="range" min="0" max="100" step="5" value={setting.opening}
          onChange={(e) => set({ opening: Number(e.target.value) }, `${e.target.value}% 开合`)} />}
      </div>
      {device.type === 'Sensor' && <button className="dash-sensor" onClick={() => set({ occupied: !setting.occupied }, setting.occupied ? '模拟无人' : '模拟有人')}>
        {t(setting.occupied ? '模拟离开' : '模拟进入')}
      </button>}
      {typeof device.on === 'boolean' && <button className="dash-switch" role="switch" aria-label={describe(device)} aria-checked={Boolean(on)}
        disabled={isLamp && !lampReady} onClick={() => {
          if (isLamp) { setQueuedLamp(null); lamp.requestPower(!on) }
          else set({ on: !on }, on ? '关闭' : '开启')
        }} />}
    </article>
  })

  const sceneControls = controls.map((control) => ({
    ...control,
    panel: selectedDevice === control.id ? cards([control])[0] : null,
    close: () => setSelectedDevice(null),
  }))

  return <main className="dashboard">
    <header className="haven-header dash-header">
      <HavenBrand language={language} />
      <nav aria-label={t('控制台导航')}>{['总览', '设备', '场景与温控', '运行日志'].map((name) =>
        <button key={name} aria-current={tab === name ? 'page' : undefined} onClick={() => setTab(name)}>{t(name)}</button>)}</nav>
      <div className="dash-header-controls">
        <span className="haven-connection" data-connected={lamp.link === 'connected'}>{t(linkLabels[lamp.link])}</span>
        <HavenLanguage language={language} onChange={(next) => { setLanguage(next); setSceneNote('') }} />
      </div>
    </header>
    <div className="dash-content">
      <section className="dash-hero">
        <div><h1>{t('住宅控制台')}</h1>
          <div className="dash-meta">
            <span>{say(`${plan.rooms.filter(({ id }) => id !== 'hall').length} 个房间`, `${plan.rooms.filter(({ id }) => id !== 'hall').length} rooms`)}</span>
            <span>{say(`${temperature} °C 模拟温度`, `${temperature} °C (simulated)`)}</span>
            <span>{t('湿度 50%（模拟）')}</span>
          </div>
        </div>
        <button className="dash-primary" disabled={saving} onClick={openEditor}>{t(saving ? '正在打开编辑器…' : '编辑户型 ↗')}</button>
      </section>
      {(tab === '总览' || tab === '场景与温控') && <section className="dash-scenes" aria-label={t('场景')}>
        {allScenes.map((scene) => <div className="dash-scene-chip" key={scene.id}>
          <button aria-pressed={activeScene === scene.id} onClick={() => runScene(scene)}>{scene.name}</button>
          {customScenes.some(({ id }) => id === scene.id) && <button type="button" className="edit-scene"
            aria-label={say(`编辑场景：${scene.name}`, `Edit scene: ${scene.name}`)} onClick={() => { setSceneEditor(scene); setSceneNote('') }}>{t('编辑')}</button>}
        </div>)}
        <button type="button" onClick={() => { setSceneEditor({}); setSceneNote('') }}>＋ {t('自定义场景')}</button>
        <span role="status">{sceneNote}</span>
      </section>}
      {sceneEditor && <CustomScene key={sceneEditor.id || 'new'} scene={sceneEditor}
        existingNames={allScenes.filter(({ id }) => id !== sceneEditor.id).map(({ name }) => name)}
        devices={availableDevices} language={language} t={t} onSave={saveScene} onClose={() => setSceneEditor(null)} />}
      {lamp.error && <p role="alert">{t('无法确认命令结果。')} <button onClick={lamp.checkCommandStatus}>{t('查询命令状态')}</button></p>}
      {lamp.command && lamp.command.status !== 'pending' && lamp.command.status !== 'succeeded' && <p role="status">{t('落地灯命令')} · {t(statusLabels[lamp.command.status] || lamp.command.status)}</p>}
      {tab === '总览' && <div className="dash-grid">
        <section className="dash-panel dash-plan">
          <header><div><h2>{t('户型图')}</h2><small>{t(layoutStatus)}</small></div><div className="dash-tools">
            {['2D', '3D'].map((view) => <button key={view} aria-pressed={mode === view} onClick={() => setMode(view)}>{view}</button>)}
            {mode === '3D' && <>
              <button aria-pressed={fullWalls} onClick={() => setFullWalls(!fullWalls)}>{t(fullWalls ? '完整墙体' : '剖切墙体')}</button>
              <button aria-pressed={showLabels} onClick={() => { setShowLabels(!showLabels); setSelectedDevice(null) }}>{say('设备标签', 'Device labels')}</button>
            </>}
            {mode === '2D' && <><button aria-label={t('缩小')} disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)}>−</button>
              <button aria-label={t('重置缩放')} onClick={() => setZoom(100)}>{zoom}%</button>
              <button aria-label={t('放大')} disabled={zoom >= 175} onClick={() => setZoom(zoom + 25)}>+</button></>}
          </div></header>
          <div className="dash-daylight">
            <label>{t('光影时间')} <input aria-label={t('光影时间')} type="range" min="0" max="23.75" step=".25" value={hour} disabled={liveTime}
              onChange={(event) => setHour(Number(event.target.value))} /> <output>{timeLabel(hour)}</output></label>
            <button type="button" onClick={() => { setLiveTime(false); setHour(14) }}>{t('白天')}</button>
            <button type="button" onClick={() => { setLiveTime(false); setHour(21) }}>{t('夜晚')}</button>
            <label><input type="checkbox" checked={liveTime} onChange={(event) => setLiveTime(event.target.checked)} /> {t('跟随系统时间')}</label>
          </div>
          <div className={`dash-map dash-map-${mode}`}><div style={mode === '2D' ? { width: `${zoom}%` } : undefined}>
            <Plan plan={plan} mode={mode} room={room} selectRoom={(id) => { setRoom(id); setSelectedDevice(null) }} lampOn={lamp.state?.value} bindings={displayDocument.bindings} controls={sceneControls} {...{ hour, fullWalls, motion, language, t, showLabels }} />
          </div></div>
          <footer>{mode === '2D'
            ? t('点击房间筛选设备，点击设备标记定位控制项。')
            : showLabels
              ? t('拖动旋转，滚动缩放。点击房间内的设备标签即可定位控制项。')
              : say('拖动旋转，滚动缩放。', 'Drag to rotate, scroll to zoom.')}</footer>
        </section>
        <section className="dash-panel dash-list"><header><h2>{t('房间设备')}</h2><select aria-label={t('按房间筛选')} value={room} onChange={(e) => { setRoom(e.target.value); setSelectedDevice(null) }}>
          <option value="">{t('全屋')}</option>{plan.rooms.map((r) => <option key={r.id} value={r.id}>{describe(r)}</option>)}
        </select></header><div>{cards(visibleDevices)}</div></section>
      </div>}
      {tab === '设备' && <section className="dash-panel"><header><h2>{t('设备清单')}</h2></header><div>{cards(availableDevices)}</div></section>}
      {tab === '场景与温控' && <section className="dash-panel"><header><h2>{t('温控模拟')}</h2></header><div className="dash-settings">
        <label>{t('室内温度')} <input type="range" min="16" max="34" value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} /> {temperature} °C</label>
        {cards(devices.filter((entry) => entry.id === 'ac'))}
      </div></section>}
      {tab === '运行日志' && <section className="dash-panel"><header><h2>{t('运行日志')}</h2></header><ul className="dash-log">
        {lamp.state && <li><time>{new Date(lamp.state.updatedAt).toLocaleString(language === 'en' ? 'en' : 'zh-CN')}</time> {say('落地灯已确认', 'Floor lamp confirmed') } {t(lamp.state.value ? '开启' : '关闭')}</li>}
        {local.log.map((entry) => <li key={entry.id}><time>{new Date(entry.time).toLocaleString(language === 'en' ? 'en' : 'zh-CN')}</time> {entry.message}</li>)}
        {!lamp.state && !local.log.length && <li>{t('暂无活动记录。')}</li>}
      </ul></section>}
    </div>
  </main>
}
