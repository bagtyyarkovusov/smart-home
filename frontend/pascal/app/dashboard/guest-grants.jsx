import {useEffect, useState} from 'react'
import {request} from '../client.mjs'
import {devices, rooms} from './model.mjs'
import './guest.css'

const checkboxes = [
  ['control', '操作设备', 'Control devices'],
  ['history', '查看访客操作记录', 'Read guest command history'],
  ['scenes', '运行范围内的共享场景', 'Run in-scope shared scenes'],
]

export default function GuestGrants({say}) {
  const [grants, setGrants] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [credentials, setCredentials] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [controls, setControls] = useState(false)
  function roomName(key) {
    const item = rooms.find(room => room.id === key)
    return item ? say(item.name, item.english) : key
  }
  function deviceName(key) {
    const item = devices.find(device => device.id === key)
    return item ? say(item.name, item.english) : key
  }
  async function load() {
    setError('')
    try {
      const [options, rows] = await Promise.all([request('/api/guests/options'), request('/api/guests')])
      setCatalog(options)
      setGrants(rows)
    } catch {
      setError('load')
    }
  }
  useEffect(() => { void load() }, [])

  async function create(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    if (!fields.getAll('rooms').length && !fields.getAll('devices').length) {
      setError('scope')
      return
    }
    setBusy(true)
    setError('')
    setCredentials(null)
    try {
      const result = await request('/api/guests', {method: 'POST', body: {
        label: fields.get('label'), minutes: Number(fields.get('minutes')),
        rooms: fields.getAll('rooms'), devices: fields.getAll('devices'), actions: fields.getAll('actions'),
      }})
      setGrants(old => [result.grant, ...old])
      setCredentials(result.credentials)
      form.reset()
      setControls(false)
    } catch {
      setError('save')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(id) {
    setBusy(true)
    setError('')
    try {
      const updated = await request('/api/guests/' + encodeURIComponent(id), {method: 'DELETE'})
      setGrants(rows => rows.map(row => row.username === id ? updated : row))
      if (credentials?.username === id) setCredentials(null)
    } catch {
      setError('save')
    } finally {
      setBusy(false)
    }
  }

  return <section className="dash-panel guest-panel">
    <header><h2>{say('访客权限', 'Guest access')}</h2></header>
    {catalog && <form onSubmit={create}>
      <label>{say('访客名称', 'Guest name')}
        <input name="label" required maxLength={48} autoComplete="off"/>
      </label>
      <label>{say('有效期', 'Expires after')}
        <select name="minutes" defaultValue="60">
          <option value="30">{say('30 分钟', '30 minutes')}</option>
          <option value="60">{say('1 小时', '1 hour')}</option>
          <option value="240">{say('4 小时', '4 hours')}</option>
          <option value="1440">{say('1 天', '1 day')}</option>
          <option value="10080">{say('7 天', '7 days')}</option>
        </select>
      </label>
      <fieldset><legend>{say('房间内所有可共享设备', 'All shareable devices in selected rooms')}</legend>
        {catalog.rooms.map(key => <label key={key}><input type="checkbox" name="rooms" value={key}/>{roomName(key)}</label>)}
      </fieldset>
      <details><summary>{say('选择单独的设备', 'Choose individual devices')}</summary>
        <fieldset aria-label={say('单独的设备', 'Individual devices')}>{Object.keys(catalog.devices).map(key =>
          <label key={key}><input type="checkbox" name="devices" value={key}/>
            {deviceName(key)} · {roomName(catalog.devices[key])}
          </label>
        )}</fieldset>
      </details>
      <fieldset><legend>{say('附加权限', 'Optional permissions')}</legend>
        {checkboxes.map(([key, zh, en]) => <label key={key}>
          <input type="checkbox" name="actions" value={key} disabled={key === 'scenes' && !controls}
            onChange={event => { if (key === 'control') setControls(event.target.checked) }}/>
          {say(zh, en)}
        </label>)}
      </fieldset>
      <button className="dash-primary" disabled={busy}>{say('创建访客账号', 'Create guest sign-in')}</button>
    </form>}
    {credentials && <div className="guest-credentials" role="status">
      <strong>{say('将以下登录信息交给访客。关闭后无法再次查看密码。', 'Share this sign-in with your guest. The password is shown once.')}</strong>
      <div>{say('用户名', 'Username')} <code>{credentials.username}</code></div>
      <div>{say('密码', 'Password')} <code>{credentials.password}</code></div>
      <button onClick={() => setCredentials(null)}>{say('完成', 'Done')}</button>
    </div>}
    {error && <p role="alert">
      {error === 'scope' ? say('请选择房间或设备。', 'Choose at least one room or device.') :
        say('无法更新访客权限，请重试。', 'Could not update guest access. Try again.')}
      {error === 'load' && <button onClick={load}>{say('重试', 'Retry')}</button>}
    </p>}
    {grants?.map(row => {
      const active = row.status === 'active' && Date.parse(row.expiresAt) > Date.now()
      return <div className="member" key={row.username}>
        <div><strong>{row.label}</strong><small>{row.username} · {row.devices.length} {say('台设备', 'devices')}</small>
          <small>{row.status === 'revoked' ? say('已撤销', 'Revoked') : active
            ? say('到期', 'Expires') + ' · ' + new Date(row.expiresAt).toLocaleString()
            : say('已过期', 'Expired')}</small>
        </div>
        {active && <button onClick={() => revoke(row.username)} disabled={busy}>{say('撤销权限', 'Revoke access')}</button>}
      </div>
    })}
    {grants?.length === 0 && <p>{say('暂无访客账号。', 'No guest sign-ins yet.')}</p>}
  </section>
}
