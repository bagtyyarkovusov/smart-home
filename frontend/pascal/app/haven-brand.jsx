export default function BrandMark() {
  return <svg aria-hidden="true" className="haven-brand-mark" viewBox="0 0 36 36" fill="none">
    <rect x=".5" y=".5" width="35" height="35" rx="11" fill="#b9ead3" />
    <path d="m8 17 10-8 10 8v9h-7v-6h-6v6H8v-9Z" stroke="#193b36" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M14.4 16.7c2.1-2 5.1-2 7.2 0m-5.4 1.5a2.6 2.6 0 0 1 3.6 0" stroke="#358273" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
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
