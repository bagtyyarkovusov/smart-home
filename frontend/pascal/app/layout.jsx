import Session from './session'
import './workspace.css'
import './haven.css'

export const metadata = { title: '栖居 | 智慧家居', icons: { icon: '/haven.svg' } }

export default function Layout({ children }) {
  return <html lang="zh-CN"><body><Session>{children}</Session></body></html>
}
