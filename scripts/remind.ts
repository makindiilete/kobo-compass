/**
 * Weekday Telegram reminder, run by .github/workflows/reminders.yml.
 * PUBLIC LOGS: this script must never print amounts, names or any data.
 */
import { derive } from '../src/engine/derive'
import { reminderMessage, type Slot } from '../src/engine/reminder'
import { readGist } from '../src/store/gist'

const need = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}

async function main() {
  const now = new Date()
  // 09:27 UTC is the morning run (10:27 Lagos); 11:57 UTC is the cut-off run.
  const slot: Slot = (process.env.SLOT as Slot | undefined) || (now.getUTCHours() >= 11 ? 'cutoff' : 'morning')
  const { state } = await readGist(need('GIST_TOKEN'), need('GIST_ID'))
  const text = reminderMessage(state, derive(state, now), slot)
  if (!text) {
    console.log(`${slot}: nothing due`)
    return
  }
  const res = await fetch(`https://api.telegram.org/bot${need('TELEGRAM_BOT_TOKEN')}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: need('TELEGRAM_CHAT_ID'), text, parse_mode: 'HTML', disable_web_page_preview: true }),
  })
  if (!res.ok) throw new Error(`Telegram answered ${res.status}`)
  console.log(`${slot}: sent`)
}

main().catch((e: Error) => {
  // Only the message, never a stack with data in it.
  console.error(`Reminder failed: ${e.message}`)
  process.exit(1)
})
