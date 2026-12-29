import { useEffect, useId, useRef, useState } from 'react'
import {
  Bath, BedDouble, BedSingle, BookOpen, Bot, CookingPot, House, Pencil, Play, Sofa,
} from 'lucide-react'
import { request } from '../client.mjs'
import { localizedName } from '../language.mjs'
import { rooms } from './model.mjs'
import { filterEvents, historySeries, roomActions } from './automation.mjs'
import './automation.css'

const labels = {
  power: ['电源', 'Power'], mode: ['模式', 'Mode'], brightness: ['亮度', 'Brightness'],
  targetTemperature: ['目标温度', 'Set point'], speed: ['风速', 'Speed'], opening: ['开度', 'Opening'],
  occupied: ['人体感应', 'Presence'], cool: ['制冷', 'Cool'], dry: ['除湿', 'Dry'], fan: ['送风', 'Fan'],
  temperature: ['温度', 'Temperature'], humidity: ['湿度', 'Humidity'],
  spring: ['春季', 'Spring'], summer: ['夏季', 'Summer'], autumn: ['秋季', 'Autumn'], winter: ['冬季', 'Winter'],
  command: ['设备指令', 'Command'], scene: ['场景', 'Scene'], climate: ['温湿度', 'Climate'],
  pending: ['执行中', 'Running'], succeeded: ['已完成', 'Completed'], waiting: ['等待中', 'Waiting'],
  skipped: ['已跳过', 'Skipped'], failed: ['失败', 'Failed'], partial: ['部分完成', 'Partially applied'],
  timed_out: ['超时', 'Timed out'], rejected: ['已拒绝', 'Rejected'], updated: ['已更新', 'Updated'],
  offline: ['离线', 'Offline'], automatic: ['自动', 'Automatic'], override: ['手动接管', 'Override'],
}
const livingSpaces = rooms.filter(({ id }) => id !== 'hall')
const unit = (key) => ({ temperature: ' °C', targetTemperature: ' °C', humidity: '%', opening: '%', brightness: '%' })[key] || ''
const rounded = (n) => Math.round(n * 10) / 10

const roomSymbols = { living: Sofa, bedroom: BedDouble, study: BookOpen, kitchen: CookingPot, guest: BedSingle, bath: Bath }

function RoomIcon({ room }) {
  const Icon = roomSymbols[room] || House
  return <Icon size={17} aria-hidden="true" />
}

function copy(language, devices) {
  const en = language === 'en'
  const t = (zh, english) => en ? english : zh
  const label = (key) => labels[key] ? t(...labels[key]) : key
  const name = (item) => localizedName(item, language)
  const roomName = (key) => key ? name(rooms.find((r) => r.id === key) ?? { name: key }) : t('全屋', 'Whole home')
  const deviceName = (key) => devices.find((d) => d.id === key)?.name || key
  function value(key, raw) {
    if (key === 'occupied') return raw ? t('有人', 'Occupied') : t('无人', 'Vacant')
    if (typeof raw === 'boolean') return raw ? t('开启', 'On') : t('关闭', 'Off')
    if (typeof raw === 'number') return rounded(raw) + unit(key)
    return label(raw)
  }
  const time = (date, full = false) => new Date(date).toLocaleString(en ? 'en-GB' : 'zh-CN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    ...(full && { month: 'short', day: 'numeric' }),
  })
  return { t, en, label, name, value, time, deviceName, roomName }
}

function SceneEditor({ initial, home, devices, refresh, close, text }) {
  const { t, label, deviceName, roomName, value } = text
  const dialog = useRef(null)
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  const options = roomActions(home.devices, devices, draft.room)
  const { condition, actions } = draft
  const update = (fields) => setDraft({ ...draft, ...fields })
  const amend = (fields) => update({ condition: { ...condition, ...fields } })
  function change(index, patch) {
    update({ actions: actions.map((a, i) => index === i ? { ...a, ...patch } : a) })
  }
  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const name = draft.name.trim() || draft.english.trim()
    const english = draft.english.trim() || name
    try {
      if (!name) throw new Error(t('请输入名称。', 'Enter a scene name.'))
      await request('/api/scenes/' + draft.id, { method: 'PUT', body: { ...draft, name, english } })
      await refresh()
      close()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return <dialog className="ha-dialog" ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) close() }}
    aria-label={t('编辑场景', 'Edit scene')}>
    <form onSubmit={save}>
      <h2>{roomName(draft.room)} · {t('编辑场景', 'Edit scene')}</h2>
      <div className="ha-fields">
        <label>{t('中文名称', 'Chinese name')}<input maxLength={40} value={draft.name} onChange={(e) => update({ name: e.target.value })} /></label>
        <label>{t('英文名称', 'English name')}<input maxLength={40} value={draft.english} onChange={(e) => update({ english: e.target.value })} /></label>
      </div>
      <label className="ha-check"><input type="checkbox" checked={Boolean(condition)} onChange={(e) => update({
        condition: e.target.checked ? { room: draft.room || 'living', metric: 'temperature', op: '>', value: 25 } : null,
      })} />{t('仅当以下条件成立时运行', 'Run only when this condition holds')}</label>
      {condition && <div className="ha-fields">
        <label>{t('房间', 'Room')}<select disabled={Boolean(draft.room)} value={condition.room} onChange={(e) => amend({ room: e.target.value })}>
          {livingSpaces.map(({ id }) => <option key={id} value={id}>{roomName(id)}</option>)}
        </select></label>
        <label>{t('测量值', 'Reading')}<select value={condition.metric} onChange={(e) => amend({ metric: e.target.value })}>
          {['temperature', 'humidity'].map((key) => <option key={key} value={key}>{label(key)}</option>)}
        </select></label>
        <label>{t('比较', 'Compare')}<select value={condition.op} onChange={(e) => amend({ op: e.target.value })}>
          <option value=">">{t('高于', 'Above')}</option><option value="<">{t('低于', 'Below')}</option>
        </select></label>
        <label>{t('阈值', 'Threshold')} ({unit(condition.metric).trim()})<input type="number" step=".1" min={0} max={100} required value={condition.value}
          onChange={(e) => amend({ value: e.target.value === '' ? '' : Number(e.target.value) })} /></label>
      </div>}
      <p>{t('动作按顺序执行，每个动作可延时 0–30 秒。', 'Actions run in order. Each can wait 0–30 seconds before starting.')}</p>
      {actions.map(({ deviceId, capability, value: setting, delay }, i) => {
        const spec = home.devices[deviceId]?.capabilities[capability]
        const selected = options.findIndex((a) => a.deviceId === deviceId && a.capability === capability)
        const choices = spec?.valueType === 'boolean' ? [true, false] : spec?.choices
        return <div key={i} className="ha-fields ha-action">
          <label>{i + 1}. {t('设备动作', 'Device action')}
            <select value={selected} onChange={(e) => change(i, { ...options[e.target.value], delay })}>
              {selected < 0 && <option value={-1} disabled>{deviceName(deviceId)} · {t('未布放', 'Unplaced')}</option>}
              {options.map((a, n) => <option key={n} value={n}>{deviceName(a.deviceId)} · {label(a.capability)}</option>)}
            </select>
          </label>
          <label>{t('设置', 'Set')}{choices ?
            <select value={String(setting)} onChange={(e) => change(i, { value: choices[e.target.selectedIndex] })}>
              {choices.map((choice) => <option key={String(choice)} value={String(choice)}>{value(capability, choice)}</option>)}
            </select> :
            <input type="number" min={spec?.minimum} max={spec?.maximum} required value={setting}
              onChange={(e) => change(i, { value: e.target.value === '' ? '' : Number(e.target.value) })} />}
          </label>
          <label>{t('延时 (秒)', 'Delay (s)')}<input type="number" min="0" max="30" required value={delay}
            onChange={(e) => change(i, { delay: e.target.value === '' ? '' : Number(e.target.value) })} /></label>
          <button type="button" aria-label={t('移除动作 ', 'Remove action ') + (i + 1)}
            onClick={() => update({ actions: actions.filter((_, n) => n !== i) })}>×</button>
        </div>
      })}
      <button type="button" disabled={!options.length || actions.length >= 32}
        onClick={() => update({ actions: [...actions, options[0]] })}>＋ {t('添加动作', 'Add action')}</button>
      {error && <p role="alert">{error}</p>}
      <footer className="ha-bar">
        <button type="button" disabled={busy} onClick={close}>{t('取消', 'Cancel')}</button>
        <button className="ha-primary" disabled={busy || !actions.length}>{t('保存场景', 'Save scene')}</button>
      </footer>
    </form>
  </dialog>
}

function Status({ status, text }) {
  return <span className="ha-status" data-status={status}>{text.label(status)}</span>
}

function Scenes(props) {
  const { home, devices, room, text, runScene, run } = props
  const { t, label, deviceName, name, value, roomName, time } = text
  const [scope, setScope] = useState(livingSpaces.some(({ id }) => id === room) ? room : 'living')
  const [editing, edit] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const latest = home.runs[0]
  const last = !latest || (run && Date.parse(run.time) > Date.parse(latest.time)) ? run : latest
  const options = roomActions(home.devices, devices, scope)
  const installed = (action) => devices.some(({ id }) => id === action.deviceId)
  const describe = (a) => [deviceName(a.deviceId), label(a.capability), value(a.capability, a.value),
    a.delay ? '+' + a.delay + 's' : null].filter(Boolean).join(' · ')
  async function start(scene) {
    setBusy(true)
    setError('')
    try { await runScene(scene) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return <>
    <div className="ha-tabs" role="group" aria-label={t('场景范围', 'Scene scope')}>
      {['', ...livingSpaces.map((r) => r.id)].map((key) =>
        <button key={key} aria-pressed={scope === key} onClick={() => setScope(key)}><RoomIcon room={key} />{roomName(key)}</button>)}
    </div>
    <div className="ha-grid">
      <section className="ha-panel">
        <header className="ha-bar"><h2>{roomName(scope)} · {t('我的预设', 'My presets')}</h2>
          <button disabled={!options.length} onClick={() => edit({ id: crypto.randomUUID(), name: '', english: '', room: scope,
            condition: null, actions: [options[0]] })}>＋ {t('新建场景', 'New scene')}</button>
        </header>
        {!options.length && <p>{t('此区域尚未布放设备。', 'No devices are placed here yet.')}</p>}
        {error && <p role="alert">{error}</p>}
        {home.scenes.filter((scene) => scene.room === scope).map((scene) => {
          const c = scene.condition
          const active = scene.actions.filter(installed)
          return <article className="ha-preset" key={scene.id}>
            <div><h3>{name(scene)}</h3>
              {c && <div className="ha-condition">{roomName(c.room)} · {label(c.metric)} {c.op} {value(c.metric, c.value)}</div>}
              <details>
                <summary>{active.length} {t('个可用动作', active.length === 1 ? 'available action' : 'available actions')}
                  {scene.actions.length !== active.length && ' · ' + t('含未布放设备', 'Some devices unplaced')}</summary>
                <ol>{scene.actions.map((a, i) => <li key={i}>{describe(a)} {!installed(a) && t('（未布放）', '(unplaced)')}</li>)}</ol>
              </details>
            </div>
            <div className="ha-tools">
              <button aria-label={t('编辑 ', 'Edit ') + name(scene)} onClick={() => edit(scene)}><Pencil size={14} aria-hidden="true" />{t('编辑', 'Edit')}</button>
              <button className="ha-primary" aria-label={t('运行 ', 'Run ') + name(scene)} onClick={() => start(scene)}
                disabled={busy || !active.length || last?.status === 'pending'}><Play size={14} aria-hidden="true" />{t('运行', 'Run')}</button>
            </div>
          </article>
        })}
      </section>
      <section className="ha-panel">
        <h2>{t('最近执行', 'Latest run')}</h2>
        {!last ? <p>{t('运行场景后在这里查看各个动作的执行结果。', 'Run a scene to see the outcome of each action here.')}</p> : <>
          <div className="ha-strip" role="status">
            <div className="ha-bar"><h3>{roomName(last.room)} · {name(last)}</h3><Status status={last.status} text={text} /></div>
            <time>{time(last.time, true)}</time>
            {last.actions.length > 0 && <progress aria-label={t('已处理动作', 'Actions processed')} max={last.actions.length}
              value={last.actions.filter((a) => !['pending', 'waiting'].includes(a.status)).length} />}
          </div>
          {last.status === 'skipped' && <p>{t('请检查场景条件、传感器状态及设备布放。', 'Check the condition, sensor freshness and device placement.')}</p>}
          {last.actions.map((action, i) => <div className="ha-line" key={i}>
            <span>{describe(action)}</span><Status text={text} status={action.status} />
          </div>)}
        </>}
      </section>
    </div>
    {editing && <SceneEditor {...props} initial={editing} close={() => edit(null)} />}
  </>
}

function Trend({ series, title, text, format = rounded, color = '#087768', steps = false }) {
  const uid = useId()
  const first = series.at(0)
  const last = series.at(-1)
  if (!last) return <p>{text.t('等待第一条记录…', 'Waiting for the first observation…')}</p>
  const values = series.map((p) => p.value)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const range = Date.parse(last.time) - Date.parse(first.time)
  const points = series.map(({ time, value }, index) => ({
    x: 8 + 284 * (range > 0 ? (Date.parse(time) - Date.parse(first.time)) / range : index / Math.max(1, series.length - 1)),
    y: low === high ? 46 : 76 - 60 * (value - low) / (high - low),
    tooltip: text.time(time, true) + ' · ' + format(value),
  }))
  const line = points.map(({ x, y }, i) => !i ? 'M' + x + ' ' + y : (steps ? 'H' + x + 'V' : 'L' + x + ' ') + y).join('')
  return <figure className="ha-trend">
    <figcaption className="ha-bar"><span>{title}</span><strong style={{ color }}>{format(last.value)}</strong></figcaption>
    <svg viewBox="0 0 300 92" role="img" aria-label={title + ' · ' + format(low) + ' – ' + format(high)}>
      <defs><linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
        <stop stopColor={color} stopOpacity=".2" /><stop offset="100%" stopColor={color} stopOpacity="0" />
      </linearGradient></defs>
      <path d="M8 16H292M8 46H292M8 76H292" stroke="#d4e0de" strokeDasharray="3 4" />
      <path d={line + 'V90H8Z'} fill={'url(#' + uid + ')'} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      {points.map(({ x, y, tooltip }, i) =>
        <circle key={i} cx={x} cy={y} r={i === points.length - 1 ? 4 : 3} fill={color} opacity={i === points.length - 1 ? 1 : .45}>
          <title>{tooltip}</title>
        </circle>)}
    </svg>
    <div className="ha-bar"><time>{text.time(first.time)}</time>{low !== high &&
      <small>{format(low)} – {format(high)}</small>}<time>{text.time(last.time)}</time></div>
  </figure>
}

function ClimateRoom({ home, scope, refresh, live, devices, text, send }) {
  const { roomName, t, label, value, time, en } = text
  const state = home.climate[scope]
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState({})
  const held = Date.parse(state.overrideUntil) > Date.now()
  const adjust = (key, next) => setDraft({ ...draft, [key]: next })
  const equipment = devices.filter(({ id, type }) => home.devices[id]?.room === scope &&
    ['Appliance', 'Climate', 'Hood'].includes(type) && home.devices[id].capabilities.power)
  async function update(body, shower = false) {
    setBusy(true)
    setError('')
    try {
      await request('/api/climate/' + scope + (shower ? '/shower' : ''), { method: shower ? 'POST' : 'PUT', body })
      if (body === draft) setDraft({})
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally { setBusy(false) }
  }
  const fields = [
    ['temperature', t('室内 °C', 'Indoor °C'), 5, 45], ['humidity', t('室内湿度 %', 'Indoor RH %'), 0, 100],
    ['outdoor', t('室外 °C', 'Outdoor °C'), -40, 55], ['humidityTarget', t('目标湿度 %', 'Target RH %'), 35, 70],
  ]
  return <section className="ha-panel">
    <header className="ha-bar">
      <h2>{roomName(scope)} · {t('模拟环境', 'Simulation')}</h2>
      <div className="ha-tools">
        {scope === 'bath' && <button onClick={() => update({}, true)} disabled={busy}>{t('模拟淋浴', 'Simulate shower')}</button>}
        <button role="switch" aria-checked={state.auto} disabled={busy} onClick={() => update({ auto: !state.auto })}>
          {t('自动调控', 'Auto climate')} · {value('power', state.auto)}
        </button>
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    <div className="ha-trends">
      {['temperature', 'humidity'].map((key) => <Trend key={key} title={label(key)} text={text} format={(n) => value(key, n)}
        color={key === 'humidity' ? '#2457b8' : '#087768'}
        series={state.history.map((sample) => ({ time: sample.time, value: sample[key] }))} />)}
    </div>
    <div className="ha-strip">
      <div className="ha-bar">
        <b>{t('目标', 'Target')} · {rounded(state.target)} °C / {rounded(state.humidityTarget)}%</b>
        <span>{state.offline ? label('offline') : t('更新于 ', 'Updated ') + time(state.updatedAt)}</span>
      </div>
      <p>{en ? state.reasonEn : state.reason}</p>
      {state.auto && equipment.length > 0 && !held && !state.offline && <small>
        {scope === 'bath' && t('湿度超出目标 5% 时启动除湿机，降至目标时停止。', 'Dehumidification starts 5 points above target and ends at target.')}
        {scope === 'study' && t('温控启停阈值相差 1 °C。', 'Heating and cooling use a 1 °C switching gap.')}
        {t(' 手动操作将暂停自动调控 15 分钟。', ' Manual control pauses automation for 15 min.')}
      </small>}
      {held && <strong>{t('手动接管至 ', 'Manual until ') + time(state.overrideUntil)}</strong>}
    </div>
    <div className="ha-tools">
      <button disabled={busy || !state.auto} onClick={() => update({ overrideMinutes: held ? 0 : 30 })}>
        {held ? t('结束接管', 'End override') : t('手动接管 30 分钟', 'Override for 30 min')}
      </button>
      <button disabled={busy} onClick={() => update({ offline: !state.offline })}>
        {state.offline ? t('恢复传感器', 'Restore sensor') : t('模拟传感器离线', 'Simulate offline sensor')}
      </button>
    </div>
    {equipment.map(({ id, name }) => {
      const device = live.device(id)
      const pending = device.command?.status === 'pending'
      const power = device.states?.power
      return <div key={id} className="ha-line">
        <b>{name}</b>
        <div className="ha-tools">
          {power && <time>{time(power.updatedAt)}</time>}
          {device.command && <Status text={text} status={device.command.status} />}
          <button role="switch" aria-label={name} aria-checked={Boolean(power?.value)}
            disabled={busy || pending || !power || live.link !== 'connected'} onClick={() => send(id, 'power', !power.value)}>
            {power ? value('power', power.value) : '—'}
          </button>
          {device.error && <span role="alert">{device.error}</span>}
        </div>
      </div>
    })}
    {!equipment.length && <p>{t('该房间仅监测温湿度。', 'Monitoring only. No climate appliance is installed here.')}</p>}
    <form className="ha-sim" onSubmit={(e) => { e.preventDefault(); update(draft) }}>
      <h3>{t('模拟参数', 'Simulation settings')}</h3>
      <div className="ha-fields">
        <label>{t('季节', 'Season')}<select value={draft.season ?? state.season} onChange={(e) => adjust('season', e.target.value)}>
          {['spring', 'summer', 'autumn', 'winter'].map((key) => <option key={key} value={key}>{label(key)}</option>)}
        </select></label>
        {fields.map(([key, title, min, max]) => <label key={key}>{title}
          <input type="number" min={min} max={max} step={key === 'humidityTarget' ? '1' : '0.1'} required
            value={draft[key] ?? rounded(state[key])} onChange={(e) => adjust(key, e.target.value === '' ? '' : Number(e.target.value))} />
        </label>)}
        <button className="ha-primary" disabled={busy || !Object.keys(draft).length}>{t('应用', 'Apply')}</button>
      </div>
    </form>
  </section>
}

function Climate(props) {
  const { home, room, text } = props
  const { roomName, t, label } = text
  const [scope, setScope] = useState(home.climate[room] ? room : 'bath')
  return <div className="ha-grid ha-climate">
    <section className="ha-panel">
      <h2>{t('室内环境', 'Room readings')}</h2>
      {livingSpaces.map(({ id }) => {
        const state = home.climate[id]
        if (!state) return null
        const overriding = Date.parse(state.overrideUntil) > Date.now()
        const mode = state.offline ? label('offline') : overriding ? label('override') :
          state.auto ? label('automatic') : t('手动', 'Manual')
        return <button key={id} className="ha-room" aria-pressed={scope === id} onClick={() => setScope(id)}>
          <RoomIcon room={id} /><span><b>{roomName(id)}</b><small>{mode}</small></span>
          {state.offline ? '—' : <><span>{rounded(state.temperature)}°C</span><span>{rounded(state.humidity)}%</span></>}
        </button>
      })}
    </section>
    <ClimateRoom key={scope} {...props} scope={scope} />
  </div>
}

function DeviceHistory({ home, id, text }) {
  const { t, label, deviceName, value } = text
  const caps = home.devices[id].capabilities
  const [key, choose] = useState(Object.keys(caps)[0])
  const [events, setEvents] = useState(null)
  const [error, setError] = useState('')
  const latest = home.activity.find((e) => e.type === 'command' && e.deviceId === id)?.requestId
  useEffect(() => {
    let active = true
    request('/api/devices/' + encodeURIComponent(id) + '/history').then((items) => {
      if (active) { setEvents(items); setError('') }
    }).catch((err) => { if (active) setError(err.message) })
    return () => { active = false }
  }, [id, latest])
  const spec = caps[key]
  function format(raw) {
    const typed = spec.valueType === 'boolean' ? Boolean(raw) : spec.choices?.[raw] ?? raw
    return value(key, typed)
  }
  return <section className="ha-panel">
    <div className="ha-bar"><h2>{deviceName(id)}</h2>
      <select aria-label={t('属性记录', 'History property')} value={key} onChange={(e) => choose(e.target.value)}>
        {Object.keys(caps).map((capability) => <option key={capability} value={capability}>{label(capability)}</option>)}
      </select>
    </div>
    {error && <p role="alert">{error}</p>}
    {events && <Trend series={historySeries(events, key, spec.choices)} steps title={t('已确认记录', 'Confirmed history')} text={text} format={format} />}
  </section>
}

function Insights({ text, language }) {
  const { t } = text
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function ask(kind) {
    setBusy(true)
    setAnswer(null)
    setError('')
    try {
      const body = { language, ...(kind === 'ask' && { question: question.trim() }) }
      setAnswer(await request('/api/ai/logs/' + kind, { method: 'POST', body }))
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return <section className="ha-panel">
    <h2><Bot size={20} aria-hidden="true" />{t('日志助手', 'Activity assistant')}</h2>
    <p>{t('只读分析全屋近期记录，不会操作设备。', 'Reads recent whole-home activity. It cannot control devices.')}</p>
    <div className="ha-tools">
      <button disabled={busy} onClick={() => ask('summarize')}>{t('生成摘要', 'Summarize')}</button>
      <button disabled={busy} onClick={() => ask('analyze')}>{t('查看异常', 'Check anomalies')}</button>
    </div>
    <form className="ha-ask" onSubmit={(e) => { e.preventDefault(); ask('ask') }}>
      <input aria-label={t('日志问题', 'Activity question')} value={question} required maxLength={500}
        placeholder={t('最近有超时吗？', 'Any timeouts?')} onChange={(e) => setQuestion(e.target.value)} />
      <button className="ha-primary" disabled={busy || !question.trim()}>{t('提问', 'Ask')}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <div role="status">{busy ? t('正在分析…', 'Checking…') : answer && <div className="ha-strip">
      <b>{answer.provider === 'local' ? t('本地规则分析', 'Local rule analysis') : answer.provider}</b>
      <p>{answer.answer}</p>
    </div>}</div>
  </section>
}

function Activity({ home, text, language, selectedDevice }) {
  const { t, label, deviceName, roomName, value, time, en } = text
  const [filters, setFilters] = useState({ device: selectedDevice || '' })
  const [limit, setLimit] = useState(25)
  function update(fields) {
    setFilters({ ...filters, ...fields })
    setLimit(25)
  }
  const events = filterEvents(home.activity, filters)
  const catalog = Object.entries(home.devices).filter(([, item]) => !filters.room || filters.room === item.room)
  return <div className="ha-grid">
    <section className="ha-panel">
      <header className="ha-bar"><h2>{t('最近记录', 'Recent events')} · {events.length}</h2>
        <button onClick={() => { setFilters({}); setLimit(25) }}>{t('清空筛选', 'Clear filters')}</button>
      </header>
      <div className="ha-fields ha-filters">
        <input type="search" aria-label={t('搜索日志', 'Search activity')} placeholder={t('关键词或请求编号', 'Keyword or request ID')}
          value={filters.search || ''} onChange={(e) => update({ search: e.target.value })} />
        <input type="date" aria-label={t('本地日期', 'Local date')} value={filters.day || ''} onChange={(e) => update({ day: e.target.value })} />
        <select aria-label={t('房间', 'Room')} value={filters.room || ''} onChange={(e) => update({ room: e.target.value, device: '' })}>
          <option value="">{t('所有房间', 'All rooms')}</option>
          {livingSpaces.map(({ id }) => <option key={id} value={id}>{roomName(id)}</option>)}
        </select>
        <select aria-label={t('设备', 'Device')} value={filters.device || ''} onChange={(e) => update({ device: e.target.value })}>
          <option value="">{t('所有设备', 'All devices')}</option>
          {catalog.map(([id]) => <option key={id} value={id}>{deviceName(id)}</option>)}
        </select>
        <select aria-label={t('类型', 'Type')} value={filters.type || ''} onChange={(e) => update({ type: e.target.value })}>
          <option value="">{t('所有类型', 'All types')}</option>
          {['command', 'scene', 'climate'].map((key) => <option key={key} value={key}>{label(key)}</option>)}
        </select>
      </div>
      {events.length === 0 && <p>{home.activity.length ? t('没有符合条件的记录。', 'No matching events.') :
        t('暂无记录，请先操作设备或运行场景。', 'No activity yet. Try a device or run a scene.')}</p>}
      <ol className="ha-events">{events.slice(0, limit).map((entry, index) => {
        const key = entry.capability
        return <li key={entry.type + '-' + (entry.requestId || entry.time + '-' + index)}>
          <time dateTime={entry.time}>{entry.actor && <strong>{entry.actor} · </strong>}{time(entry.time, true)}</time>
          <div>
            <h3>{roomName(entry.room)} · {entry.deviceId ? deviceName(entry.deviceId) : label(entry.type)}</h3>
            {entry.type === 'command' && key ? <div>
              {label(key)} · {entry.previous != null && value(key, entry.previous)}
              {entry.status === 'succeeded' ? ' → ' : t('，请求值 ', ' · Requested ')}
              {value(key, entry.value)}
            </div> : <div>{en ? entry.english : entry.message}</div>}
            {entry.requestId && <details><summary>{t('请求编号', 'Request ID')}</summary><code>{entry.requestId}</code></details>}
          </div>
          <Status text={text} status={entry.status} />
        </li>
      })}</ol>
      {events.length > limit && <button onClick={() => setLimit(limit + 25)}>{t('显示更多', 'Show more')}</button>}
    </section>
    <aside>
      {home.devices[filters.device] && <DeviceHistory key={filters.device} id={filters.device} text={text} home={home} />}
      <Insights text={text} key={language} language={language} />
    </aside>
  </div>
}

export default function Automation(props) {
  const { language, devices, tab, home } = props
  const text = copy(language, devices)
  const Panel = { scenes: Scenes, climate: Climate, activity: Activity }[tab]
  if (!Panel) return null
  return <div className="haven-auto">
    {home ? <Panel {...props} text={text} /> : <p role="status">{text.t('正在读取家庭数据…', 'Loading household…')}</p>}
  </div>
}
