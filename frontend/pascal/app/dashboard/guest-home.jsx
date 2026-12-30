import {useEffect, useState} from 'react'
import {LogOut} from 'lucide-react'
import {request} from '../client.mjs'
import {HavenBrand, HavenLanguage} from '../haven-brand'
import {savedLanguage, setDocumentLanguage, languageKey, localizedName} from '../language.mjs'
import {useDevices} from '../use-devices'
import {DeviceCard, describeDevice} from './device-card'
import {devices, rooms} from './model.mjs'
import './dashboard.css'
import './estate.css'
import './guest.css'

export default function GuestHome({account}) {
  const [language, setLanguage] = useState(savedLanguage)
  const [home, setHome] = useState(null)
  const [error, setError] = useState('')
  const [history, setHistory] = useState(null)
  const [runId, setRunId] = useState('')
  const [busy, setBusy] = useState(false)
  const say = (zh, en) => language === 'en' ? en : zh
  const live = useDevices()
  const actions = account.guest.actions
  const mayControl = actions.includes('control')
  const mayReadHistory = actions.includes('history')
  const run = home?.runs.find(item => item.id === runId)

  useEffect(() => {
    let disposed = false
    async function update() {
      try {
        const data = await request('/api/home')
        if (!disposed) setHome(data)
      } catch (problem) {
        if (!disposed && problem.status !== 401) setError('offline')
      }
    }
    void update()
    const timer = setInterval(update, 2000)
    return () => { disposed = true; clearInterval(timer) }
  }, [live.snapshot])
  useEffect(() => {
    setDocumentLanguage(language)
    try { localStorage.setItem(languageKey, language) } catch { /* session language */ }
  }, [language])

  function roomName(id) {
    return localizedName(rooms.find(room => room.id === id) || {name: id}, language)
  }
  function deviceName(id) {
    return localizedName(devices.find(device => device.id === id) || {name: id}, language)
  }
  async function runScene(id) {
    setBusy(true)
    setError('')
    try {
      const run = await request('/api/scenes/' + encodeURIComponent(id) + '/run', {method: 'POST', body: {}})
      setRunId(run.id)
    } catch {
      setError('scene')
    } finally {
      setBusy(false)
    }
  }
  async function loadHistory(id) {
    setError('')
    try {
      setHistory({id, items: await request('/api/devices/' + encodeURIComponent(id) + '/history')})
    } catch {
      setError('history')
    }
  }
  async function signOut() {
    try {
      await request('/api/session', {method: 'DELETE'})
      try { localStorage.setItem('haven-account', String(Date.now())) } finally { location.reload() }
    } catch {
      setError('sign-out')
    }
  }

  const errors = {
    offline: say('暂时无法读取设备。', 'Device information is temporarily unavailable.'),
    scene: say('无法运行场景，请重试。', 'Could not run the scene. Try again.'),
    history: say('无法读取记录，请重试。', 'Could not read history. Try again.'),
    'sign-out': say('退出失败，请重试。', 'Could not sign out. Try again.'),
  }
  const statuses = {
    succeeded: say('已完成', 'Completed'), skipped: say('已跳过', 'Skipped'),
    partial: say('部分完成', 'Partially completed'), failed: say('未完成', 'Failed'),
    timed_out: say('超时', 'Timed out'), rejected: say('已拒绝', 'Rejected'),
  }

  return <main className="guest-home">
    <header className="guest-home-header">
      <HavenBrand language={language}/>
      <HavenLanguage language={language} onChange={setLanguage}/>
      <button onClick={signOut}><LogOut size={16}/>{say('退出登录', 'Sign out')}</button>
    </header>
    <section className="guest-home-content">
      <h1>{say('访客权限', 'Guest access')} · {account.guest.label}</h1>
      <p>{say('到期', 'Expires')} · {new Date(account.guest.expiresAt).toLocaleString(language === 'en' ? 'en-GB' : 'zh-CN')}</p>
      {live.link !== 'connected' && <p role="status">{say('正在连接设备…', 'Connecting to devices…')}</p>}
      {error && <p role="alert">{errors[error]}</p>}
      {!home && !error && <p role="status">{say('正在读取设备…', 'Loading devices…')}</p>}
      {home && <>
        {home.layout.map(({room, deviceIds}) => {
          const climate = home.climate[room]
          return <section className="guest-room" key={room}>
            <h2>{roomName(room)}</h2>
            {climate && <p>{climate.offline ? say('传感器离线', 'Sensor offline') :
              climate.temperature + ' °C · ' + climate.humidity + '%'}</p>}
            <div className="guest-device-grid">{deviceIds.map(id => {
              const catalog = devices.find(device => device.id === id)
              const device = describeDevice({...catalog, id, name: deviceName(id)}, live, home.devices[id], language)
              return <DeviceCard key={id} device={device} readOnly={!mayControl || !!run && run.status === 'pending'}
                roomName={roomName(room)} history={mayReadHistory ? loadHistory : null}
                send={(id, key, value) => live.device(id).request(key, value)}/>
            })}</div>
          </section>
        })}
        {!!home.scenes.length && <section className="dash-panel guest-inline-panel">
          <header><h2>{say('共享场景', 'Shared scenes')}</h2></header>
          <div className="guest-scene-actions">{home.scenes.map(scene =>
            <button className="dash-primary" key={scene.id} disabled={busy || (!!runId && !run) || run?.status === 'pending'}
              onClick={() => runScene(scene.id)}>{localizedName(scene, language)}</button>
          )}</div>
          {runId && <p role="status">{run && statuses[run.status] || say('场景执行中…', 'Running scene…')}</p>}
        </section>}
      </>}
      {history && <section className="dash-panel guest-inline-panel">
        <header><h2>{deviceName(history.id)} · {say('访客操作记录', 'Guest command history')}</h2>
          <button onClick={() => setHistory(null)}>{say('关闭', 'Close')}</button></header>
        {history.items.length ? <ol>{history.items.map((entry, index) =>
          <li key={entry.requestId + '-' + index}>
            <time dateTime={entry.time}>{new Date(entry.time).toLocaleString()}</time> · {statuses[entry.status]}
          </li>)}
        </ol> : <p>{say('暂无访客操作。', 'No guest commands yet.')}</p>}
      </section>}
    </section>
  </main>
}
