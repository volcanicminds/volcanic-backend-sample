//
// The sample with a tenant per schema (`SAMPLE_TENANTS=header`), and with the framework's own limit on
// the logins. A process of its own: tenancy and limits are settings of the boot.
//
import { ADMIN, TENANTS } from './setup.js'
import { startUp, tearDown } from './common/bootstrap.js'
import { expect } from 'expect'
import { bearer, call } from './common/api.js'

const password = 'Sample-pw-123456!'
const sessions: Record<string, Record<string, string>> = {}

describe('the sample with tenants', () => {
  before(async function () {
    this.timeout(60_000)
    await startUp()
    const operator = await call('POST', '/system/auth/flow/start', { method: 'password', ...ADMIN })
    expect(operator.status).toBe(200)
    for (const [slug, locator] of Object.entries(TENANTS)) {
      const admin = { email: `admin@${slug}.test`, password }
      const made = await call(
        'POST',
        '/tenants',
        { name: slug, slug, strategy: 'schema', engine: 'postgres', locator, admin: { ...admin, adminConfirmed: true } },
        bearer(operator.data.token)
      )
      expect([made.status, made.data.message]).toEqual([expect.any(Number), undefined])
      const tenant = { 'x-tenant-id': slug }
      const session = await call('POST', '/auth/flow/start', { method: 'password', ...admin }, tenant)
      expect(session.status).toBe(200)
      sessions[slug] = { ...tenant, ...bearer(session.data.token) }
    }
  })
  after(tearDown)

  it('gives each tenant an index of its own, again and again', async () => {
    const index = (slug: string, id: string, content: string) => call('POST', '/search/index', { id, content }, sessions[slug])
    const found = async (slug: string) => {
      const { status, data } = await call('POST', '/search/query', { q: 'cat' }, sessions[slug])
      expect(status).toBe(200)
      return data.matches.map(({ id }: { id: string }) => id).sort()
    }

    // The second tenant after the first has prepared its table, and the first again after the second.
    expect((await index('alpha', 'secret-of-alpha', 'the cat of alpha')).status).toBe(200)
    expect((await index('beta', 'secret-of-beta', 'the cat of beta')).status).toBe(200)
    expect((await index('alpha', 'other-of-alpha', 'another cat of alpha')).status).toBe(200)
    expect(await found('alpha')).toEqual(['other-of-alpha', 'secret-of-alpha'])
    expect(await found('beta')).toEqual(['secret-of-beta'])

    const together = await Promise.all(['alpha', 'beta', 'alpha', 'beta'].map(found))
    expect(together.map(({ length }) => length)).toEqual([2, 1, 2, 1])
  })

  it('refuses in one tenant the session of another', async () => {
    const { status } = await call('POST', '/search/query', { q: 'cat' }, { ...sessions.alpha, 'x-tenant-id': 'beta' })
    expect([401, 403]).toContain(status)
  })

  it('stops who tries one password after another', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      const attempt = { method: 'password', email: `nobody-${i}@alpha.test`, password: 'Wrong-pw-123456!' }
      statuses.push((await call('POST', '/auth/flow/start', attempt, { 'x-tenant-id': 'alpha' })).status)
    }
    expect(statuses[0]).toBe(401)
    expect(statuses.at(-1)).toBe(429)
    expect(statuses).not.toContain(200)
  })
})
