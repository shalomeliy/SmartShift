import { beforeEach, describe, expect, it, vi } from 'vitest'

// The workers' calendar link end to end, with the store and the Drive faked: the manager opens the
// link, a worker joins with a mobile number and gets an address, and that address serves only their shifts.

const KEY = Buffer.alloc(32, 9).toString('base64')
const ORIGIN = 'https://app.test'
const mem = new Map<string, string>()
const state = { team: 'root' }

vi.mock('./env.js', () => ({ readEnv: () => ({ sessionKey: KEY, appOrigin: ORIGIN, ownerEmail: 'o@x.com', clientId: '', clientSecret: '', kvUrl: '', kvToken: '' }) }))
vi.mock('./rate.js', async (orig) => ({ ...(await orig<object>()), overLimit: async () => false }))
vi.mock('./kv.js', async (orig) => ({
  ...(await orig<object>()),
  kv: { get: async (_e: unknown, k: string) => mem.get(k) ?? null, set: async (_e: unknown, k: string, v: string) => void mem.set(k, v), del: async (_e: unknown, ...ks: string[]) => ks.forEach((k) => mem.delete(k)) },
}))
vi.mock('./session.js', () => ({ requireManager: async () => ({ session: {}, team: { id: state.team } }) }))
vi.mock('./drive.js', () => ({ Drive: class {}, teamToken: async () => ({ token: 't', expiresIn: 3000 }) }))
vi.mock('./v1/store.js', () => ({
  FILES: { shiftKinds: 'k' },
  workers: async () => [
    { id: 'w1', firstName: 'דני', lastName: 'א', mobilePhone: '050-111 2222', status: 'active', certificationIds: [], constraints: [] },
    { id: 'w2', firstName: 'רינה', lastName: 'ב', mobilePhone: '0503334444', status: 'active', certificationIds: [], constraints: [] },
    { id: 'w3', firstName: 'כפול', lastName: 'ג', mobilePhone: '0505556666', status: 'active', certificationIds: [], constraints: [] },
    { id: 'w4', firstName: 'כפול2', lastName: 'ד', mobilePhone: '0505556666', status: 'active', certificationIds: [], constraints: [] },
  ],
  readList: async () => ({ list: [{ id: 'day', startTime: '07:00', endTime: '16:00' }] }),
  shiftsBetween: async () => [
    { id: 's1', date: '2026-12-24', shiftDefinitionId: 'day', location: 'ערד', jobDescription: 'משימה סודית של דני', crew: [{ workerId: 'w1' }], staffing: [] },
    { id: 's2', date: '2026-12-25', shiftDefinitionId: 'day', location: 'עכו', jobDescription: 'של רינה', crew: [{ workerId: 'w2' }], staffing: [] },
    { id: 's3', date: '2026-12-26', location: 'חיפה', jobDescription: 'סגורה', crew: [{ workerId: 'w1' }], staffing: [], closure: { outcome: 'done' } },
  ],
}))

const { GET, POST } = await import('./routes/calendar.js')
const { makeCode } = await import('./entryCode.js')
const { teamKeys, ROOT } = await import('./team.js')
const { readEnv } = await import('./env.js')
const post = (body: object) => POST(new Request(`${ORIGIN}/api/calendar`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }))
const feed = (token: string) => GET(new Request(`${ORIGIN}/api/calendar?t=${encodeURIComponent(token)}`))
const page = (code: string) => GET(new Request(`${ORIGIN}/api/calendar?c=${code}`))

beforeEach(() => {
  mem.clear()
  state.team = 'root'
})

async function opened() {
  const { code } = (await (await post({ action: 'open' })).json()) as { code: string }
  return code
}
// The worker's entry code is what the manager reads off the screen (a fresh one is made here, as the codes list does).
const pinFor = async (workerId: string) => (await makeCode(readEnv()!, teamKeys(ROOT), workerId)).c
const PHONE_OWNER: Record<string, string> = { '0501112222': 'w1', '050-1112222': 'w1', '0503334444': 'w2', '0505556666': 'w3' }
const join = async (code: string, phone: string) => post({ action: 'submit', code, phone, pin: await pinFor(PHONE_OWNER[phone] ?? 'w1') })
const joinById = async (code: string, workerId: string) => post({ action: 'submit', code, workerId, pin: await pinFor(workerId) })

describe('workers calendar link', () => {
  it('needs the worker\'s own entry code: none, a wrong one, or another worker\'s are refused, and a right one works once', async () => {
    const code = await opened()
    expect((await post({ action: 'submit', code, workerId: 'w1' })).status).toBe(403) // no code made yet
    const real = await pinFor('w1')
    expect((await post({ action: 'submit', code, workerId: 'w1' })).status).toBe(403)
    expect((await post({ action: 'submit', code, workerId: 'w1', pin: real === '000000' ? '111111' : '000000' })).status).toBe(403)
    expect((await post({ action: 'submit', code, workerId: 'w2', pin: real })).status).toBe(403) // w1's code on w2's name
    expect((await post({ action: 'submit', code, workerId: 'w1', pin: real })).status).toBe(200)
    expect((await post({ action: 'submit', code, workerId: 'w1', pin: real })).status).toBe(403) // used up
  })

  it('a worker gets an address that serves only their own open shifts', async () => {
    const code = await opened()
    expect((await page(code)).status).toBe(200)
    const joined = await join(code, '050-1112222')
    const { token, firstName } = (await joined.json()) as { token: string; firstName: string }
    expect(firstName).toBe('דני')
    const res = await feed(token)
    expect(res.headers.get('content-type')).toContain('text/calendar')
    const text = (await res.text()).replace(/\r\n /g, '')
    expect(text).toContain('UID:s1@smartshift')
    expect(text).toContain('משימה סודית של דני')
    expect(text).not.toContain('s2@smartshift')
    expect(text).not.toContain('רינה')
    expect(text).not.toContain('s3@smartshift') // closed
  })

  it('the manager can cut one worker off: his address stops, the others keep theirs, and he can join again with a new code', async () => {
    const code = await opened()
    const t1 = ((await (await joinById(code, 'w1')).json()) as { token: string }).token
    const t2 = ((await (await joinById(code, 'w2')).json()) as { token: string }).token
    expect((await post({ action: 'cut-worker', workerId: 'w1' })).status).toBe(200)
    expect((await feed(t1)).status).toBe(404)
    expect((await feed(t2)).status).toBe(200)
    const again = ((await (await joinById(code, 'w1')).json()) as { token: string }).token
    expect((await feed(again)).status).toBe(200)
  })

  it('lists the active workers by full name and lets a worker pick their own', async () => {
    const code = await opened()
    const listed = (await (await page(code)).json()) as { workers: { id: string; name: string }[] }
    expect(listed.workers.map((w) => w.id).sort()).toEqual(['w1', 'w2', 'w3', 'w4'])
    expect(listed.workers.find((w) => w.id === 'w1')!.name).toBe('דני א')
    expect(JSON.stringify(listed)).not.toContain('050')
    const { token } = (await (await joinById(code, 'w2')).json()) as { token: string }
    const text = (await (await feed(token)).text()).replace(/\r\n /g, '')
    expect(text).toContain('s2@smartshift')
    expect(text).not.toContain('s1@smartshift')
    expect((await joinById(code, 'nobody')).status).toBe(404)
  })

  it('refuses an unknown number and a number that two workers share', async () => {
    const code = await opened()
    expect((await join(code, '0509999999')).status).toBe(404)
    expect((await join(code, '0505556666')).status).toBe(404)
    expect((await join(code, '123')).status).toBe(404)
    expect((await join('wrongcode', '0501112222')).status).toBe(404)
  })

  it('opening again keeps addresses; a new link stops the old ones; closing stops all', async () => {
    const code = await opened()
    const { token } = (await (await join(code, '0501112222')).json()) as { token: string }
    expect(await opened()).toBe(code)
    expect((await feed(token)).status).toBe(200)
    const renewed = (await (await post({ action: 'renew' })).json()) as { code: string }
    expect(renewed.code).not.toBe(code)
    expect((await feed(token)).status).toBe(404)
    expect((await page(code)).status).toBe(404)
    const { token: fresh } = (await (await join(renewed.code, '0501112222')).json()) as { token: string }
    expect((await feed(fresh)).status).toBe(200)
    await post({ action: 'close' })
    expect((await feed(fresh)).status).toBe(404)
    expect((await page(renewed.code)).status).toBe(404)
  })

  it('refuses a changed token, and a token for a team that has no open link', async () => {
    const code = await opened()
    const { token } = (await (await join(code, '0501112222')).json()) as { token: string }
    const [team, w, ep, sig] = token.split('.')
    expect((await feed(`${team}.${Buffer.from('w2').toString('base64url')}.${ep}.${sig}`)).status).toBe(404)
    expect((await feed('garbage')).status).toBe(404)
    state.team = 'tm_abcdefgh1234'
    expect((await feed(token.replace(team, 'tm_abcdefgh1234'))).status).toBe(404)
    void w
  })

  it('a cross-site POST is refused', async () => {
    const res = await POST(new Request(`${ORIGIN}/api/calendar`, { method: 'POST', headers: { origin: 'https://evil.test' }, body: '{"action":"open"}' }))
    expect(res.status).toBe(403)
  })
})
