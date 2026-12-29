import {useEffect, useReducer, useRef, useState} from 'react'
import {Camera, DoorClosed, Footprints, Lightbulb, LockKeyhole, ScanLine, ShieldAlert, Volume2, VolumeX} from 'lucide-react'
import {entryDelay, modes, newDrill, sensors, updateDrill} from './security-drill.mjs'
import './security.css'

function startSiren(context) {
  const tone = context.createOscillator()
  const volume = context.createGain()
  const now = context.currentTime
  tone.type = 'sine'
  tone.connect(volume)
  volume.connect(context.destination)
  volume.gain.setValueAtTime(0, now)
  for (let i = 0; i < 3; i++) {
    const start = now + i * .56
    const note = i % 2 ? 440 : 545
    tone.frequency.setValueAtTime(note, start)
    tone.frequency.linearRampToValueAtTime(note * 1.19, start + .36)
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(.018, start + .05)
    volume.gain.linearRampToValueAtTime(0, start + .4)
  }
  tone.start()
  tone.stop(now + 1.6)
  return () => {
    volume.disconnect()
    tone.stop()
  }
}

export function useSecurityDrill() {
  const [drill, dispatch] = useReducer(updateDrill, null, newDrill)
  const [clock, setClock] = useState(Date.now)
  const [sound, setSound] = useState('silent')
  const audio = useRef(null)
  const alerted = useRef(false)
  const act = (type, fields) => {
    const now = Date.now()
    setClock(now)
    dispatch({type, now, ...fields})
  }

  useEffect(() => {
    if (drill.phase !== 'entry') return
    function tick() {
      const now = Date.now()
      setClock(now)
      dispatch({type:'tick', now})
    }
    const timer = setInterval(tick, 200)
    tick()
    return () => clearInterval(timer)
  }, [drill.phase])

  useEffect(() => {
    const alert = drill.phase === 'alert'
    if (alert && !alerted.current) window.dispatchEvent(new Event('haven:alarm'))
    alerted.current = alert
  }, [drill.phase])

  useEffect(() => {
    if (drill.phase !== 'alert' || sound !== 'enabled' || !audio.current) return
    const context = audio.current
    let stop = startSiren(context)
    const timer = setInterval(() => { stop = startSiren(context) }, 2600)
    return () => { clearInterval(timer); stop() }
  }, [drill.phase, sound])

  useEffect(() => () => { void audio.current?.close() }, [])

  async function toggleSound() {
    if (sound === 'enabled') {
      setSound('silent')
      return
    }
    setSound('starting')
    try {
      audio.current ??= new AudioContext()
      await audio.current.resume()
      setSound(audio.current.state === 'running' ? 'enabled' : 'unavailable')
    } catch {
      setSound('unavailable')
    }
  }

  return {
    drill, act, sound, toggleSound,
    remaining:drill.deadline === null ? 0 : Math.max(0, drill.deadline - clock),
  }
}

function labels(language) {
  const say = (zh, en) => language === 'en' ? en : zh
  return {
    say,
    mode:{
      disarmed:say('未启用','Disarmed'), home:say('在家','Home'),
      away:say('离家','Away'), night:say('夜间','Night'),
    },
    sensor:{door:say('门','Door'), window:say('窗','Window'), motion:say('移动','Motion')},
    phase:{
      ready:say('等待传感器事件','Waiting for sensor event'),
      entry:say('请解除警戒','Entry countdown'),
      alert:say('模拟警报已触发','Simulated alert'),
    },
  }
}

export function SecurityBanner({security, language, open}) {
  const {drill, remaining, act} = security
  if (drill.phase === 'ready') return null
  const {say, phase} = labels(language)
  return <aside className="security-banner" data-phase={drill.phase} aria-label={say('安防演练状态','Security drill status')}>
    <ShieldAlert size={19} aria-hidden="true"/>
    <strong role={drill.phase === 'alert' ? 'alert' : 'status'}>{phase[drill.phase]}</strong>
    {drill.phase === 'entry' && <span role="timer">{Math.ceil(remaining / 1000)} s</span>}
    <button onClick={open}>{say('查看演练','View drill')}</button>
    <button onClick={() => act('arm', {mode:'disarmed'})}>{say('解除警戒','Disarm')}</button>
  </aside>
}

const sensorIcons = {door:DoorClosed, window:ScanLine, motion:Footprints}
const modeRules = {
  disarmed:['可观察传感器，不会触发警报。','Observe sensor changes with alerts disabled.'],
  home:['监测门窗，忽略室内移动。','Monitor doors and windows. Indoor motion is ignored.'],
  away:['监测门窗和室内移动，关闭模拟灯光。','Monitor all sensors and switch off the simulated lights.'],
  night:['监测门窗和室内移动，打开模拟灯光。','Monitor all sensors and leave the simulated lights on.'],
}

export function SecurityPage({security, language}) {
  const {drill, remaining, act, sound, toggleSound} = security
  const {say, mode, sensor, phase} = labels(language)
  const stage = drill.phase === 'ready' ? 0 : drill.phase === 'alert' ? 3 : 1 + Number(remaining <= entryDelay / 2)
  const steps = [{
    id:'signal', label:say('传感器触发','Sensor tripped'),
  }, {
    id:'entry', label:say('等待解除','Awaiting disarm'),
  }, {
    id:'alert', label:say('本地警报','Local alert'),
  }]
  const time = new Intl.DateTimeFormat(language === 'en' ? 'en' : 'zh-CN', {hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false})
  const incident = {
    arm:entry => say('模式切换为 ','Mode changed to ') + mode[entry.mode],
    sensor:entry => sensor[entry.sensor] + (entry.active ? say(' · 已触发',' · Tripped') : say(' · 已复位',' · Cleared')),
    alert:entry => say('本地警报 · ','Local alert · ') + sensor[entry.sensor],
    reset:() => say('演练已复位','Drill reset'),
  }
  return <div className="security-page">
    <section className="security-view">
      <header><Camera aria-hidden="true" size={21}/>
        <div><h2>{say('虚拟摄像机','Virtual camera')}</h2>
          <p>{say('仅本浏览器演练 · 使用模拟画面与设备','Browser-only drill with simulated footage and devices')}</p></div>
      </header>
      <div className="security-camera" data-phase={drill.phase} data-lit={drill.lights}>
        <div className="security-camera-gallery" aria-hidden="true"><div/><div/><div/></div>
        <div className="security-caption">
          <strong role={drill.phase === 'alert' ? 'alert' : 'status'}>{phase[drill.phase]}</strong>
          {drill.source && <span>{sensor[drill.source]}</span>}
          {drill.phase === 'entry' && <span role="timer">{Math.ceil(remaining / 1000)} s</span>}
        </div>
        <ol className="security-path" aria-label={say('模拟入侵路径','Simulated intrusion path')}>
          {steps.map((step, i) => <li key={step.id}
            aria-current={stage === i + 1 ? 'step' : undefined}
            data-reached={stage > i}>{step.label}</li>)}
        </ol>
      </div>
      <div className="security-device-strip">
        <button aria-pressed={drill.locked} disabled={drill.mode !== 'disarmed'} onClick={() => act('lock')}>
          <LockKeyhole size={16} aria-hidden="true"/>{drill.locked ? say('门锁已锁','Door locked') : say('门锁已开','Door unlocked')}
        </button>
        <button aria-pressed={drill.lights} disabled={drill.phase !== 'ready'} onClick={() => act('lights')}>
          <Lightbulb size={16} aria-hidden="true"/>{drill.lights ? say('灯光亮','Lights on') : say('灯光灭','Lights off')}
        </button>
        <button aria-pressed={sound === 'enabled'} disabled={sound === 'starting'} onClick={toggleSound}>
          {sound === 'enabled' ? <Volume2 size={16} aria-hidden="true"/> : <VolumeX size={16} aria-hidden="true"/>}
          {sound === 'enabled' ? say('低音量警报开启','Quiet siren on') : say('静音模式','Silent mode')}
        </button>
      </div>
      {sound === 'unavailable' && <p role="status" className="security-sound-note">{say('浏览器音频未启动。再次点击可重试。','Browser audio unavailable. Select Silent mode to retry.')}</p>}
    </section>
    <div className="security-controls">
      <section>
        <h2>{say('警戒模式','Arming mode')}</h2>
        <div className="security-modes" role="group" aria-label={say('警戒模式','Arming mode')}>
          {modes.map(name => <button key={name} aria-pressed={drill.mode === name}
            disabled={drill.phase !== 'ready' && name !== 'disarmed'}
            onClick={() => act('arm', {mode:name})}>{mode[name]}</button>)}
        </div>
        <p>{say(...modeRules[drill.mode])}</p>
        {drill.phase !== 'ready' && <button className="security-disarm" onClick={() => act('arm', {mode:'disarmed'})}>{say('解除警戒','Disarm')}</button>}
      </section>
      <section>
        <h2>{say('模拟传感器','Simulated sensors')}</h2>
        <div className="security-sensors" role="group" aria-label={say('模拟传感器','Simulated sensors')}>
          {sensors.map(name => {
            const Icon = sensorIcons[name]
            return <button key={name} aria-pressed={drill.sensors[name]} onClick={() => act('sensor', {sensor:name})}>
              <Icon size={18} aria-hidden="true"/><span>{sensor[name]}</span>
              <small>{drill.sensors[name] ? say('已触发','Tripped') : say('正常','Clear')}</small>
            </button>
          })}
        </div>
      </section>
      <section>
        <header><h2>{say('事件记录','Incident log')}</h2>
          <button onClick={() => act('reset')}>{say('重置演练','Reset drill')}</button>
        </header>
        {drill.log.length ? <ol className="security-log">{drill.log.map((item, i) => <li key={i}>
          <time dateTime={new Date(item.now).toISOString()}>{time.format(item.now)}</time>
          <span>{incident[item.type](item)}</span>
        </li>)}</ol> : <p>{say('本次会话暂无事件。','Events from this session will appear here.')}</p>}
      </section>
    </div>
  </div>
}
