'use client'

import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useToast } from '@/hooks/use-toast'
import { GradientBlur, RivoBackground, AuthDialog } from '@/components/rivo/chrome'
import { Landing } from '@/components/rivo/landing'
import { apiGet, type SessionUser, type Subscription } from '@/components/rivo/api'

const LOGGED_IN_KEY = 'rivo_logged_in'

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

// Single-route SPA router: everything happens on "/" via query params (legacy links kept).
//  /?p=<productId|slug>  -> public checkout (legacy fallback of /p/<slug>)
//  /?o=<orderId>         -> public order status (legacy fallback of /o/<id>)
//  /                     -> landing (visitor) or workspace (producer/admin)
export default function Page() {
  const { toast } = useToast()
  const [boot, setBoot] = useState<Boot | null>(null)
  const [checkingSession, setCheckingSession] = useState(false)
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
      if (data.user) {
        try {
          localStorage.setItem(LOGGED_IN_KEY, '1')
        } catch {}
      } else {
        try {
          localStorage.removeItem(LOGGED_IN_KEY)
        } catch {}
      }
    } catch {
      setBoot({ user: null, subscription: null })
      try {
        localStorage.removeItem(LOGGED_IN_KEY)
      } catch {}
    }
  }, [])

  useEffect(() => {
    const t0 = setTimeout(syncFromUrl, 0)
    // Returning users get a splash instead of a landing flash; visitors render instantly.
    const likelyLoggedIn = (() => {
      try {
        return localStorage.getItem(LOGGED_IN_KEY) === '1'
      } catch {
        return false
      }
    })()
    if (likelyLoggedIn) setCheckingSession(true)
    const t1 = setTimeout(() => void loadMe(), 0)
    const onPop = () => syncFromUrl()
    // Kill back/forward-cache restores: after logout, browsers may resurrect the
    // workspace from cache even though the session is dead on the server.
    const onPageshow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('pageshow', onPageshow)
    return () => {
      clearTimeout(t0)
      clearTimeout(t1)
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pageshow', onPageshow)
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
    try {
      localStorage.removeItem(LOGGED_IN_KEY)
    } catch {}
    setBoot({ user: null, subscription: null })
    setLoggedOut(true)
    window.history.replaceState({}, '', '/')
    syncFromUrl()
    toast({ title: 'Sessao terminada', description: 'Entra de novo quando quiseres continuar a vender.' })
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

  const user = boot?.user ?? null

  // Returning users: splash until the session resolves (state set post-mount, no hydration mismatch).
  if (checkingSession && boot === null) {
    return <BootSplash />
  }

  if (user?.role === 'ADMIN') {
    return <AdminApp user={user} onLogout={handleLogout} />
  }
  if (user?.role === 'PRODUCER') {
    return <ProducerApp user={user} onLogout={handleLogout} />
  }

  // Visitors see the landing immediately — /api/auth/me resolves in the background
  // and swaps into the workspace if a session exists.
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
