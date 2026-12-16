// RIVO service worker — Web Push estilo app de celular (PWA instalado na
// tela principal). Minimo e sem precache: nao interfere com o App Router do
// Next (o offline shell fica a cargo do proprio browser/cache HTTP).
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    if (event.data) data = event.data.json()
  } catch {
    if (event.data) data = { body: event.data.text().slice(0, 280) }
  }
  const title =
    typeof data.title === 'string' && data.title.trim() ? data.title.trim().slice(0, 120) : 'RIVO'
  const body = typeof data.body === 'string' ? data.body.trim().slice(0, 280) : ''
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/'
  const options = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url },
    vibrate: [80, 40, 80],
    requireInteraction: false,
  }
  if (typeof data.tag === 'string' && data.tag.trim()) {
    options.tag = data.tag.trim().slice(0, 80)
    options.renotify = true // substitui a anterior do mesmo tipo em vez de empilhar
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of all) {
        if (client.url.startsWith(self.location.origin)) {
          await client.focus()
          try {
            if ('navigate' in client && client.url !== target) await client.navigate(target)
          } catch {}
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
