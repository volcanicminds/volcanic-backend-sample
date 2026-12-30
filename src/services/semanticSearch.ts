//
// Semantic search demo: pgvector through `PgVectorStore` of @volcanicminds/tools.
//
// The store writes its own SQL and needs only something that runs it. Here that is `raw.query` of the
// container the request was given, so the table lives beside that container's other tables and two
// tenants never search each other's documents.
//
// Embeddings: in production you generate them with a real provider via `embedText` (set
// AI_EMBEDDING_PROVIDER, the model and its API key, and EMBEDDING_DIM to the size the model answers
// with). To keep this sample runnable with no API key, without a provider a tiny deterministic local
// embedder stands in. DO NOT use the local embedder for real search quality.
//
import { PgVectorStore, embedText } from '@volcanicminds/tools/ai'
import type { DataHandle } from '@volcanicminds/backend'
import { access } from '@volcanicminds/backend/db'

const DIM = Number(process.env.EMBEDDING_DIM || 16)
const hasProvider = !!(process.env.AI_EMBEDDING_PROVIDER || process.env.AI_PROVIDER)

// Deterministic bag-of-words hashing embedder: no network, fixed dimensions.
// Good enough to demo nearest-neighbour ordering; not for production.
function localEmbed(text: string): number[] {
  const v = new Array(DIM).fill(0)
  for (const token of text.toLowerCase().split(/\W+/).filter(Boolean)) {
    let h = 0
    for (let i = 0; i < token.length; i++) h = (h * 31 + token.charCodeAt(i)) >>> 0
    v[h % DIM] += 1
  }
  // L2-normalize so cosine distance behaves well.
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1
  return v.map((x) => x / norm)
}

async function embed(text: string): Promise<number[]> {
  return hasProvider ? embedText(text) : localEmbed(text)
}

// The containers whose extension, table and indexes this process has already seen in place. Only that
// is remembered: a store kept from one request would go on using a connection the request gave back.
const prepared = new Map<string, Promise<void>>()

/** The store of this container, for this call alone, on a table that exists. */
async function storeOf(handle: DataHandle): Promise<PgVectorStore> {
  const { raw, locator, tenantId } = access(handle, 'semanticSearch')
  const store = new PgVectorStore({ query: raw.query, table: 'documents', dimensions: DIM, distance: 'cosine' })

  // The tenant beside its locator: one destroyed and made again under the same name has no table yet.
  const container = JSON.stringify([tenantId ?? null, locator ?? null])
  let ready = prepared.get(container)
  if (!ready) {
    ready = store.init()
    prepared.set(container, ready)
    // A database without pgvector today may have it tomorrow: the next call tries again.
    ready.catch(() => prepared.delete(container))
  }
  await ready
  return store
}

export async function indexDocument(handle: DataHandle, id: string, content: string, metadata?: Record<string, unknown>) {
  const store = await storeOf(handle)
  await store.upsert(id, content, await embed(content), metadata)
  return { id, indexed: true }
}

export async function searchDocuments(handle: DataHandle, query: string, k = 5) {
  const store = await storeOf(handle)
  return store.search(await embed(query), k)
}
