import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'

// Replaces the framework's `global.preAuth`: what runs before the auth routes, for a project that has
// something to check there. This one only says it was reached.
export async function preHandler(req: FastifyRequest, _reply: FastifyReply) {
  if (log.d) log.debug(`Auth route ${req.method} ${req.routeOptions.url}`)
}
