import { useState } from 'react'
import { AirVent, Blinds, Fan, History, Lightbulb, Plug, Radar, Router, Tv, Waves, Bot, Heater } from 'lucide-react'

const icons = {Light:Lightbulb, Climate:AirVent, Curtains:Blinds, Sensor:Radar, TV:Tv, Router, Outlet:Plug, Hood:Fan, Vacuum:Bot,
  dehumidifier:Waves, humidifier:Waves, heater:Heater, exhaust:Fan, fan:Fan}
const translations = {opening:'窗帘开度', speed:'风速', brightness:'亮度', targetTemperature:'目标温度', mode:'模式', cool:'制冷', dry:'除湿', fan:'送风'}
const english = {targetTemperature:'Target',opening:'Opening',brightness:'Brightness',speed:'Speed',mode:'Mode',cool:'Cool',dry:'Dry',fan:'Fan'}

function Adjust({value, spec, name, disabled, commit, unit}) {
  const [draft,setDraft] = useState(null)
  function apply(input) {
    if (!disabled && value !== input) commit(input)
    setDraft(null)
  }
  return <label className="device-adjust">{name}
    <input aria-label={name} type="range" min={spec.minimum} max={spec.maximum} step={1}
      value={draft ?? value} disabled={disabled}
      onChange={event => setDraft(Number(event.target.value))}
      onPointerUp={event => apply(Number(event.currentTarget.value))}
      onKeyUp={event => apply(Number(event.currentTarget.value))}
      onBlur={event => { if (draft != null) apply(Number(event.currentTarget.value)) }}
      onPointerCancel={() => setDraft(null)} />
    <output>{draft ?? value}{unit}</output>
  </label>
}

export function describeDevice(device, live, record, language) {
  const state = live.device(device.id)
  const reports = Object.fromEntries((record?.states || []).map(s => [s.capability, s]))
  for (const [k,v] of Object.entries(state.states || {})) {
    if (!reports[k] || reports[k].revision <= v.revision) reports[k] = v
  }
  const values = Object.fromEntries(Object.entries(reports).map(([key,s])=>[key,s.value]))
  const latest = Object.values(reports).sort((a,b)=>b.revision-a.revision)[0]
  const en = language === 'en'
  const active = values.power ?? values.occupied ?? (values.opening > 0)
  const pending = state.command?.status === 'pending'
  const result = {pending: en?'Pending':'确认中', timed_out:en?'Timed out':'命令超时',
    rejected:en?'Rejected':'已拒绝'}[state.command?.status]
  const status = !latest ? (en?'Unknown':'待确认') : values.opening != null ? values.opening+'%' :
    'occupied' in values ? (active ? (en?'Occupied':'有人') : (en?'Vacant':'无人')) :
    active ? (en?'On':'开启') : (en?'Off':'关闭')
  const confirmed = latest ? new Date(latest.updatedAt).toLocaleString(en?'en-GB':'zh-CN',{hour12:false}) : ''
  return {...device,...values,values,active,status,confirmed,latest,language,feedback:state,pending,result,
    opening:values.opening ?? 0, capabilities: record?.capabilities ?? state.capabilities ?? {},
    disabled:live.link !== 'connected' || !latest || pending}
}

export function DeviceCard({device:d,roomName,selected,history,send,readOnly=false}) {
  const { id,name,values,capabilities,feedback,disabled } = d
  const Icon = icons[id] ?? icons[d.type] ?? Plug
  const en = d.language === 'en'
  const labels = en ? english : translations
  const toggle = 'power' in values ? 'power' : 'occupied' in values ? 'occupied' : null
  return <article className="dash-device" id={'device-'+id} tabIndex={-1} data-selected={selected}>
    <span className="dash-icon" data-on={d.active}><Icon size={20} aria-hidden="true"/></span>
    <div><strong>{name}</strong>
      <small>{roomName} · <b>{d.status}</b> {d.result && <span role="status" data-result={feedback.command.status}>{d.result}</span>}</small>
      {history && d.latest && <button type="button" className="device-history" onClick={()=>history(id)} title={d.confirmed}
        aria-label={(en?'History · ':'历史记录 · ')+name}>
        <History size={13}/>{en?'Confirmed ':'已确认 '}{d.confirmed.slice(-8)}
      </button>}
    </div>
    {!readOnly && toggle && (toggle !== "occupied" || history) ? <button className="dash-switch" role="switch" aria-label={name} aria-checked={d.active}
      disabled={disabled} onClick={()=>send(id,toggle,!d.active)} /> : <span/>}
    {Object.keys(capabilities).filter(k=>k!==toggle && k in values).map(k => {
      const spec = capabilities[k]
      if (readOnly) return <div className="device-adjust" key={k}>{labels[k]||k}
        <output>{labels[values[k]]||values[k]} {spec.unit}</output>
      </div>
      const commit = value => send(id,k,value)
      return spec.choices ? <label key={k} className="device-adjust">{labels[k]||k}
        <select disabled={disabled} value={values[k]} onChange={e=>commit(e.target.value)}>
          {spec.choices.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}
        </select></label> :
        <Adjust key={k} name={labels[k]||k} value={values[k]} disabled={disabled}
          spec={spec} commit={commit} unit={k==='targetTemperature'?'°C':k==='speed'?'':'%'}/>
    })}
    {feedback.error && <div role="alert">{en?feedback.error:'命令未确认，请检查设备连接或参数。'}
      {d.pending && <button onClick={feedback.checkCommandStatus}>{en?'Check command status':'查询命令状态'}</button>}</div>}
  </article>
}
