import {visiblePreset} from './automation.mjs'
import { useState } from 'react'
import { Clock3, Copy, Pencil, Play, Star, Undo2 } from 'lucide-react'
import { request } from '../client.mjs'
import { copy } from './automation-copy.mjs'

const deviceIds = devices => devices.map(d => d.id)

function ActionList({ actions, devices, text }) {
  const { t, deviceName, label, value } = text
  return <ol>{actions.map(({ deviceId, capability, value: target, delay }, i) =>
    <li key={i}>{deviceName(deviceId)} · {label(capability)} · {value(capability, target)}
      {delay > 0 && ' · +' + delay + 's'}
      {!devices.some(d => d.id === deviceId) && t('（未布放）', ' (unplaced)')}
    </li>)}</ol>
}

export function RestoreSettings({ last, devices, text, refresh }) {
  const { t } = text
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!last.restore?.length) return null
  async function restore() {
    setBusy(true)
    setError('')
    try {
      await request('/api/scenes/' + last.id + '/restore', {
        method: 'POST', body: { confirm: true, deviceIds: deviceIds(devices) },
      })
      await refresh()
    } catch (e) {
      setError(e.status === 409 ? t('设置已变更或有场景正在运行，请刷新。', 'Settings changed or another scene is running. Refresh to check.') : e.message)
    } finally { setBusy(false) }
  }
  return confirm ? <div className="ha-strip ha-restore">
    <b>{t('恢复这些已确认的设置？', 'Restore these confirmed settings?')}</b>
    <ActionList actions={last.restore} devices={devices} text={text} />
    {error && <p role="alert">{error}</p>}
    <div className="ha-tools">
      <button onClick={() => setConfirm(false)} disabled={busy}>{t('取消', 'Cancel')}</button>
      <button className="ha-primary" onClick={restore} disabled={busy}>{t('确认恢复', 'Confirm restore')}</button>
    </div>
  </div> : <button onClick={() => setConfirm(true)}><Undo2 size={15} />{t('恢复先前设置', 'Restore previous settings')}</button>
}

function Schedule({ scene, saved, text, devices, execute, busy, close }) {
  const { t, name } = text
  const [time, setTime] = useState(saved?.time || '19:00')
  const zone = saved?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  function save(remove) {
    execute(async () => {
      await request('/api/scenes/' + scene.id + '/schedule', remove ? { method: 'DELETE' } : {
        method: 'PUT', body: { time, zone, deviceIds: deviceIds(devices) },
      })
      close()
    })
  }
  return <form className="ha-strip ha-schedule" onSubmit={e => { e.preventDefault(); save(false) }}>
    <b>{name(scene)} · {t('每天', 'Daily')} · {zone}</b>
    <p>{t('服务器在线时，即使关闭页面也会运行。', 'Runs while the server is online, even with this page closed.')}</p>
    <div className="ha-tools">
      <input aria-label={t('每天运行时间', 'Daily run time')} type="time" required value={time} onChange={e => setTime(e.target.value)} />
      <button className="ha-primary" disabled={busy}>{t('保存定时', 'Save schedule')}</button>
      {saved && <button type="button" disabled={busy} onClick={() => save(true)}>{t('取消定时', 'Remove schedule')}</button>}
      <button type="button" onClick={close}>{t('关闭', 'Close')}</button>
    </div>
  </form>
}

export function PresetList({ scope, home, text, devices, refresh, runScene, edit, admin, compact = false }) {
  const { t, name, roomName, label, value } = text
  const [selected, select] = useState('')
  const [scheduling, schedule] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const starred = scene => home.favorites.includes(scene.id)
  const scenes = home.scenes.filter(s => s.room === scope && visiblePreset(s,admin))
    .sort((a, b) => Number(starred(b)) - Number(starred(a)))
  const current = scenes.find(s => s.id === selected) || scenes[0]
  async function execute(action, reload = true) {
    setBusy(true)
    setError('')
    try {
      await action()
      if (reload) await refresh()
    } catch (err) {
      setError(err.status === 409 ? t('已有场景正在运行，请稍后重试。', 'Another scene is running. Try again shortly.') : err.message)
    } finally { setBusy(false) }
  }
  if (!current) return null
  return <>
    {error && <p role="alert">{error}</p>}
    {compact && <select className="ha-pick" aria-label={t('选择房间预设', 'Choose room preset')}
      value={current.id} onChange={e => select(e.target.value)}>
      {scenes.map(s => <option key={s.id} value={s.id}>{starred(s) ? '★ ' : ''}{name(s)}</option>)}
    </select>}
    {(compact ? [current] : scenes).map(scene => {
      const c = scene.condition
      const active = scene.actions.filter(a => devices.some(d => d.id === a.deviceId))
      const personal = home.personal.includes(scene.id)
      const saved = home.schedules[scene.id]
      const favorite = starred(scene)
      const run = home.runs[0]
      const canSchedule = !scene.actions.some(a => a.capability === 'occupied')
      return <article className="ha-preset" key={scene.id}>
        <div className="ha-info">
          {!compact && <h3>{name(scene)} <small>{personal ? t('个人', 'Personal') : t('共享', 'Shared')}</small></h3>}
          {saved && <div className="ha-condition">{t('每天 ', 'Daily ')}{saved.time} · {saved.zone}</div>}
          {c && <div className="ha-condition">{roomName(c.room)} · {label(c.metric)} {c.op} {value(c.metric, c.value)}</div>}
          <details>
            <summary>{t('预览', 'Preview')} · {active.length} {t('个可用动作', active.length === 1 ? 'available action' : 'available actions')}
              {scene.actions.length !== active.length && ' · ' + t('含未布放设备', 'Some devices unplaced')}</summary>
            <ActionList actions={scene.actions} devices={devices} text={text} />
          </details>
        </div>
        <div className="ha-tools">
          <button aria-pressed={favorite} aria-label={t('收藏 ', 'Favorite ') + name(scene)} title={t('收藏', 'Favorite')} disabled={busy}
            onClick={() => execute(() => request('/api/scenes/' + scene.id + '/favorite', { method: 'PUT', body: { favorite: !favorite } }))}>
            <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          {!compact && <>
            {(admin || personal) && <button aria-label={t('编辑 ', 'Edit ') + name(scene)} onClick={() => edit(scene)}>
              <Pencil size={14} />{t('编辑', 'Edit')}</button>}
            <button aria-label={t('复制 ', 'Duplicate ') + name(scene)} onClick={() => edit({
              ...scene, id: crypto.randomUUID(), name: scene.name.slice(0, 36) + ' 副本', english: 'Copy of ' + scene.english.slice(0, 32),
            })}><Copy size={14} />{t('复制', 'Duplicate')}</button>
            {(canSchedule || saved) && <button aria-label={t('定时 ', 'Schedule ') + name(scene)} disabled={!saved && !active.length}
              aria-expanded={scheduling === scene.id} onClick={() => schedule(scheduling === scene.id ? '' : scene.id)}>
              <Clock3 size={14} />{t('定时', 'Schedule')}</button>}
          </>}
          <button className="ha-primary" aria-label={t('运行 ', 'Run ') + name(scene)} onClick={() => execute(() => runScene(scene), false)}
            disabled={busy || !active.length || run?.status === 'pending'}><Play size={14} />{t('运行', 'Run')}</button>
        </div>
        {scheduling === scene.id && <Schedule {...{ scene, saved, text, devices, execute, busy }} close={() => schedule('')} />}
        {compact && run?.sceneId === scene.id && <small role="status">
          {name(run)} · {label(run.status)} · {run.actions.filter(a => a.status === 'succeeded').length}/{run.actions.length}
        </small>}
      </article>
    })}
  </>
}

export function RoomPresets(props) {
  const { home, devices, room, language } = props
  if (!room || !home?.scenes.some(s => s.room === room)) return null
  const text = copy(language, devices)
  return <section className="haven-auto ha-compact" aria-label={text.t('房间预设', 'Room presets')}>
    <PresetList key={room} {...props} scope={room} text={text} compact />
  </section>
}
