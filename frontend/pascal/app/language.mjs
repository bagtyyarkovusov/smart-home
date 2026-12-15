export const languageKey = 'smart-home-language'

export function savedLanguage() {
  try { return localStorage.getItem(languageKey) === 'en' ? 'en' : 'zh' }
  catch { return 'zh' }
}

export function setDocumentLanguage(language) {
  document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN'
  document.title = language === 'en' ? 'Haven | Smart Home' : '栖居 | 智慧家居'
}

export function localizedName(entry, language) {
  return language === 'en' ? entry.english || entry.name : entry.name
}
