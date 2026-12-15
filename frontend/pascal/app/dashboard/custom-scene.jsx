import { useState } from 'react'
import { deviceId } from '../scene.mjs'
import { localizedName } from '../language.mjs'

export default function CustomScene({ scene, existingNames, onSave, onClose, language, t, devices }) {
  const [name, setName] = useState(scene?.name || '')
  const [actions, setActions] = useState(() => ({
    ...Object.fromEntries(Object.entries(scene?.changes || {}).filter(([, value]) => typeof value.on === 'boolean').map(([id, value]) => [id, value.on ? 'on' : 'off'])),
    ...(scene?.lamp == null ? {} : { [deviceId]: scene.lamp ? 'on' : 'off' }),
  }))
  const [curtains, setCurtains] = useState(() => Object.fromEntries(
    Object.entries(scene?.changes || {}).filter(([, value]) => typeof value.opening === 'number')
      .map(([id, value]) => [id, String(value.opening)]),
  ))
  const [error, setError] = useState('')

  function save(event) {
    event.preventDefault()
    const title = name.trim()
    if (!title) { setError(t('请输入场景名称。')); return }
    if (existingNames.includes(title)) { setError(t('此场景名称已存在。')); return }
    const changes = {}
    let lamp
    for (const [id, action] of Object.entries(actions)) {
      if (!action) continue
      if (id === deviceId) lamp = action === 'on'
      else changes[id] = { on: action === 'on' }
    }
    for (const [id, opening] of Object.entries(curtains)) {
      if (opening !== '') changes[id] = { opening: Number(opening) }
    }
    if (lamp == null && !Object.keys(changes).length) { setError(t('请至少设置一个设备动作。')); return }
    onSave({ id: scene?.id || crypto.randomUUID(), name: title, lamp, changes })
  }

  return <form className="dash-custom-form" onSubmit={save} aria-label={t("自定义场景表单")}>
    <label>{t('场景名称')}<input required autoFocus maxLength="20" value={name} placeholder={t("例如：做饭")} onChange={(event) => setName(event.target.value)} /></label>
    <div className="dash-scene-fields">
      {devices.filter(({ on }) => typeof on === 'boolean').map(({ id, ...device }) => <label key={id}>{localizedName(device, language)}
        <select value={actions[id] || ''} onChange={(event) => setActions({ ...actions, [id]: event.target.value })}>
          <option value="">{t('保持现状')}</option><option value="on">{t('开启')}</option><option value="off">{t('关闭')}</option>
        </select>
      </label>)}
      {devices.filter(({ type }) => type === 'Curtains').map((device) => <label key={device.id}>{localizedName(device, language)}
        <select value={curtains[device.id] ?? ''} onChange={(event) => setCurtains({ ...curtains, [device.id]: event.target.value })}>
          <option value="">{t('保持现状')}</option>
          {[...new Set([0, 25, 50, 75, 100, ...(curtains[device.id] ? [Number(curtains[device.id])] : [])])].sort((a, b) => a - b)
            .map((value) => <option key={value} value={value}>{value}% {language === 'en' ? 'open' : '开合'}</option>)}
        </select>
      </label>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="dash-scene-actions">
      <button className="dash-primary" type="submit">{t('保存自定义场景')}</button>
      <button type="button" onClick={onClose}>{t('取消')}</button>
    </div>
  </form>
}
