import {useEffect, useState} from 'react'
import {request} from '../client.mjs'
import './residents.css'

export default function Residents({ say }) {
  const [people, setPeople] = useState([])
  const [editing, setEditing] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [version, reload] = useState(0)
  useEffect(() => {
    let active = true
    request('/api/residents').then((rows) => {
      if (active) { setPeople(rows); setLoaded(true) }
    }).catch(() => { if (active) setError('load') })
    return () => { active = false }
  }, [version])

  async function update(name, data, message) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setPeople(await request('/api/residents' + (name ? '/' + encodeURIComponent(name) : ''), {method:'POST', body:data}))
      setEditing('')
      if (!name) reload(v => v + 1)
      setNotice(message)
    } catch (e) {
      setError(e.status === 409 ? 'duplicate' : 'failed')
    } finally { setBusy(false) }
  }

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    const name = form.get('username')
    if (editing) void update(editing, { password }, say('密码已重置，原会话已退出。', 'Password reset. Previous sessions signed out.'))
    else void update('', { username: name, password }, say('已添加住户', 'Resident added') + ' · ' + name)
  }

  return <section className="dash-panel household">
    <header><h2>{say('用户管理', 'Manage users')}</h2><small>{say('住户账号', 'Resident accounts')} · {people.length}</small></header>
    <div className="member-body">
      <form key={editing + version} onSubmit={submit}>
        <h3>{editing ? say('重置密码', 'Reset password') + ' · ' + editing : say('添加住户', 'Add resident')}</h3>
        {!editing && <label>{say('账号', 'Username')}<input required name="username" autoComplete="off" pattern="[a-z][a-z0-9_\-]{1,30}" maxLength={31} />
          <small>{say('以小写字母开头，可用数字、下划线和短横线。', 'Start with a lowercase letter. Use lowercase letters, digits, _ or -.')}</small></label>}
        <label>{say('新密码', 'New password')}<input required type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} />
          <small>{say('至少 8 个字符', 'At least 8 characters')}</small></label>
        <button disabled={busy || !loaded} className="dash-primary">{editing ? say('重置密码', 'Reset password') : say('添加住户', 'Add resident')}</button>
        {editing && <button type="button" onClick={() => setEditing('')}>{say('取消', 'Cancel')}</button>}
        {error && <p role="alert">{error === 'duplicate' ? say('账号已存在。', 'That username is taken.') : say('操作失败，请重试。', 'Request failed. Try again.')}
          {error === 'load' && <button type="button" onClick={() => { setError(''); reload(version + 1) }}>{say('重试', 'Retry')}</button>}</p>}
        <p role="status">{notice}</p>
      </form>
      <div>
        <h3>{say('家庭成员', 'Household members')}</h3>
        {loaded && !people.length && <p>{say('暂无新增住户。', 'No additional residents yet.')}</p>}
        {people.map(({ name, enabled }) => <div className="member-row" key={name}>
          <div><strong>{name}</strong><small>{enabled ? say('已启用', 'Active') : say('已停用', 'Disabled')}</small></div>
          <button disabled={busy} onClick={() => { setEditing(name); setNotice(''); setError('') }}>{say('重置密码', 'Reset password')}</button>
          <button disabled={busy} onClick={() => update(name, { enabled: !enabled }, name + ' · ' + (enabled ? say('已停用', 'Disabled') : say('已启用', 'Enabled')))}>
            {enabled ? say('停用', 'Disable') : say('启用', 'Enable')}</button>
        </div>)}
      </div>
    </div>
  </section>
}
