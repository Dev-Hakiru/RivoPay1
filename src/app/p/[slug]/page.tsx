'use client'

// Public checkout at a pretty link: /p/<slug|id>
// Shares the same CheckoutView as /?p=<id> (kept as a legacy fallback).
import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import { GradientBlur } from '@/components/rivo/chrome'

function BootSplash() {
  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center relative">
      <div className="animate-pulse text-sm text-zinc-500 font-manrope tracking-widest uppercase">RIVO</div>
    </div>
  )
}

const CheckoutView = dynamic(() => import('@/components/rivo/checkout').then((m) => m.CheckoutView), {
  loading: () => <BootSplash />,
})

export default function PublicCheckoutPage() {
  const params = useParams<{ slug: string }>()
  const router = useRouter()
  const slug = typeof params?.slug === 'string' ? params.slug : ''
  return (
    <>
      <GradientBlur />
      <CheckoutView productId={slug} onHome={() => router.push('/')} />
    </>
  )
}
