import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'
import { partnerService } from '../../../services/partner.service.js'
import { container, userContext } from '../../../utils/context.js'

//
// Thin controllers: read the request, hand the container to the service, answer.
//
// `container(req)` is the only way to the data: there is no global connection to fall back to, and a
// request that lost its container fails loudly instead of reading someone else's data.
//
export async function count(req: FastifyRequest, _reply: FastifyReply) {
  return partnerService.on(container(req)).count(userContext(req), req.data())
}

export async function find(req: FastifyRequest, reply: FastifyReply) {
  const { headers, records } = await partnerService.on(container(req)).findAll(userContext(req), req.data())
  return reply.type('application/json').headers(headers).send(records)
}

export async function findOne(req: FastifyRequest, reply: FastifyReply) {
  const { id } = req.parameters()
  const partner = id ? await partnerService.on(container(req)).findOne(userContext(req), id) : null
  return partner || reply.status(404).send()
}

export async function create(req: FastifyRequest, _reply: FastifyReply) {
  // Only the body: a create steered by the query string is a create whose values can be put
  // in a link (`req.data()` merges the two).
  const { id: _id, ...data } = req.bodyData()
  return partnerService.on(container(req)).create(userContext(req), data)
}

export async function update(req: FastifyRequest, reply: FastifyReply) {
  const { id } = req.parameters()
  if (!id) {
    return reply.status(400).send('Missing required id parameter')
  }

  const updated = await partnerService.on(container(req)).update(userContext(req), id, req.bodyData())
  return updated || reply.status(404).send()
}

export async function remove(req: FastifyRequest, reply: FastifyReply) {
  const { id } = req.parameters()
  if (!id) {
    return reply.status(404).send()
  }
  // A soft delete: the row keeps its place and stops being read, and the body says so.
  const { affected } = await partnerService.on(container(req)).remove(userContext(req), id)
  if (!affected) return reply.status(404).send()
  return { id, deleted: true }
}

export async function removeMany(req: FastifyRequest, reply: FastifyReply) {
  const { ids = [] } = req.bodyData()
  if (!ids.length) {
    return reply.status(400).send()
  }
  return partnerService.on(container(req)).removeMany(userContext(req), ids)
}

