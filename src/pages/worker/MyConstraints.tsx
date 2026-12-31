import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { tx } from '../../i18n'
import { Field, inputClass } from '../../components/Sheet'
import { ABSENCE_NAMES, constraintText } from '../../lib/constraints'
import { dayAnswer, type DayChoice, type DayPart } from '../../lib/constraintForm'
import { addDays, DAY_NAMES, showDate } from '../../lib/shifts'
import type { Constraint } from '../../types/models'
import { cancelPending, listConstraints, sendAbsence, sendWeek, type MyConstraint } from '../../lib/workerPortal'

// "האילוצים שלי" in the worker portal (docs/specs/worker-screens.md, stage 1ב): what is on my card, and next week's
// answer. Everything I send waits for the manager ("ממתין למנהל"); nothing here reaches my card by itself.

const PARTS: { id: DayPart; name: string }[] = [
  { id: 'whole', name: tx('כל היום') },
  { id: 'morning', name: tx('בוקר') },
  { id: 'noon', name: tx('צהריים') },
  { id: 'evening', name: tx('ערב') },
  { id: 'night', name: tx('בלי לילה') },
]
const blankDays = (): DayChoice[] => Array.from({ length: 7 }, () => ({ text: '', weekly: false }))
const asConstraint = (c: MyConstraint): Constraint => ({
  id: c.id,
  ...(c.kind ? { kind: c.kind } : {}),
  when: c.when,
  ...(c.from ? { from: c.from } : {}),
  ...(c.to ? { to: c.to } : {}),
  ...(c.weekdays ? { weekdays: c.weekdays } : {}),
  ...(c.nightsOnly ? { nightsOnly: true } : {}),
  ...(c.part ? { part: c.part } : {}),
})

type Data = Awaited<ReturnType<typeof listConstraints>>
const KINDS = ['vacation', 'study', 'reserve', 'course'] as const
const todayIso = () => new Date().toLocaleDateString('sv-SE')
const KIND_LABEL: Record<(typeof KINDS)[number], string> = { vacation: tx('חופש'), study: tx('לימודים'), reserve: tx('מילואים'), course: tx('השתלמות') }
const absenceText = (a: { kind: keyof typeof ABSENCE_NAMES; from: string; to: string }) =>
  a.to === a.from ? tx('{what} ב-{v}', { what: ABSENCE_NAMES[a.kind], v: showDate(a.from) }) : tx('{what} {v} עד {v2}', { what: ABSENCE_NAMES[a.kind], v: showDate(a.from), v2: showDate(a.to) })

export function MyConstraints() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [days, setDays] = useState<DayChoice[]>(blankDays)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [kind, setKind] = useState<(typeof KINDS)[number]>('vacation')
  const [from, setFrom] = useState(todayIso)
  const [to, setTo] = useState(todayIso)
  const [reason, setReason] = useState('')
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await listConstraints())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])

  const setDay = (i: number, patch: Partial<DayChoice>) => {
    setSent(false)
    setDays((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  }
  const choose = (i: number, part: DayPart) => setDay(i, { part: days[i].part === part ? undefined : part })

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      await sendWeek(days.map(dayAnswer), notes)
      setSent(true)
      setDays(blankDays())
      setNotes('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const request = async (what: string, a: string, b: string, note: string) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      await sendAbsence(what, a, b, note)
      setDone(tx('נשלח למנהל. זה יופיע כאן כממתין עד שהוא יאשר.'))
      setReason('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const sick = () => request('sick', todayIso(), to < todayIso() ? todayIso() : to, '')
  const cancel = async (id: string) => {
    try {
      await cancelPending(id)
    } catch (e) {
      setError((e as Error).message)
    }
    await load()
  }

  if (!data)
    return error ? (
      <p role="alert" className="text-sm text-red-300">{error}</p>
    ) : (
      <p className="flex items-center justify-center gap-2 py-6 text-slate-400">
        <Loader2 className="animate-spin" size={18} aria-hidden />
        {tx('טוען...')}
      </p>
    )

  const week = data.nextWeek
  return (
    <div className="space-y-4">
      <section className="space-y-2" aria-label={tx('האילוצים שלי')}>
        <h2 className="font-semibold">{tx('האילוצים שלי')}</h2>
        {data.constraints.length === 0 ? (
          <p className="text-sm text-slate-400">{tx('אין לך אילוצים רשומים.')}</p>
        ) : (
          <ul className="space-y-1.5">
            {data.constraints.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm">
                <span>{constraintText(asConstraint(c))}</span>
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">{tx('אושר')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.pending.length > 0 && (
        <section className="space-y-2" aria-label={tx('ממתין למנהל')}>
          <h2 className="font-semibold">{tx('ממתין למנהל')}</h2>
          <ul className="space-y-2">
            {data.pending.map((p) => {
              if (p.absence)
                return (
                  <li key={p.id} className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                    <p className="font-medium text-amber-200">{absenceText(p.absence)}</p>
                    {p.notes && <p className="text-amber-50">{p.notes}</p>}
                    <button type="button" onClick={() => cancel(p.id)} className="min-h-10 rounded-lg border border-amber-500/50 px-3 text-amber-200">
                      {tx('ביטול הבקשה')}
                    </button>
                  </li>
                )
              const said = p.days.map((d, i) => (d ? tx('יום {weekday}: {v}', { weekday: DAY_NAMES[i], v: d }) : '')).filter(Boolean)
              return (
                <li key={p.id} className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                  <p className="font-medium text-amber-200">{tx('לשבוע {v} עד {v2}', { v: showDate(p.weekStart), v2: showDate(addDays(p.weekStart, 6)) })}</p>
                  <p className="text-amber-50">{said.length ? said.join('. ') : tx('יכול לעבוד בכל הימים')}{p.notes ? `. ${p.notes}` : ''}</p>
                  <button type="button" onClick={() => cancel(p.id)} className="min-h-10 rounded-lg border border-amber-500/50 px-3 text-amber-200">
                    {tx('ביטול הבקשה')}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="space-y-3" aria-label={tx('בקשת חופש או היעדרות')}>
        <h2 className="font-semibold">{tx('בקשת חופש או היעדרות')}</h2>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('סוג')}>
          {KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`min-h-10 rounded-full border px-3 text-sm ${kind === k ? 'border-sky-400 bg-sky-500/15 text-sky-200' : 'border-slate-700 text-slate-300'}`}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={tx('מתאריך')}>
            <input type="date" value={from} min={todayIso()} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} className={inputClass} />
          </Field>
          <Field label={tx('עד תאריך')}>
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={100} placeholder={tx('הערה, לא חובה')} aria-label={tx('הערה, לא חובה')} className={`${inputClass} py-2 text-sm`} />
        <div className="flex gap-2">
          <button type="button" disabled={busy || !from || !to} onClick={() => request(kind, from, to, reason)} className="min-h-12 flex-1 rounded-xl bg-sky-600 font-semibold text-white disabled:opacity-60">
            {tx('שליחת בקשה למנהל')}
          </button>
          <button type="button" disabled={busy} onClick={sick} className="min-h-12 flex-1 rounded-xl border border-amber-500/60 font-semibold text-amber-200 disabled:opacity-60">
            {tx('אני חולה')}
          </button>
        </div>
        <p className="text-xs text-slate-400">{tx('"אני חולה" שולח למנהל בקשה מהיום עד התאריך שבחרת למעלה, והוא מאשר.')}</p>
        {done && (
          <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 size={18} aria-hidden />
            {done}
          </p>
        )}
      </section>

      <section className="space-y-3" aria-label={tx('אילוצים לשבוע הבא')}>
        <h2 className="font-semibold">{tx('אילוצים לשבוע {v} עד {v2}', { v: showDate(week), v2: showDate(addDays(week, 6)) })}</h2>
        <p className="text-sm text-slate-400">{tx('בוחרים את הימים שאין לך אפשרות לעבוד. המנהל מאשר לפני שזה נכנס.')}</p>
        <ul className="space-y-3">
          {days.map((d, i) => {
            const date = addDays(week, i)
            const filled = !!dayAnswer(d)
            return (
              <li key={date} className={`space-y-2 rounded-2xl border p-3 ${filled ? 'border-amber-500/50 bg-amber-500/5' : 'border-slate-800 bg-slate-900'}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{`${DAY_NAMES[i]} ${showDate(date)}`}</h3>
                  <span className={`text-xs ${filled ? 'text-amber-300' : 'text-emerald-400'}`}>{filled ? tx('לא יכול') : tx('יכול לעבוד')}</span>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={tx('מתי אין לך אפשרות ב{v}', { v: DAY_NAMES[i] })}>
                  {PARTS.map((p) => (
                    <button key={p.id} type="button" aria-pressed={d.part === p.id} onClick={() => choose(i, p.id)} className={`min-h-10 rounded-full border px-3 text-sm ${d.part === p.id ? 'border-amber-400 bg-amber-400/15 text-amber-200' : 'border-slate-700 text-slate-300'}`}>
                      {p.name}
                    </button>
                  ))}
                </div>
                <input value={d.text} onChange={(e) => setDay(i, { text: e.target.value })} maxLength={100} placeholder={tx('סיבה, לא חובה (חופש, לימודים, אירוע...)')} aria-label={tx('סיבה ל{v}', { v: DAY_NAMES[i] })} className={`${inputClass} py-2 text-sm`} />
              </li>
            )
          })}
        </ul>
        <Field label={tx('הערות למנהל')}>
          <textarea rows={3} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {sent && (
          <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
            <CheckCircle2 size={18} aria-hidden />
            {tx('נשלח למנהל. זה יופיע כאן כממתין עד שהוא יאשר.')}
          </p>
        )}
        <button type="button" disabled={busy} onClick={send} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 font-semibold text-white disabled:opacity-60">
          {busy && <Loader2 className="animate-spin" size={18} aria-hidden />}
          {tx('שליחה למנהל')}
        </button>
      </section>
    </div>
  )
}
