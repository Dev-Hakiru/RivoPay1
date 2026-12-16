'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BellOff, BellRing, Smartphone } from 'lucide-react'

import { Button } from '@/components/ui/button'

import { apiGet, apiSend } from './api'

// Eventos que disparam um push para o produtor.
const PUSH_EVENTS: readonly string[] = [
  'Nova encomenda registada',
  'Comprovativo recebido do comprador',
  'Aprovação automática pela IA',
  'Venda creditada no saldo',
  'Assinatura ativada pela equipa RIVO',
]

// Mensagens de estado partilhadas pelos fluxos manual e silencioso.
const ENABLE_ERROR = 'Não foi possível ativar. Tenta novamente em segundos.'
const DISABLE_ERROR = 'Não foi possível desativar. Tenta novamente.'

// Converte a chave VAPID base64url para Uint8Array, formato exigido pelo pushManager.
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  const chars = raw.split('').map((char) => char.charCodeAt(0))
  return new Uint8Array(chars)
}

export function PushNotificationsCard() {
  const [supported, setSupported] = useState(true)
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission>('default')
  const [active, setActive] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [pending, setPending] = useState<'enable' | 'disable' | null>(null)
  const silentTried = useRef(false)

  // Regista o service worker, garante a subscricao push e envia-a ao backend.
  const ensureSubscription = useCallback(async (): Promise<void> => {
    await navigator.serviceWorker.register('/sw.js')
    const reg = await navigator.serviceWorker.ready

    // Chave VAPID publica fornecida pelo backend.
    const cfg = await apiGet<{ publicKey: string }>('/api/push/config')

    // Reutiliza a subscricao existente ou cria uma nova com a chave VAPID.
    const existing = await reg.pushManager.getSubscription()
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.publicKey),
      }))

    // Envia o PushSubscriptionJSON completo (endpoint + keys p256dh/auth).
    await apiSend<{ ok: boolean }>('/api/push/subscribe', 'POST', sub.toJSON())
  }, [])

  // Fluxo manual: pede permissao ao utilizador e ativa a subscricao.
  const handleActivate = useCallback(async () => {
    setErrorText(null)
    setPending('enable')
    try {
      if (typeof Notification === 'undefined') {
        setErrorText(ENABLE_ERROR)
        return
      }
      const perm = await Notification.requestPermission()
      setPermission(perm)
      if (perm !== 'granted') return
      await ensureSubscription()
      setActive(true)
    } catch (err) {
      console.error('rivo push: falha ao ativar notificacoes', err)
      setErrorText(ENABLE_ERROR)
    } finally {
      setPending(null)
    }
  }, [ensureSubscription])

  // Remove a subscricao deste dispositivo no backend e no navegador.
  const handleDeactivate = useCallback(async () => {
    setErrorText(null)
    setPending('disable')
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (sub) {
        await apiSend<{ ok: boolean }>('/api/push/unsubscribe', 'POST', {
          endpoint: sub.endpoint,
        })
        await sub.unsubscribe()
      }
      setActive(false)
    } catch (err) {
      console.error('rivo push: falha ao desativar notificacoes', err)
      setErrorText(DISABLE_ERROR)
    } finally {
      setPending(null)
    }
  }, [])

  // No arranque: deteta suporte, contexto iOS e faz a subscricao silenciosa
  // (fire-and-forget) quando a permissao ja foi concedida numa visita anterior.
  // Detecao adiada via setTimeout(0) — mesma tecnica do page.tsx para nao
  // chamar setState de forma sincrona dentro do corpo do efeito.
  useEffect(() => {
    const t = setTimeout(() => {
      const supported =
        'serviceWorker' in navigator &&
        'PushManager' in window
      setSupported(supported)

      const isIOS =
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as unknown as { standalone?: boolean }).standalone === true
      setIosNeedsInstall(isIOS && !standalone)

      if (!supported) return

      const perm = typeof Notification === 'undefined' ? 'default' : Notification.permission
      setPermission(perm)

      // Uma unica tentativa silenciosa por montagem (evita duplicados em StrictMode).
      if (perm !== 'granted' || silentTried.current) return
      silentTried.current = true

      const sync = async () => {
        setPending('enable')
        try {
          await ensureSubscription()
          setActive(true)
        } catch (err) {
          console.error('rivo push: subscricao silenciosa falhou', err)
          setErrorText(ENABLE_ERROR)
        } finally {
          setPending(null)
        }
      }
      void sync()
    }, 0)
    return () => clearTimeout(t)
  }, [ensureSubscription])

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-6">
      <div className="flex items-center gap-2">
        <BellRing aria-hidden="true" className="w-5 h-5 text-[#ef233c]" />
        <h2 className="text-xl font-bold font-manrope text-white">Notificações estilo app</h2>
        {active && (
          <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-400">
            ativas
          </span>
        )}
      </div>

      <p className="mt-2 text-sm text-zinc-400">
        Recebe avisos instantâneos no telemóvel ou no computador, mesmo com o RIVO fechado, como
        numa app instalada.
      </p>

      <ul className="mt-4 space-y-2">
        {PUSH_EVENTS.map((event) => (
          <li key={event} className="flex items-center gap-2 text-sm text-zinc-300">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ef233c]/70"
            />
            {event}
          </li>
        ))}
      </ul>

      {!supported ? (
        <p className="mt-5 text-sm text-zinc-500">
          Este navegador não suporta notificações push. Instala o RIVO na tela de início para
          ativar.
        </p>
      ) : (
        <div className="mt-5 space-y-4">
          {iosNeedsInstall && (
            <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.04] p-3">
              <Smartphone aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
              <p className="text-sm text-zinc-300">
                No iPhone: toca em Partilhar → Adicionar à Tela de Início. As notificações
                funcionam com o RIVO instalado como app (iOS 16.4 ou superior).
              </p>
            </div>
          )}

          {active && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-sm text-emerald-400">Notificações ativas neste dispositivo.</p>
              <Button
                size="sm"
                variant="outline"
                disabled={pending !== null}
                className="border-white/15 text-zinc-300 hover:bg-white/5"
                onClick={() => void handleDeactivate()}
              >
                {pending === 'disable' ? 'A desativar...' : 'Desativar neste dispositivo'}
              </Button>
            </div>
          )}

          {!active && permission === 'denied' && (
            <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.04] p-3">
              <BellOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-sm text-amber-300/90">
                Permissão negada. Libera as notificações nas definições do navegador e tenta
                novamente.
              </p>
            </div>
          )}

          {errorText && <p className="text-sm text-[#ef233c]">{errorText}</p>}

          {!active && (
            <Button
              size="sm"
              disabled={pending !== null}
              className="bg-[#ef233c] hover:bg-[#d91f36] text-white"
              onClick={() => void handleActivate()}
            >
              {pending === 'enable' ? 'A ativar...' : 'Ativar notificações'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
