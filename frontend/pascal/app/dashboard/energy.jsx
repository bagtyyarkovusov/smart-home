import {useCallback, useEffect, useRef, useState} from 'react'
import {BatteryCharging, Car, ChevronDown, ChevronUp, House, ScanLine, Square, Sun, UtilityPole, Zap} from 'lucide-react'
import {request} from '../client.mjs'
import {localizedName} from '../language.mjs'
import {devices, rooms} from './model.mjs'
import './energy.css'
import {EnergyInsights} from './energy-insights'

export function useEnergy() {
  const [data,setData] = useState(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const seq = useRef(0), writing = useRef(false)
  const act = useCallback(async body => {
    if (writing.current) return
    const id = ++seq.current
    if (body) { writing.current=true; setBusy(true); setError('') }
    try {
      const result = await request('/api/energy', body ? {method:'POST',body} : {})
      if (id === seq.current) {
        setData(result)
        setError(prev => result.arrival === 'failed' ? 'arrival' : prev === 'offline' ? '' : prev)
      }
      return result
    } catch (e) {
      if (id === seq.current) setError(e.status ? e.message : 'offline')
    } finally {
      if (body) { writing.current=false; setBusy(false) }
    }
  },[])
  const phase = data?.garage.vehiclePhase
  const moving = Boolean(data?.garage.motion || (phase && phase !== 'parked' && phase !== 'away' && !data.garage.vehiclePaused))
  useEffect(() => {
    let stopped=false, timer
    async function poll() {
      await act()
      if (!stopped) timer=setTimeout(poll,moving ? 160 : 2000)
    }
    poll()
    return () => { stopped=true; clearTimeout(timer) }
  },[act,moving])
  return {data,busy,act,error}
}

const hours = Array.from({length:24}, (_,i)=>i)
const clock = h => String(Math.floor(h)).padStart(2,'0')+':'+String(Math.floor(h*60)%60).padStart(2,'0')
const kw = n => Math.abs(n)<1 ? Math.round(Math.abs(n)*1000)+' W' : Math.abs(n).toFixed(2)+' kW'

function Flow({d,t}) {
  const battery = d.batteryKW, grid = d.gridKW
  return <section className="dash-panel">
    <header><h2>{t('Power flow','实时能量流')}</h2><small>{t('Solar array','光伏阵列')} · {d.peak} kWp</small></header>
    <div className="energy-flow">
      {[
        [Sun, t('Solar','光伏'), d.solarKW,'↓'],
        [UtilityPole, grid < 0 ? t('Export','上网') : t('Import','购电'), grid, grid < 0 ? '←' : '→'],
        [House,t('Home','住宅'),d.homeKW],
        [Car,t('EV','电动车'),d.evKW,'→'],
        [BatteryCharging,t('Battery','储能')+' · '+d.batteryPct.toFixed(1)+'%',battery,battery > 0 ? '↑' : '↓'],
      ].map(([Icon,label,value,arrow],i)=><div key={i}>
        <Icon size={28} strokeWidth={1.7}/>{label}<strong>{kw(value)}</strong>
        {arrow && <i data-active={!!value}>{value ? arrow : '·'}</i>}
      </div>)}
    </div>
    <footer>13.5 kWh · 5 kW · {t('Reserve','保留电量')} {d.reserve}% · {t('Ceiling','上限')} 95% · {t('Efficiency','效率')} 90%</footer>
  </section>
}

function Usage({d,t,language}) {
  const [days,setDays]=useState(1)
  const [group,setGroup]=useState('rooms')
  const yesterday=d.days[d.day-1]?.roomCost
  const history=Array.from({length:days},(_,i)=>d.days[d.day-days+1+i])
  const total=key=>history.reduce((sum,entry)=>sum+(entry?.[key]||0),0)
  const breakdown={}
  const roomCost={}
  for (const entry of history) {
    for (const [id,total] of Object.entries(entry?.roomCost||{})) {
      roomCost[id]=(roomCost[id]||0)+total.cost
    }
    for (const [id,n] of Object.entries(entry?.[group]||{})) breakdown[id]=(breakdown[id]||0)+n
  }
  if (days===1 && group==='rooms' && yesterday) {
    for (const id of Object.keys(yesterday)) breakdown[id] ??= 0
  }
  const values=days===1 ? d.hours : history.map(x=>x?.usage||0)
  const max=Math.max(...values,.00001)
  const unit=n=>n>0 && n<.01 ? '<0.01' : n.toFixed(2)
  const [point,setPoint]=useState(null)
  const caption=i=>days===1 ? clock(i) : t('Day ','第')+(d.day-days+1+i)+t('','天')
  function name(id) {
    if(id==='garage') return t('Garage','车库')
    if(id==='ev') return t('EV charger','充电桩')
    const row=(group==='rooms' ? rooms : devices).find(r=>r.id===id)
    return row ? localizedName(row,language) : id
  }
  return <section className="dash-panel">
    <header><h2>{t('Consumption','用电统计')}</h2>
      <div className="dash-tools">{[[1,t('Today','今日')],[7,t('7 days','近7天')],[30,t('30 days','近30天')]].map(([n,title])=>
        <button key={n} aria-pressed={n===days} onClick={()=>{ setDays(n); setPoint(null) }}>{title}</button>)}</div>
    </header>
    <div className="energy-stats">
      <div>
        <div className="energy-totals">
          {[[t('Used','总用电'),unit(total('usage'))+' kWh'],[t('Generated','发电量'),unit(total('solar'))+' kWh'],
            [t('Grid cost','购电成本'),'¥'+unit(total('cost'))],[t('Saved','节省'),'¥'+unit(total('savings'))]].map(([label,n])=>
            <span key={label}>{label}<strong>{n}</strong></span>)}
        </div>
        <div className="energy-bars">{values.map((value,i)=>{
          const label=caption(i)+' · '+unit(value)+' kWh'
          return <button key={i} aria-label={label} aria-pressed={point===i} disabled={days>1 && d.day-days+1+i<1}
            onClick={()=>setPoint(i)} onFocus={()=>setPoint(i)} onMouseEnter={()=>setPoint(i)}>
            <span style={{height:(value/max*100)+'%'}}/>
          </button>
        })}</div>
        <div className="energy-axis">{(days===1 ? ['00','06','12','18','24'] : [t('Earlier','此前'),t('Today','今天')]).map(x=><span key={x}>{x}</span>)}</div>
        <output>{point===null ? t('Choose a bar for details','选择柱形查看读数') : caption(point)+' · '+unit(values[point])+' kWh'}</output>
      </div>
      <div>
        <div className="dash-tools">{[['rooms',t('By room','按房间')],['devices',t('By device','按设备')]].map(([id,title])=>
          <button key={id} aria-pressed={group===id} onClick={()=>setGroup(id)}>{title}</button>)}</div>
        {!total('usage') && <p>{t('Waiting for the first reading…','等待首次读数…')}</p>}
        {Object.entries(breakdown).sort((a,b)=>b[1]-a[1]).map(([id,n])=>
          <div key={id} className="energy-line"><span>{name(id)}</span><strong>{unit(n)} kWh{group==='rooms' && id in roomCost && ' · ¥'+unit(roomCost[id])}</strong>
          {days===1 && group==='rooms' && yesterday?.[id] && <small>
            {t('Yesterday','昨日')} ¥{unit(yesterday[id].cost)}
          </small>}
          <progress max={total('usage')||1} value={n}/></div>)}
      </div>
    </div>
    <footer>{t('Savings compare the same load at grid prices. Export earns no credit. Room cost allocates grid imports by each room’s share of the load.','按相同负载全部购电计算节省费用，不计上网收益。房间成本按用电占比分摊购电费用。')} · ¥{d.price.toFixed(2)}/kWh</footer>
  </section>
}

function Garage({d,t,admin,act,select,toggle,preview}) {
  const g=d.garage
  const inTransit=g.vehiclePhase!=='parked' && g.vehiclePhase!=='away'
  const blocked=d.fault || g.obstructed
  const label=d.fault ? t('Motor fault','电机故障') : g.motion===1 ? t('Opening','开启中') : g.motion===-1 ?
    t('Closing','关闭中') : g.open ? t('Open','已开启') : g.position ? t('Stopped','已停止') : t('Closed','已关闭')
  const phase={
    parked:t('Parked','已停放'),
    away:t('Vehicle away','车辆不在'),
    arriving:t('Arriving','驶入中'),
    reversing:t('Reversing out','正在倒出'),
    'pulling-away':t('Departing','正在驶离'),
  }[g.vehiclePhase]
  const reason=d.fault ? t('Clear the motor fault to resume.','清除电机故障后继续。') :
    g.obstructed ? t('Clear the obstruction to close the door or move the vehicle.','清除障碍物后才能关门或移动车辆。') :
    inTransit ? t('Wait for the vehicle to finish moving.','请等待车辆行驶完成。') :
    g.connected ? t('Disconnect the charger before departing.','驶离前请断开充电桩。') :
    !g.open ? t('Open the door fully before moving the vehicle.','移动车辆前请完全打开车库门。') : null
  const percent=Math.round(g.position*100)
  return <>
    <div className="garage-stage">
      <div className="garage-viewport">
        {preview}
        <div className="garage-view-status">
          <span><ScanLine size={17}/>{g.obstructed ? t('Driveway blocked','车道有障碍') : t('Driveway clear','车道畅通')}</span>
          <span>{g.vehiclePaused ? t('Vehicle paused','车辆已暂停') : phase}</span>
        </div>
      </div>
      <section className="garage-operation" aria-label={t('Garage door','车库门')}>
        <header><h2>{t('Garage door','车库门')}</h2><strong role="status">{label}</strong></header>
        <p className="garage-percent">{percent}<small>%</small></p>
        <div className="garage-scale" role="progressbar" aria-label={t('Door opening','门开启百分比')}
          aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          {Array.from({length:40}, (_,i)=><i key={i} data-active={(i+1)*2.5<=percent}/>)}
        </div>
        <div className="garage-actions">
          <button disabled={d.fault||g.open||!!g.motion} onClick={()=>act({door:'open'})}><ChevronUp size={16}/>{t('Open','开门')}</button>
          <button disabled={!g.motion} onClick={()=>act({door:'stop'})}><Square size={12}/>{t('Stop','停止')}</button>
          <button disabled={blocked||inTransit||!g.position||!!g.motion} onClick={()=>act({door:'close'})}><ChevronDown size={16}/>{t('Close','关门')}</button>
        </div>
        <div className="garage-simulation energy-controls">
          <button disabled={!g.open||blocked||g.connected||inTransit} onClick={()=>act({vehicle:g.parked?'depart':'arrive'})}>{g.parked?t('Depart','驶离'):t('Arrive','驶入')}</button>
          {reason && <p className="garage-reason">{reason}</p>}
          {admin && <>{toggle('obstructed',t('Simulate obstruction','模拟障碍物'))}{toggle('fault',t('Simulate motor fault','模拟电机故障'))}</>}
          {toggle('comingHome',t('Run Home scene on arrival','驶入时执行回家场景'))}
        </div>
      </section>
    </div>
    <section className="dash-panel">
      <header><h2>{t('EV charger','电动车充电桩')}</h2><strong>{kw(d.evKW)}</strong></header>
      <div className="energy-controls">
        <strong>{d.evPct.toFixed(1)}% · 60 kWh</strong><progress value={d.evPct} max="100"/>
        <p>{g.charging ? t('Charging','充电中') : !g.parked ? phase : !g.connected ? t('Disconnected','已断开') :
          d.evPct>=d.target ? t('Target reached','已达目标') : d.mode==='away' ? t('Paused in Away mode','离家模式暂停充电') :
          d.schedule && !g.inWindow ? t('Waiting for charging window','等待充电时段') :
          d.homeKW>=d.limit ? t('Load limit reached','已达负载上限') : t('Waiting for surplus solar','等待光伏余电')}</p>
        <button className="dash-primary" disabled={!g.parked} onClick={()=>act({enabled:!d.enabled})}>{d.enabled?t('Disconnect','断开充电'):t('Enable charging','启用充电')}</button>
        {select('target',t('Charge target','目标电量'),[50,60,70,80,90,100],v=>v+'%')}
        {select('charger',t('Max power','最大功率'),[1,2,3,4,5,6,7],v=>v+' kW')}
        {toggle('solarOnly',t('Surplus solar only','仅使用剩余光伏电力'))}
        {toggle('schedule',t('Scheduled charging','定时充电'))}
        {d.schedule && <>{select('start',t('From','开始时间'),hours,clock)}{select('end',t('Until','结束时间'),hours,clock)}</>}
      </div>
    </section>
  </>
}

export function EnergyPage({energy,language,admin,garage,preview,renderReplay}) {
  const t=(en,zh)=>language==='en'?en:zh
  const {data:d,act,busy,error}=energy
  if (!d) return <p role="status">{error ? t('Cannot load simulation. Retrying…','无法加载模拟，正在重试…') : t('Loading simulation…','正在加载模拟…')}</p>
  const modes={
    balanced:[t('Balanced','均衡'),t('Store excess solar and draw from the battery before importing.','光伏余电存入电池，优先使用电池再购电。')],
    eco:[t('Eco','节能'),t('EV capped at 3 kW. Battery serves the house only.','电动车限功率 3 kW，储能电池仅供住宅使用。')],
    solar:[t('Solar','光伏优先'),t('Charge the car only with surplus solar.','电动车仅使用光伏余电充电。')],
    'battery-saver':[t('Battery saver','电池保护'),t('Keep at least 60% in reserve when available.','可用时至少保留 60% 电量。')],
    away:[t('Away','离家'),t('Run Away and pause EV charging until you switch modes.','执行离家场景，切换模式后恢复充电。')],
    backup:[t('Backup','备用电源'),t('Save all battery power for backup.','保留全部电池电量作为备用电源。')],
  }
  function select(key,title,choices,label=String,active=true) {
    const current=key==='hour'? Math.floor(d.hour):d[key]
    const values=choices.includes(current)?choices:[current,...choices]
    return <label>{title}
    <select disabled={!active} value={current} onChange={e=>act({[key]:typeof choices[0]==='number'?Number(e.target.value):e.target.value})}>
      {values.map(value=><option key={value} value={value}>{label(value)}</option>)}
    </select></label>
  }
  const toggle=(key,title)=><label>{title}<input type="checkbox" checked={d[key]} onChange={e=>act({[key]:e.target.checked})}/></label>
  const seasons={summer:t('Summer','夏季'),spring:t('Spring','春季'),autumn:t('Autumn','秋季'),winter:t('Winter','冬季')}
  const weather={clear:t('Clear','晴'),cloudy:t('Cloudy','多云'),overcast:t('Overcast','阴'),rain:t('Rain','雨')}
  const orientation={south:t('South','南'),east:t('East','东'),west:t('West','西'),north:t('North','北')}
  const errors={
    offline:t('Connection lost. Retrying…','连接中断，正在重试…'),
    arrival:t('Settings saved. The linked scene could not start.','已保存，关联场景启动失败。'),
    invalid_schedule:t('Choose different start and end times.','开始与结束时间不能相同。'),
    blocked:t('Check the motor and clear the path.','请检查电机并清除障碍物。'),
    vehicle_in_transit:t('Wait for the vehicle to finish moving.','请等待车辆行驶完成。'),
    unplug_first:t('Disconnect the charger before departing.','驶离前请断开充电桩。'),
    no_vehicle:t('A vehicle must be parked to connect the charger.','车辆停稳后才能连接充电桩。'),
    open_first:t('Open the door fully and clear the path.','请完全打开车库门并清除障碍物。'),
  }
  return <div className="energy">
    <div className="dash-hero">

      <span><Zap size={16}/> {t('Simulation','模拟')} · {t('Day ','第')}{d.day}{t('','天')} · {clock(d.hour)} · {weather[d.weather]} · {d.speed}×</span>
    </div>
    {error && <p role="alert" className="dash-notice">{errors[error]||t('Action rejected. Check current settings.','操作未完成，请检查当前设置。')}</p>}
    {d.homeKW+d.evKW>d.limit && <p role="alert" className="dash-notice">{t('Load exceeds limit','负载超过限制')} · {d.limit} kW</p>}
    <fieldset className={garage?"energy-main garage-main":"energy-main"} disabled={busy||error==='offline'}>
      {garage ? <Garage {...{d,t,admin,act,select,toggle,preview}}/> : <>
        <Flow {...{d,t}}/>
        <section className="dash-panel">
          <header><h2>{t('Energy settings','能源设置')}</h2><small>{admin?t('Administrator','管理员'):t('Resident','家庭成员')}</small></header>
          <div className="energy-controls">
            {select('mode',t('Mode','模式'),Object.keys(modes),key=>modes[key][0])}
            <p>{modes[d.mode][1]}</p>
            <div className="energy-pair">
              {select('hour',t('Time','时间'),hours,clock,admin)}
              {select('speed',t('Speed','速度'),[1,10,60,300,600,1800,3600],v=>v+'×',admin)}
              {select('season',t('Solar season','光伏季节'),Object.keys(seasons),key=>seasons[key],admin)}
              {select('weather',t('Weather','天气'),Object.keys(weather),key=>weather[key],admin)}
              {select('orientation',t('Facing','朝向'),Object.keys(orientation),key=>orientation[key],admin)}
            </div>
            <details>
              <summary>{t('System limits & tariff','系统限制和电价')}</summary>
              {select('peak',t('Array','光伏装机'),[0,3,6,9,12,18,24,30],v=>v+' kWp',admin)}
              {select('limit',t('Load limit','负载上限'),[1,3,5,7,10,15,20],v=>v+' kW',admin)}
              {select('reserve',t('Battery reserve','储能保留'),[20,30,40,50,60,70,80,90],v=>v+'%',admin)}
              {select('price',t('Grid rate','电价'),[.3,.45,.6,.8,1,1.2],v=>'¥'+v.toFixed(2)+'/kWh',admin)}
            </details>
          </div>
        </section>
      </>}
    </fieldset>
    {!garage && <EnergyInsights data={d} {...{t,renderReplay}}/>}
    {!garage && <Usage {...{d,t,language}}/>}
  </div>
}
