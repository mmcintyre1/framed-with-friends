import { supabase } from './supabase'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY

export const pushConfigured = !!VAPID_PUBLIC_KEY

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && pushConfigured
}

// iOS only allows web push from a PWA added to the Home Screen.
export function needsHomeScreenInstall() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone
  return ios && !standalone
}

function urlBase64ToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

async function getRegistration() {
  // No service worker in `vite dev` — only the production build registers one.
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('Reminders only work in the installed app, not in dev mode.')
  return reg
}

// Returns { remindTime: 'HH:MM' (ET) } if this device has an active reminder for the player, else null.
export async function getReminder(playerId) {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return null
  const { data } = await supabase.rpc('get_push_subscription', { p_endpoint: sub.endpoint })
  const row = data?.[0]
  if (!row || row.player_id !== playerId) return null
  return { remindTime: row.remind_time.slice(0, 5) }
}

// remindTime is 'HH:MM' in Eastern Time.
export async function enableReminder({ playerId, remindTime }) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications are blocked — allow them in your browser/phone settings.')

  const reg = await getRegistration()
  const sub = (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }))
  const { keys } = sub.toJSON()

  const { error } = await supabase.rpc('save_push_subscription', {
    p_player_id: playerId,
    p_endpoint: sub.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_remind_time: remindTime,
  })
  if (error) throw new Error(error.message)
  return { remindTime }
}

export async function disableReminder() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
  await sub.unsubscribe()
}
