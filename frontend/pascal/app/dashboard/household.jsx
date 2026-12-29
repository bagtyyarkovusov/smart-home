import {useState,useEffect} from 'react'
import {UserRound, ShieldCheck} from 'lucide-react'
import {request} from '../client.mjs'
import GuestGrants from './guest-grants'

export function Household({say,devices,home,energy}) {
  const [users,setUsers]=useState([])
  const [error,setError]=useState('')
  const [reset,setReset]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  async function load(path,body) {
    setBusy(true);setError('');setNotice('')
    try {
      if(body) await request('/api/users'+path,{method:path?'PUT':'POST',body})
      setUsers(await request('/api/users'))
      if(body){setReset('');setNotice(say('账户已更新','Accounts updated'))}
      return true
    } catch(e) {setError(e.status===409?say('用户名已存在','Username in use'):say('操作失败，请重试。','Could not refresh accounts. Try again.'))}
    finally{setBusy(false)}
  }
  useEffect(()=>{ load() },[])
  const failures=home.activity.filter(e=>['timed_out','failed','partial','rejected'].includes(e.status))
  return <div className="account-hub">
    <section className="dash-panel"><header><h2>{say('家庭成员','Household members')}</h2></header>
      {users.map(user=><div key={user.username} className="member">
        {user.role==='admin'?<ShieldCheck size={21}/>:<UserRound size={21}/>}
        <div><b>{user.username}</b><small>{user.role==='admin'?say('管理员','Administrator'):say('住户','Resident')} · {user.enabled?say('已启用','Active'):say('已停用','Disabled')}</small></div>
        {!user.builtIn && <>
          <button disabled={busy} onClick={()=>setReset(user.username)}>{say('重置密码','Reset password')}</button>
          <button disabled={busy} onClick={()=>load('/'+user.username,{enabled:!user.enabled})}>{user.enabled?say('停用','Disable'):say('启用','Enable')}</button>
        </>}
      </div>)}
      <form key={reset} onSubmit={async e=>{
        e.preventDefault()
        const form=e.currentTarget
        if(await load(reset?'/'+reset:'',Object.fromEntries(new FormData(form)))) form.reset()
      }}>
        <h2>{reset?say('重置密码','Reset password')+' · '+reset:say('添加住户','Add resident')}</h2>
        {!reset && <label>{say('用户名 · 3–32 个小写字母、数字、下划线或连字符，字母开头','Username · Start with a lowercase letter, use 3–32 letters, digits, _ or -')}
          <input required name="username" autoComplete="off" pattern="[a-z][a-z0-9_\-]{2,31}"/></label>}
        <label>{say('新密码 · 至少 10 位','New password · 10 characters minimum')}<input type="password" name="password" required minLength={10} maxLength={256} autoComplete="new-password"/></label>
        <div><button disabled={busy} className="dash-primary">{say('保存','Save')}</button>
        {reset && <button type="button" onClick={()=>setReset('')}>{say('取消','Cancel')}</button>}</div>
      </form>
      {error&&<p role="alert">{error}<button onClick={()=>load()}>{say('重试','Retry')}</button></p>}
      {notice&&<p role="status">{notice}</p>}
    </section>
    <GuestGrants say={say}/>
    <section className="dash-panel"><header><h2>{say('系统状态','System health')}</h2></header>
      <dl>{[[say('已报告设备','Reporting devices'),devices.filter(d=>d.latest).length+' / '+devices.length],
        [say('离线传感器','Offline sensors'),Object.values(home.climate).filter(c=>c.offline).length],
        [say('近期异常','Recent issues'),failures.length],[say('电池电量','Battery'),energy.data?energy.data.batteryPct+'%':'—']]
        .map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p>{say('在温湿度调控中模拟传感器故障，在车库中模拟障碍物。','Simulate sensor failures in Climate control and obstructions in Garage.')}</p>
    </section>
  </div>
}
