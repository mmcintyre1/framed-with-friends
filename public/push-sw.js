// Push handlers, pulled into the Workbox-generated service worker via importScripts.

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() } }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Framed w/ Friends', {
      body: data.body || "Today's puzzles are waiting.",
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag: 'daily-reminder', // replaces yesterday's if still showing
      data: { url: data.url || '/' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((w) => 'focus' in w)
      return existing ? existing.focus() : self.clients.openWindow(url)
    })
  )
})
