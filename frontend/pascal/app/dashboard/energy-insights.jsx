import { useEffect, useState } from 'react'
import { BatteryCharging, ChartNoAxesCombined, CloudSun, Play, RotateCcw, OctagonAlert, Pause } from 'lucide-react'
import { request } from '../client.mjs'
import './energy-insights.css'

export const simulationClock = hour => {
  const minutes=Math.floor(hour*60)
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
}

export function EnergyInsights({ data, t, renderReplay }) {
  const [preview,setPreview] = useState(false)
  const [forecast,setForecast] = useState(null)
  const [frames,setFrames] = useState(null)
  const [index,setIndex] = useState(0)
  const [playing,setPlaying] = useState(false)
  const [error,setError] = useState('')
  const [loading,setLoading] = useState('')
  const frame=frames?.[index]
  const weather={clear:t('Clear','晴'),cloudy:t('Cloudy','多云'),rain:t('Rain','雨'),overcast:t('Overcast','阴')}
  const scene={
    Sleep:t('Sleep','睡眠'),Morning:t('Morning','早晨'),Away:t('Away','离家'),
    Home:t('Home','回家'),Evening:t('Evening','傍晚'),
  }
  const occupied={bedroom:t('Main bedroom','主卧'),kitchen:t('Kitchen','厨房'),living:t('Living room','客厅')}
  useEffect(()=>{
    if (!playing || !frames || index===frames.length-1) return
    const timer=setTimeout(()=>{
      setIndex(index+1)
      if (index+1===frames.length-1) setPlaying(false)
    },500)
    return ()=>clearTimeout(timer)
  },[playing,frames,index])

  async function load(kind) {
    setLoading(kind)
    setError('')
    try {
      const result=await request('/api/energy/'+kind)
      if (kind==='demo') {
        setFrames(result.frames)
        setIndex(0)
      } else setForecast(result)
    } catch {setError(t('Could not load this simulation. Try again.','无法加载模拟，请重试。'))}
    finally {setLoading('')}
  }

  const yesterday=data.days[data.day-1]
  const today=data.days[data.day]
  const unit=n=>n.toFixed(2)
  return <div className="energy-insights">
    <section className="dash-panel">
      <header><h2><ChartNoAxesCombined size={20}/>{t('Yesterday and today','昨日与今日')}</h2></header>
      <div className="insight-body">
        <dl className="insight-metrics">
          <div><dt>{t('Yesterday','昨日')}</dt><dd>{yesterday?unit(yesterday.usage)+' kWh':'—'}</dd></div>
          <div><dt>{t('Today so far','今日截至目前')}</dt><dd>{unit(today?.usage||0)} kWh</dd></div>
          <div><dt>{t('Saved today','今日节省')}</dt><dd>¥{unit(today?.savings||0)}</dd></div>
        </dl>
        {!yesterday && <p>{t('Yesterday appears after the first simulated midnight.','首次模拟午夜后显示昨日数据。')}</p>}
      </div>
    </section>
    <section className="dash-panel">
      <header>
        <h2><BatteryCharging size={20}/>{t('Six-hour forecast','六小时预测')}</h2>
        <button className="dash-primary" disabled={!!loading} onClick={()=>load('forecast')}>
          {forecast?t('Refresh forecast','刷新预测'):t('Calculate forecast','计算预测')}
        </button>
      </header>
      {forecast && <div className="insight-body">
        <p>{t('Uses current settings, weather and device loads.','根据当前设置、天气和设备负载估算。')}</p>
        <div className="insight-table"><table>
          <thead><tr>
            {[t('Time','时间'),t('Solar kW','光伏 kW'),t('Grid kW','电网 kW'),t('EV kW','电动车 kW'),t('Battery kWh','储能 kWh')].map(label=><th scope="col" key={label}>{label}</th>)}
          </tr></thead>
          <tbody>{forecast.hours.map(x=><tr key={x.hour}>
            <th scope="row">{simulationClock(x.hour)}</th><td>{unit(x.solarKW)}</td>
            <td>{unit(x.gridKW)}</td><td>{unit(x.evKW)}</td><td>{unit(x.batteryKWh)}</td>
          </tr>)}</tbody>
        </table></div>
        <p>{t('Negative grid power is export.','电网功率为负表示上网。')}</p>
      </div>}
    </section>
    <section className="dash-panel">
      <header><h2><OctagonAlert size={19}/>{t('Unusual energy use','异常用电')}</h2></header>
      <div className="insight-body">
        {data.anomalies?.length ? <ul>{data.anomalies.map(entry=><li key={entry.code+'-'+entry.at}>
          <strong>{entry.code==='load_limit'?t('Configured load limit exceeded','超过配置的负载上限'):t('High household load in Away mode','离家模式下住宅负载偏高')}</strong>
          <p>{entry.code==='load_limit'?t('Home and EV load','住宅及电动车负载'):t('Home load','住宅负载')} {unit(entry.kw)} kW · {t('Threshold','阈值')} {unit(entry.limit)} kW
            {' · '}<time dateTime={new Date(entry.at*1000).toISOString()}>{new Date(entry.at*1000).toLocaleTimeString()}</time></p>
        </li>)}</ul> : <p>{t('No unusual loads recorded.','暂无异常负载记录。')}</p>}
      </div>
    </section>
    <section className="dash-panel">
      <header>
        <h2><CloudSun size={20}/>{t('Replay a sample day','回放演示日')}</h2>
        {!frames && <button className="dash-primary" disabled={!!loading} onClick={()=>load('demo')}>{t('Load sample day','加载演示日')}</button>}
      </header>
      <div className="insight-body">
        <p>{t('A separate simulation with scripted weather, occupancy and scenes.','独立模拟预设的天气、人员状态与场景。')}</p>
        {frame && <>
          <div className="insight-actions dash-tools">
            <button onClick={()=>{if(index===frames.length-1)setIndex(0);setPlaying(!playing)}}>
              {playing?<Pause size={15}/>:<Play size={15}/>} {playing?t('Pause replay','暂停回放'):t('Play replay','播放回放')}
            </button>
            <button onClick={()=>{setIndex(0);setPlaying(false)}}><RotateCcw size={15}/>{t('Reset replay','重置回放')}</button>
            {renderReplay && <button aria-pressed={preview} onClick={()=>setPreview(!preview)}>
              {preview?t('End preview','结束预览'):t('Preview in 3D','三维预览')}
            </button>}
          </div>
          {preview && renderReplay && <div className="replay-house">{renderReplay(frame)}</div>}
          <label className="insight-time">{t('Simulated time','模拟时间')} <output>{simulationClock(frame.hour)}</output>
            <input type="range" min="0" max={frames.length-1} step="1" value={index}
              aria-valuetext={simulationClock(frame.hour)} onChange={event=>{setPlaying(false);setIndex(+event.target.value)}}/>
          </label>
          <dl className="insight-metrics">
            <div><dt>{t('Weather','天气')}</dt><dd>{weather[frame.weather]}</dd></div>
            <div><dt>{t('Occupancy','有人区域')}</dt><dd>{occupied[frame.room]||t('Away','离家')}</dd></div>
            <div><dt>{t('Scene','场景')}</dt><dd>{scene[frame.scene]}</dd></div>
            <div><dt>{t('Home load','住宅负载')}</dt><dd>{unit(frame.homeKW)} kW</dd></div>
            <div><dt>{t('Solar','光伏')}</dt><dd>{unit(frame.solarKW)} kW</dd></div>
            <div><dt>{t('Grid','电网')}</dt><dd>{unit(frame.gridKW)} kW</dd></div>
            <div><dt>{t('Battery','储能')}</dt><dd>{unit(frame.batteryKWh)} kWh</dd></div>
            <div><dt>{t('EV','电动车')}</dt><dd>{unit(frame.evKWh)} kWh · {unit(frame.evKW)} kW</dd></div>
          </dl>
        </>}
      </div>
    </section>
    {error && <p role="alert" className="dash-notice">{error}</p>}
  </div>
}
