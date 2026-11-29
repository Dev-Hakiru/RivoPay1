'use client'

import { useCallback, useEffect, useState } from 'react'
import { GradientBlur, RivoBackground, AuthDialog } from '@/components/rivo/chrome'
import { Landing } from '@/components/rivo/landing'
import { CheckoutView, OrderStatusView } from '@/components/rivo/checkout'
import { ProducerApp } from '@/components/rivo/producer'
import { AdminApp } from '@/components/rivo/admin'
import { apiGet, type SessionUser, type Subscription } from '@/components/rivo/api'

type Boot = {
  user: SessionUser | null
  subscription: Subscription | null
}

// Single-route SPA router: everything happens on "/" via query params.
//  /?p=<productId>  -> public checkout
//  /?o=<orderId>    -> public order status
//  /                -> landing (visitor) or workspace (producer/admin)
export default function Page() {
  const [boot, setBoot] = useState<Boot | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register')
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
    const t = setTimeout(syncFromUrl, 0)
    const t2 = setTimeout(() => void loadMe(), 0)
    const onPop = () => syncFromUrl()
    window.addEventListener('popstate', onPop)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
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

  if (!boot) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center relative">
        <RivoBackground />
        <div className="animate-pulse text-sm text-zinc-500 font-manrope tracking-widest uppercase">RIVO</div>
      </div>
    )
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
    return <AdminApp user={user} onLogout={() => void loadMe()} />
  }
  if (user?.role === 'PRODUCER') {
    return <ProducerApp user={user} onLogout={() => void loadMe()} />
  }

  return (
    <>
      <GradientBlur />
      <Landing onGetStarted={() => openAuth('register')} onLogin={() => openAuth('login')} />
      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        defaultTab={authTab}
        onSuccess={() => {
          setAuthOpen(false)
          void loadMe()
        }}
      />
    </>
  )
}
