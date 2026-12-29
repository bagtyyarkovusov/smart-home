'use client'
import {createContext, useContext, useEffect, useState} from 'react'
import {HavenBrand, HavenLanguage} from './haven-brand'
import {languageKey, savedLanguage, setDocumentLanguage} from './language.mjs'
import {request} from './client.mjs'

const Account = createContext(null)
export function useAccount() { return useContext(Account) }

export default function Session({children}) {
  const [session, setSession] = useState(null)
  const [lang, setLang] = useState('zh')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const say = (zh, en) => lang === 'zh' ? zh : en

  function apply(next) {
    setError('')
    setSession(next)
  }
  function check() {
    request('/api/session').then(apply).catch(() => setError('offline'))
  }
  useEffect(() => {
    setLang(savedLanguage())
    const login = () => setSession({authenticated:false})
    window.addEventListener('haven-login',login)
    check()
    return () => window.removeEventListener('haven-login',login)
  }, [])
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    const username = form.get('username').trim()
    setBusy(true)
    try { apply(await request('/api/session', {method:'POST', body:{username,password}})) }
    catch (e) { setError(e.status === 401 ? 'invalid' : e.status === 429 ? 'wait' : 'offline') }
    finally { setBusy(false) }
  }
  return <>
    {session?.authenticated && <Account.Provider key={session.username} value={session}>{children}</Account.Provider>}
    {!session?.authenticated && <main className="haven-access">
      <form onSubmit={submit}>
        <div className="haven-header"><HavenBrand language={lang}/><HavenLanguage language={lang} onChange={(next) => {
          setLang(next); setDocumentLanguage(next)
          try { localStorage.setItem(languageKey,next) } catch { setError('storage') }
        }}/></div>
        <section>
          {session && <>
            <h1>{say('登录家庭控制台','Sign in to your home')}</h1>
            <label>{say('账号','Username')}
              <input name="username" autoComplete="username" defaultValue="admin" required maxLength={31}/>
            </label>
            <label>{say('密码','Password')}
              <input type="password" autoFocus autoComplete="current-password" name="password" required maxLength={256}/>
            </label>
            <button type="submit" disabled={busy}>{say('登录','Sign in')}</button>
          </>}
          {!session && !error && <p>{say('正在连接…','Connecting…')}</p>}
          {error && <p role="alert">{error === 'invalid' ? say('密码不正确','Incorrect password') :
            error === 'wait' ? say('请稍等一分钟','Try again in one minute') :
            error === 'storage' ? say('无法保存语言设置','Could not save language preference') :
              say('无法连接到家庭服务','Home service unavailable')}</p>}
          {error === 'offline' && <button type="button" onClick={check}>{say('重试','Reconnect')}</button>}
        </section>
      </form>
    </main>}
  </>
}
