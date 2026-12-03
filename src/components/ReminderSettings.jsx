import { useState, useEffect } from 'react'
import { useUser } from '../context/UserContext'
import { pushConfigured, pushSupported, needsHomeScreenInstall, getReminder, enableReminder, disableReminder } from '../lib/push'

// 'HH:MM' -> '7:30 PM'
function timeLabel(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

// Reminders go out every 5 minutes, so snap to that (iOS ignores the input's step).
function snapTo5(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return `${String(h).padStart(2, '0')}:${String(m - (m % 5)).padStart(2, '0')}`
}

const inputClass = 'w-full px-4 py-3 rounded-xl bg-zinc-800 border border-zinc-700 focus:border-emerald-500 outline-none text-zinc-100'

export default function ReminderSettings() {
  const { user } = useUser()
  const [reminder, setReminder] = useState(undefined) // undefined = loading, null = off
  const [time, setTime] = useState('19:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getReminder(user.id).then(setReminder).catch(() => setReminder(null))
  }, [user.id])

  if (!pushConfigured) {
    return <p className="text-sm text-zinc-400">Reminders aren't set up yet.</p>
  }
  if (needsHomeScreenInstall()) {
    return (
      <p className="text-sm text-zinc-400">
        To get reminders on iPhone, add this app to your Home Screen first: tap <span className="text-zinc-200">Share</span> →{' '}
        <span className="text-zinc-200">Add to Home Screen</span>, then open it from there.
      </p>
    )
  }
  if (!pushSupported()) {
    return <p className="text-sm text-zinc-400">This browser doesn't support notifications.</p>
  }
  if (reminder === undefined) return <p className="text-sm text-zinc-500">Loading…</p>

  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e.message) }
    setBusy(false)
  }

  if (reminder) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-zinc-300">
          🔔 Reminding you every day at{' '}
          <span className="text-emerald-400 font-medium">{timeLabel(reminder.remindTime)} ET</span>{' '}
          if you haven't logged a score yet.
        </p>
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button onClick={() => run(async () => { await disableReminder(); setTime(reminder.remindTime); setReminder(null) })} disabled={busy}
          className="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 font-semibold transition-colors">
          {busy ? 'Turning off…' : 'Turn off reminders'}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-500">
        Get a daily notification on this device — skipped on days you've already logged a score.
      </p>
      <label className="flex items-center gap-3">
        <span className="text-sm text-zinc-400 whitespace-nowrap">Remind me at</span>
        <input type="time" step={300} value={time} onChange={e => e.target.value && setTime(snapTo5(e.target.value))} className={inputClass} />
        <span className="text-sm text-zinc-400">ET</span>
      </label>
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button
        onClick={() => run(async () => setReminder(await enableReminder({ playerId: user.id, remindTime: time })))}
        disabled={busy || !time}
        className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-semibold transition-colors">
        {busy ? 'Turning on…' : 'Turn on reminders'}
      </button>
    </div>
  )
}
