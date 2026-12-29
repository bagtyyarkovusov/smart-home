'use client'
import {createContext, useContext, useEffect, useState} from 'react'
import {Eye, EyeOff, ArrowRight, ShieldCheck, UserRound} from 'lucide-react'
import {HavenBrand, HavenLanguage} from './haven-brand'
import {languageKey, savedLanguage, setDocumentLanguage} from './language.mjs'
import {request} from './client.mjs'
import './access.css'

const Account = createContext(null)
export const useAccount = () => useContext(Account)
const demoLogins = {resident:'HavenHome@26',admin:'HavenAdmin@26'}

export default function Session({children}) {
  const [session, setSession] = useState(null)
  const [lang, setLang] = useState('zh')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible,setVisible] = useState(false)
  const [username,setUsername] = useState('admin')
  const [password,setPassword] = useState('')
  const say = (zh, en) => lang === 'zh' ? zh : en

  function apply(next) {
    setError('')
    if (next.authenticated && next.role !== 'admin' && location.pathname === '/') {
      setSession(null)
      location.replace('/dashboard')
      return
    }
    if(next.authenticated) setPassword('')
    setSession(next)
  }
  function check() {
    request('/api/session').then(next=>{
      if(next.authenticated) apply(next)
      else setSession(old=>old?.role==='admin' ? {...old,authenticated:false} : next)
    }).catch(() => setError('offline'))
  }
  useEffect(() => {
    setLang(savedLanguage())
    const expire = () => {
      setLang(savedLanguage())
      setSession(old=>old && {...old,authenticated:false})
    }
    const sync = e => {
      if (e.key!=='haven-account') return
      expire()
      check()
    }
    window.addEventListener('haven-login',expire)
    window.addEventListener('storage',sync)
    check()
    return () => {
      window.removeEventListener('haven-login',expire)
      window.removeEventListener('storage',sync)
    }
  }, [])
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      apply(await request('/api/session', {method:'POST', body:{username,password}}))
      try { localStorage.setItem('haven-account',String(Date.now())) } catch { /* tab only */ }
    } catch (e) { setError(e.status === 401 ? 'invalid' : e.status === 429 ? 'wait' : 'offline') }
    finally { setBusy(false) }
  }
  // Keep the editor's in-memory graph and revision across a session timeout.
  // A different principal never inherits this editor instance.
  const preserve = session?.role==='admin' && location.pathname==='/'
  return <>
    {(session?.authenticated || preserve) && <Account.Provider value={session} key={session.username}>
      <div hidden={!session.authenticated} inert={!session.authenticated}>{children}</div>
    </Account.Provider>}
    {!session?.authenticated && <main className="estate-access">
    <div className="access-art">
      <HavenBrand language={lang}/>
      <div><h1>{say('栖居，欢迎回家。','Welcome home.')}</h1>
        <p>{say('管理房间、出行与家庭能源。','Your rooms, garage and energy in one place.')}</p></div>
      <img src="/villa.webp" alt={say('双层住宅与太阳能屋顶','Two-storey home with rooftop solar')}/>
    </div>
    <div className="access-side">
      <HavenLanguage language={lang} onChange={(next)=>{
        setLang(next);setDocumentLanguage(next)
        try{localStorage.setItem(languageKey,next)}catch{setError('storage')}
      }}/>
      <form onSubmit={submit}>
        {session && <>
          {preserve && <p role="status">{say('请用管理员账号重新登录以保留未保存的编辑。','Sign back in as admin to keep your unsaved edits.')}</p>}
          <h2>{say('登录栖居','Sign in to Haven')}</h2>
          <label>{say('用户名','Username')}
            <input autoComplete="username" name="username" value={username}
              onChange={e=>setUsername(e.target.value)} required maxLength={32}/>
          </label>
          <label>{say('密码','Password')}
            <span className="login-password"><input type={visible?'text':'password'} autoComplete="current-password"
              name="password" value={password} onChange={e=>setPassword(e.target.value)} required maxLength={256}/>
              <button type="button" aria-label={visible?say('隐藏密码','Hide password'):say('显示密码','Show password')}
                onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>
            </span>
          </label>
          <button type="submit" disabled={busy}>{busy?say('正在登录…','Signing in…'):say('登录','Sign in')} <ArrowRight size={18}/></button>
          {session.demo && <fieldset>
            <legend>{say('演示账号 · 选择以填入','Demo accounts · Select to fill')}</legend>
            {Object.entries(demoLogins).map(([name,pw])=><button type="button" key={name}
              aria-pressed={username===name && password===pw} onClick={()=>{
                setUsername(name);setPassword(pw);setError('')
              }}>{name==='admin'?<ShieldCheck size={19}/>:<UserRound size={19}/>}
              {name==='admin'?say('管理员','Admin'):say('住户','Resident')}<code>{pw}</code></button>)}
          </fieldset>}
        </>}
        {!session && !error && <p>{say('正在连接…','Connecting…')}</p>}
        {error && <p role="alert">{error==='invalid'?say('用户名或密码不正确','Incorrect username or password'):
          error==='wait'?say('请稍等一分钟','Try again in one minute'):
          error==='storage'?say('无法保存语言设置','Language preference could not be stored'):
          say('无法连接到家庭服务','Home service unavailable')}</p>}
        {error==='offline' && <button type="button" onClick={check}>{say('重试','Reconnect')}</button>}
      </form>
    </div>
    </main>}
  </>
}
