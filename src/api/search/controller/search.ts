import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'
import { indexDocument, searchDocuments } from '../../../services/semanticSearch.js'
import { container } from '../../../utils/context.js'

export async function index(req: FastifyRequest, _reply: FastifyReply) {
  const { id, content } = req.bodyData() as { id: string; content: string }
  return indexDocument(container(req), id, content)
}

export async function query(req: FastifyRequest, _reply: FastifyReply) {
  // `k` is always there: the schema of the route gives its default.
  const { q, k } = req.bodyData() as { q: string; k: number }
  return { query: q, matches: await searchDocuments(container(req), q, k) }
}
