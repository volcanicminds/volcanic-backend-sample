import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'

// One answer for both routes: what differs is their configuration, and so what `req.rawBody` holds.
async function answer(req: FastifyRequest, _reply: FastifyReply) {
  const rawBody = req.rawBody || null
  return { body: req.bodyData(), withRawBody: !!rawBody, rawBody }
}

export { answer as withRawBody, answer as withoutRawBody }
