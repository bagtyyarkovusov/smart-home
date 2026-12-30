import {useEffect, useRef, useState} from 'react'
import {request} from '../client.mjs'

function targets(values) {
  return values.temperature + ' °C · ' + values.humidity + '%'
}

export default function Comfort({scope, text}) {
  const {t, roomName} = text
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)
  const path = '/api/comfort/' + encodeURIComponent(scope)

  useEffect(() => {
    let active = true
    async function load() {
      const revision = version.current
      try {
        const rooms = await request('/api/comfort')
        if (active && version.current === revision) setData(rooms[scope])
      } catch {
        if (active && version.current === revision) setError('load')
      }
    }
    void load()
    const timer = setInterval(load, 3000)
    return () => { active = false; clearInterval(timer) }
  }, [scope])

  async function update(method, body, suffix = '') {
    version.current += 1
    setBusy(true)
    setError('')
    try {
      setData(await request(path + suffix, {method, body}))
    } catch (problem) {
      if (problem.status === 409) {
        setError('stale')
        try { setData((await request('/api/comfort'))[scope]) } catch { setError('load') }
      } else setError('save')
    } finally {
      version.current += 1
      setBusy(false)
    }
  }

  const preference = data?.preference
  const proposal = data?.proposal

  return <section className="ha-panel">
    <header className="ha-bar"><h2>{roomName(scope)} · {t('舒适偏好', 'Comfort preferences')}</h2></header>
    {error && <p role="alert">{error === 'stale' ?
      t('提案已更新，请重新确认。', 'The proposal changed. Review the new targets before consenting.') :
      t('暂时无法更新舒适偏好，请重试。', 'Could not update preferences. Try again.')}</p>}
    {!data && !error && <p role="status">{t('正在读取偏好…', 'Loading preferences…')}</p>}
    {data && <>
      <form className="ha-fields" key={preference ? targets(preference) : 'unset'} onSubmit={event => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        void update('PUT', {temperature: Number(values.get('temperature')), humidity: Number(values.get('humidity'))})
      }}>
        <label>{t('偏好温度 °C', 'Preferred temperature °C')}
          <input name="temperature" type="number" min="18" max="28" step="1" required defaultValue={preference?.temperature ?? 24}/>
        </label>
        <label>{t('偏好湿度 %', 'Preferred humidity %')}
          <input name="humidity" type="number" min="40" max="65" step="1" required defaultValue={preference?.humidity ?? 55}/>
        </label>
        <button className="ha-primary" disabled={busy}>{t('保存偏好', 'Save preference')}</button>
        {preference && <button type="button" disabled={busy} onClick={() => update('DELETE')}>{t('退出协商', 'Withdraw preference')}</button>}
      </form>
      {data.applied && <p>{t('当前共享目标', 'Active shared targets')} · <strong>{targets(data.applied)}</strong></p>}
      {proposal ? <div className="ha-strip">
        <b>{t('建议共享目标', 'Proposed shared targets')} · {targets(proposal.target)}</b>
        <p>{t('已同意', 'Consented')} · {proposal.accepted} / {proposal.participants}</p>
        {proposal.mayConsent && <button type="button" disabled={busy} onClick={() => update(
          'POST', {revision: proposal.revision, accept: !proposal.acceptedByYou}, '/consent'
        )}>{proposal.acceptedByYou ? t('撤回同意', 'Withdraw consent') : t('同意此目标', 'Consent to these targets')}</button>}
      </div> : <p>{t('至少两位住户提交房间偏好后可协商。', 'Shared targets need preferences from at least two household members.')}</p>}
    </>}
  </section>
}
