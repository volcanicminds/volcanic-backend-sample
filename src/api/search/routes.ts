//
// Semantic search on pgvector, in the container the request resolved: see the controller and
// src/services/semanticSearch.ts.
//
// Every call computes an embedding, which with a provider is a paid request to it, so both routes want
// somebody signed in, bound what they accept and declare a limit. Whoever may write the partners may
// write the index; whoever is signed in may search it.
//
const MINUTE = 60_000

export default {
  config: {
    title: 'Semantic search (pgvector)',
    description: 'Index documents and search them by meaning using pgvector',
    controller: 'controller',
    enable: true,
    tags: ['Search']
  },
  routes: [
    {
      method: 'POST',
      path: '/index',
      roles: [roles.custom],
      handler: 'search.index',
      middlewares: [],
      rateLimit: { max: 30, timeWindow: MINUTE },
      config: {
        title: 'Index a document',
        description: 'Stores a document and its embedding',
        body: {
          type: 'object',
          required: ['id', 'content'],
          additionalProperties: false,
          properties: {
            id: { type: 'string', minLength: 1, maxLength: 200 },
            content: { type: 'string', minLength: 1, maxLength: 20_000 }
          }
        }
      }
    },
    {
      method: 'POST',
      path: '/query',
      roles: [],
      handler: 'search.query',
      middlewares: ['global.isAuthenticated'],
      rateLimit: { max: 60, timeWindow: MINUTE },
      config: {
        title: 'Search documents',
        description: 'Returns the nearest documents to the query text',
        body: {
          type: 'object',
          required: ['q'],
          additionalProperties: false,
          properties: {
            q: { type: 'string', minLength: 1, maxLength: 1000 },
            k: { type: 'integer', minimum: 1, maximum: 50, default: 5 }
          }
        }
      }
    }
  ]
}
