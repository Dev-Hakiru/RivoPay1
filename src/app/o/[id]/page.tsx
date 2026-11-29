'use client'

// Public order status at a pretty link: /o/<orderId>
// Shares the same OrderStatusView as /?o=<id> (kept as a legacy fallback).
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

const OrderStatusView = dynamic(() => import('@/components/rivo/checkout').then((m) => m.OrderStatusView), {
  loading: () => <BootSplash />,
})

export default function PublicOrderPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const id = typeof params?.id === 'string' ? params.id : ''
  return (
    <>
      <GradientBlur />
      <OrderStatusView orderId={id} onHome={() => router.push('/')} />
    </>
  )
}
