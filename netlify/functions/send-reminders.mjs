// Runs every 5 minutes. Sends a push to each subscribed player whose chosen
// reminder time (Eastern, always a multiple of 5 minutes) has arrived — unless
// they've already logged a score today. At most one reminder per player per ET day.
//
// A subscription stays due for CATCH_UP_MINUTES after its remind_time, so a
// skipped or late cron run still delivers (a bit late) instead of missing the
// day. last_sent_date prevents duplicates.

import * as webpush from 'web-push'
import { createClient } from '@supabase/supabase-js'
import { todayET } from '../../src/lib/dates.js'

export const config = { schedule: '*/5 * * * *' }

const CATCH_UP_MINUTES = 60

// Minutes since midnight in Eastern Time.
function minutesNowET(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map(x => [x.type, x.value])
  )
  return Number(p.hour) * 60 + Number(p.minute)
}

// minutes since midnight -> 'HH:MM:SS'
function toTime(min) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`
}

export default async () => {
  const {
    SUPABASE_URL, VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
    VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, URL: SITE_URL,
  } = process.env

  if (!SUPABASE_SERVICE_ROLE_KEY || !VITE_VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.error('send-reminders: missing SUPABASE_SERVICE_ROLE_KEY / VITE_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY')
    return new Response('not configured', { status: 500 })
  }

  webpush.setVapidDetails(VAPID_SUBJECT || SITE_URL || 'https://example.com', VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
  const db = createClient(SUPABASE_URL || VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

  const today = todayET()
  const nowMin = minutesNowET(new Date())

  // Only rows that are due and not yet handled today come back.
  const { data: due, error } = await db.from('push_subscriptions')
    .select('id, player_id, endpoint, p256dh, auth')
    .gte('remind_time', toTime(Math.max(0, nowMin - CATCH_UP_MINUTES + 1)))
    .lte('remind_time', toTime(nowMin))
    .or(`last_sent_date.is.null,last_sent_date.neq.${today}`)
  if (error) { console.error(error); return new Response(error.message, { status: 500 }) }
  if (due.length === 0) return new Response('nothing due')

  const { data: scores } = await db.from('scores').select('player_id').eq('date', today)
  const played = new Set((scores || []).map(s => s.player_id))

  const markHandled = (ids) => ids.length && db.from('push_subscriptions').update({ last_sent_date: today }).in('id', ids)

  // Already logged a score today — no reminder.
  await markHandled(due.filter(s => played.has(s.player_id)).map(s => s.id))

  let sent = 0
  for (const sub of due.filter(s => !played.has(s.player_id))) {
    const friends = played.size
    const body = "You haven't logged today's puzzles yet." +
      (friends > 0 ? ` ${friends} friend${friends === 1 ? ' has' : 's have'} played today.` : '')

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: '🎥 Framed w/ Friends', body, url: '/' }),
        { TTL: 60 * 60 * 4 },
      )
      await markHandled([sub.id])
      sent++
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await db.from('push_subscriptions').delete().eq('id', sub.id) // device unsubscribed
      } else {
        console.error('push failed', sub.id, err.statusCode, err.body)
      }
    }
  }

  return new Response(`sent ${sent} of ${due.length} due`)
}
