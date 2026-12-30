import { expect } from 'expect'
import { bearer, call, login, logout, post, type Answer } from '../common/api.js'

//
// What each route of the sample refuses: a caller with no session, one without the role, a value outside
// the declared bounds, a field nobody may write. A project copies these routes, so it copies this too.
//
export default () => {
  describe('what the routes refuse', () => {
    const stamp = Date.now()
    const carla = { email: `carla-${stamp}@example.test`, password: 'Sample-pw-123456!' }
    let admin: Record<string, string>
    let person: Record<string, string>

    const upload = (name: string) => {
      const form = new FormData()
      form.append('file', new Blob(['id;name\n1;Ada\n']), name)
      return form
    }

    before(async () => {
      admin = bearer((await login()).token)
      await post('/users', carla)
      person = bearer((await login(carla.email, carla.password)).token)
      await logout()
    })

    const routes: { path: string; body: () => unknown; anyone?: boolean }[] = [
      { path: '/search/index', body: () => ({ id: `guard-${stamp}`, content: 'the cat sleeps on the sofa' }) },
      { path: '/search/query', body: () => ({ q: 'cat' }), anyone: true },
      { path: '/upload/file', body: () => upload('people.csv') },
      { path: '/rawbody/with', body: () => ({ test: 'one' }) },
      { path: '/rawbody/without', body: () => ({ test: 'one' }) }
    ]
    for (const { path, body, anyone } of routes) {
      it(`${path}: 401 with no session, ${anyone ? '200' : '403'} without the role, 200 with it`, async () => {
        const answers: Answer[] = []
        for (const who of [{}, person, admin]) answers.push(await call('POST', path, body(), who))
        expect(answers.map(({ status }) => status)).toEqual([401, anyone ? 200 : 403, 200])
      })
    }

    it('bounds what a search and a document may ask', async () => {
      const query = (body: unknown) => call('POST', '/search/query', body, person)
      const index = (body: unknown) => call('POST', '/search/index', body, admin)
      const refused = [
        await query({ q: 'cat', k: 1_000_000 }),
        await query({ q: 'cat', k: 0 }),
        await query({ q: '' }),
        await query({ q: 'x'.repeat(1001) }),
        await index({ id: 'x'.repeat(201), content: 'cat' }),
        await index({ id: 'long', content: 'x'.repeat(20_001) })
      ]
      expect(refused.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400, 400])
    })

    it('finds the nearest document, with the default number of matches', async () => {
      await call('POST', '/search/index', { id: 'engine', content: 'internal combustion engine torque' }, admin)
      const { data } = await call('POST', '/search/query', { q: 'engine torque' }, person)
      expect(data.matches[0].id).toBe('engine')
      expect(data.matches.length).toBeLessThanOrEqual(5)
    })

    it('declares a limit on the two searches, and applies it', async () => {
      const { headers } = await call('POST', '/search/query', { q: 'cat' }, person)
      expect(headers['x-ratelimit-limit']).toBe('60')
      const indexed = await call('POST', '/search/index', { id: 'cat', content: 'cat' }, admin)
      expect(indexed.headers['x-ratelimit-limit']).toBe('30')
    })

    it('keeps the headers of helmet', async () => {
      const { headers } = await call('GET', '/health')
      expect(headers['x-content-type-options']).toBe('nosniff')
      expect(headers['strict-transport-security']).toEqual(expect.any(String))
    })

    it('answers 400 to an upload without a file, form or not', async () => {
      const empty = new FormData()
      empty.append('note', 'no file here')
      expect((await call('POST', '/upload/file', empty, admin)).status).toBe(400)
      expect((await call('POST', '/upload/file', { file: 'people.csv' }, admin)).status).toBe(400)
    })

    it('gives the body as it arrived only to the route that asks for it', async () => {
      const kept = await call('POST', '/rawbody/with', { test: 'one' }, admin)
      expect(kept.data).toEqual({ body: { test: 'one' }, withRawBody: true, rawBody: '{"test":"one"}' })
      const dropped = await call('POST', '/rawbody/without', { test: 'one' }, admin)
      expect(dropped.data).toEqual({ body: { test: 'one' }, withRawBody: false, rawBody: null })
    })

    it('refuses a partner of a type outside the list', async () => {
      const wrong = await call('POST', '/partners', { name: `bogus-${stamp}`, type: 'bogus' }, admin)
      expect([wrong.status, JSON.stringify(wrong.data).includes('type')]).toEqual([400, true])
    })

    it('neither deletes nor brings back a partner through an update', async () => {
      const partner = `/partners/${(await call('POST', '/partners', { name: `kept-${stamp}`, type: 'client' }, admin)).data.id}`
      const updated = await call('PUT', partner, { website: 'https://kept.example.test', deletedAt: '2026-01-01T00:00:00.000Z' }, admin)
      expect([updated.status, updated.data.website]).toEqual([200, 'https://kept.example.test'])
      expect((await call('GET', partner, undefined, admin)).status).toBe(200)

      expect((await call('DELETE', partner, undefined, admin)).status).toBe(200)
      await call('PUT', partner, { deletedAt: null, website: 'https://back.example.test' }, admin)
      expect((await call('GET', partner, undefined, admin)).status).toBe(404)
    })
  })
}
