'use client'

import dynamic from 'next/dynamic'
import { useAccount } from '../session'
const GuestHome = dynamic(() => import('./guest-home'), { ssr: false })
const Dashboard = dynamic(() => import('./dashboard'), { ssr: false })

export default function Page() {
  const account = useAccount()
  return account?.role === 'guest' ? <GuestHome account={account} /> : <Dashboard />
}
