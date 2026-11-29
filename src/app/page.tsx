'use client'

import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { GradientBlur, RivoBackground, AuthDialog } from '@/components/rivo/chrome'
import { Landing } from '@/components/rivo/landing'
import { apiGet, type SessionUser, type Subscription } from '@/components/rivo/api'

function BootSplash() {
  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center relative">
      <RivoBackground />
      <div className="animate-pulse text-sm text-zinc-500 font-manrope tracking-widest uppercase">RIVO</div>
    </div>
  )
}

// Heavy views are code-split so the landing boots fast (producer/admin ship recharts).
const ProducerApp = dynamic(() => import('@/components/rivo/producer').then((m) => m.ProducerApp), {
  loading: () => <BootSplash />,
})
const AdminApp = dynamic(() => import('@/components/rivo/admin').then((m) => m.AdminApp), {
  loading: () => <BootSplash />,
})
const CheckoutView = dynamic(() => import('@/components/rivo/checkout').then((m) => m.CheckoutView), {
  loading: () => <BootSplash />,
})
const OrderStatusView = dynamic(() => import('@/components/rivo/checkout').then((m) => m.OrderStatusView), {
  loading: () => <BootSplash />,
})

type Boot = {
  user: SessionUser | null
  subscription: Subscription | null
}

// Single-route SPA router: everything happens on "/" via query params.
//  /?p=<productId|slug>  -> public checkout
//  /?o=<orderId>         -> public order status
//  /                     -> landing (visitor) or workspace (producer/admin)
export default function Page() {
  const [boot, setBoot] = useState<Boot | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register')
  const [loggedOut, setLoggedOut] = useState(false)
  const [checkoutId, setCheckoutId] = useState<string | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)

  const syncFromUrl = useCallback(() => {
    const sp = new URLSearchParams(window.location.search)
    setCheckoutId(sp.get('p'))
    setOrderId(sp.get('o'))
  }, [])

  const loadMe = useCallback(async () => {
    try {
      const data = await apiGet<{ user: SessionUser | null; subscription: Subscription | null }>('/api/auth/me')
      setBoot({ user: data.user, subscription: data.subscription })
    } catch {
      setBoot({ user: null, subscription: null })
    }
  }, [])

  useEffect(() => {
    const t0 = setTimeout(syncFromUrl, 0)
    const t1 = setTimeout(() => void loadMe(), 0)
    const onPop = () => syncFromUrl()
    window.addEventListener('popstate', onPop)
    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
      window.removeEventListener('popstate', onPop)
    }
  }, [syncFromUrl, loadMe])

  function goHome() {
    window.history.pushState({}, '', '/')
    syncFromUrl()
  }

  function openAuth(tab: 'login' | 'register') {
    setAuthTab(tab)
    setAuthOpen(true)
  }

  function handleLogout() {
    setBoot({ user: null, subscription: null })
    setLoggedOut(true)
    window.history.replaceState({}, '', '/')
    syncFromUrl()
  }

  if (!boot) {
    return <BootSplash />
  }

  // Public checkout takes precedence (shareable links with ?p=).
  if (checkoutId) {
    return (
      <>
        <GradientBlur />
        <CheckoutView productId={checkoutId} onHome={goHome} />
      </>
    )
  }

  if (orderId) {
    return (
      <>
        <GradientBlur />
        <OrderStatusView orderId={orderId} onHome={goHome} />
      </>
    )
  }

  const user = boot.user
  if (user?.role === 'ADMIN') {
    return <AdminApp user={user} onLogout={handleLogout} />
  }
  if (user?.role === 'PRODUCER') {
    return <ProducerApp user={user} onLogout={handleLogout} />
  }

  return (
    <>
      <GradientBlur />
      <Landing onGetStarted={() => openAuth('register')} onLogin={() => openAuth('login')} />
      <AuthDialog
        open={authOpen || loggedOut}
        onOpenChange={(open) => {
          setAuthOpen(open)
          if (!open) setLoggedOut(false)
        }}
        defaultTab={loggedOut ? 'login' : authTab}
        onSuccess={() => {
          setAuthOpen(false)
          setLoggedOut(false)
          void loadMe()
        }}
      />
    </>
  )
}
