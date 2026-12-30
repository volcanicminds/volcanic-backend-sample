/* eslint-disable @typescript-eslint/no-explicit-any */
//
// Self-contained test for the semantic-search service, backed by embedded PGlite.
//
// The service takes a **container**, so the double here is a handle: a `locator`, and the `raw.query`
// the framework puts on every handle. PGlite stands in for the deployment, as a stub would: this test
// verifies the MECHANISM (index -> store -> ordered search), and an in-memory Postgres with pgvector is
// enough for it. The real handles are exercised over HTTP by `test/e2e/guards.ts` and `test/tenants.spec.ts`.
//
// No AI provider is configured, so the service uses its deterministic local embedder and the test runs
// offline.
//
import { expect } from 'expect'
import { indexDocument, searchDocuments } from '../src/services/semanticSearch.js'

const open: any[] = []

/** A container of its own: a database, and the handle a request on it would carry. */
async function container(locator: string, tenantId: string | null = null) {
  const { PGlite } = await import('@electric-sql/pglite')
  const { vector } = await import('@electric-sql/pglite-pgvector')
  const pg = await PGlite.create({ extensions: { vector } })
  open.push(pg)
  const statements: string[] = []
  let broken = false
  const handle: any = {
    kind: tenantId ? 'tenant' : 'control',
    locator,
    tenantId,
    db: {},
    tables: {},
    raw: {
      query: async (text: string, params: unknown[] = []) => {
        if (broken) throw new Error('the database is not there')
        statements.push(text)
        return pg.query(text, params as any[])
      }
    }
  }
  return { pg, handle, statements, breakIt: (now: boolean) => (broken = now) }
}

const preparations = (statements: string[]) => statements.filter((text) => /create extension/i.test(text)).length

describe('semanticSearch service (PGlite, local embedder)', () => {
  let pg: any
  let handle: any
  let statements: string[]

  before(async () => {
    ;({ pg, handle, statements } = await container('public'))
    await indexDocument(handle, 'cat', 'the cat sleeps on the sofa')
    await indexDocument(handle, 'dog', 'the dog runs in the park')
    await indexDocument(handle, 'engine', 'internal combustion engine torque')
  })

  after(async () => {
    for (const each of open) await each.close()
  })

  it('creates the table + extension and indexes documents', async () => {
    const rows = await pg.query('SELECT count(*)::int AS c FROM documents')
    expect(rows.rows[0].c).toBe(3)
  })

  it('ranks the semantically nearest document first', async () => {
    const res = await searchDocuments(handle, 'cat', 2)
    expect(res[0].id).toBe('cat')
    expect(res.length).toBe(2)
    expect(res[0].distance).toBeLessThanOrEqual(res[1].distance)
  })

  it('respects the k limit', async () => {
    const res = await searchDocuments(handle, 'dog', 1)
    expect(res.length).toBe(1)
  })

  it('upsert updates a document in place (no duplicate)', async () => {
    await indexDocument(handle, 'cat', 'the cat sleeps on the sofa', { v: 2 })
    const rows = await pg.query('SELECT count(*)::int AS c FROM documents')
    expect(rows.rows[0].c).toBe(3) // still 3, not 4
    const [top] = await searchDocuments(handle, 'cat', 1)
    expect(top.id).toBe('cat')
  })

  it('prepares a container once, and runs every call on the handle it was given', async () => {
    expect(preparations(statements)).toBe(1)

    // The next request on the same container brings a handle of its own; the first one's is given back.
    const asked: string[] = []
    const query = async (text: string, params: any[] = []) => {
      asked.push(text)
      return pg.query(text, params)
    }
    const before = statements.length
    expect((await searchDocuments({ ...handle, raw: { query } }, 'cat', 1))[0].id).toBe('cat')
    expect(asked.length).toBeGreaterThan(0)
    expect(preparations(asked)).toBe(0)
    expect(statements.length).toBe(before)
  })

  it('keeps two tenants apart, and prepares again one made anew under the same locator', async () => {
    const alpha = await container('alpha', 't-1')
    const beta = await container('beta', 't-2')
    await indexDocument(alpha.handle, 'secret', 'the cat of alpha')
    expect(await searchDocuments(beta.handle, 'cat')).toEqual([])

    const again = await container('alpha', 't-3')
    expect(await searchDocuments(again.handle, 'cat')).toEqual([])
    expect(preparations(again.statements)).toBe(1)
  })

  it('tries again after a preparation that failed', async () => {
    const late = await container('late', 't-4')
    late.breakIt(true)
    await expect(indexDocument(late.handle, 'cat', 'cat')).rejects.toThrow()
    late.breakIt(false)
    expect(await indexDocument(late.handle, 'cat', 'cat')).toEqual({ id: 'cat', indexed: true })
  })
})
