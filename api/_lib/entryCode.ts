import { randomInt, timingSafeEqual } from 'node:crypto'
import { open, seal } from './crypto.js'
import type { Env } from './env.js'
import { kv } from './kv.js'
import { overLimit } from './rate.js'
import type { teamKeys } from './team.js'

// A worker's entry code (2026-12-27): six digits the manager gives the worker, typed once. It is kept sealed (the
// manager sees it), checked here on the server, and used up by the first right try or by a new code. One code serves
// both public pages (the worker portal, /w/<code>, and the workers' calendar page, /calendar/<code>).

const CODE_SECONDS = 7 * 86_400 // an entry code that nobody used stops working after a week

interface EntryCode {
  c: string
  at: number
}
type Keys = ReturnType<typeof teamKeys>

const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

export async function readCode(env: Env, keys: Keys, workerId: string): Promise<EntryCode | null> {
  const rec = await open<EntryCode>(env.sessionKey, await kv.get(env, keys.wCode(workerId)))
  return rec && typeof rec.c === 'string' && Date.now() - rec.at < CODE_SECONDS * 1000 ? rec : null
}

export async function makeCode(env: Env, keys: Keys, workerId: string): Promise<EntryCode> {
  const rec = { c: newCode(), at: Date.now() }
  await kv.set(env, keys.wCode(workerId), await seal(env.sessionKey, rec), CODE_SECONDS)
  return rec
}

export function sameCode(typed: unknown, real: string): boolean {
  if (typeof typed !== 'string') return false
  const a = Buffer.from(typed.replace(/\s/g, ''))
  const b = Buffer.from(real)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Checks a typed code for one worker: every try is counted (ten an hour per name), a right one is used up. */
export async function useCode(env: Env, keys: Keys, teamId: string, workerId: string, typed: unknown): Promise<null | { reason: 'too-many' | 'no-code' | 'bad-code'; status: number }> {
  if (await overLimit(env, 'wClaimPin', `${teamId}:${workerId}`)) return { reason: 'too-many', status: 429 }
  const real = await readCode(env, keys, workerId)
  if (!real) return { reason: 'no-code', status: 403 }
  if (!sameCode(typed, real.c)) return { reason: 'bad-code', status: 403 }
  await kv.del(env, keys.wCode(workerId))
  return null
}
