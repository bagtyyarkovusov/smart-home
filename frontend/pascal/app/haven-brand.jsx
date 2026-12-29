export default function BrandMark() {
  return <img src="/haven.svg" alt="" className="haven-brand-mark" />
}

export function HavenBrand({ language, label }) {
  const english = language === 'en'
  return <a href="/dashboard" className="haven-brand" aria-label={label}>
    <BrandMark />
    <span>{english ? 'Haven' : '栖居'}<small>{english ? 'SMART HOME' : '智慧家居'}</small></span>
  </a>
}

export function HavenLanguage({ language, onChange }) {
  return <div className="haven-languages" role="group" aria-label={language === 'en' ? 'Interface language' : '界面语言'}>
    <button type="button" lang="zh-CN" aria-pressed={language === 'zh'} onClick={() => onChange('zh')}>中文</button>
    <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => onChange('en')}>English</button>
  </div>
}
