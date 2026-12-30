//
// `req.rawBody`: the payload exactly as it arrived, which a webhook needs to check a signature. It is a
// second copy in memory, so only the route that asks for it has it.
//
// A webhook of yours has no user behind it: give it `roles: []`, and let its handler refuse a body whose
// signature does not match. These two show the mechanism and check no signature, so they want a role.
//
const body = { type: 'object', nullable: true, properties: { test: { type: 'string' } } }
const response = { 200: { type: 'object', additionalProperties: true } }

export default {
  config: {
    title: 'Raw body functions',
    description: 'The payload of a request as it arrived',
    controller: 'controller',
    enable: true,
    tags: ['Raw body']
  },
  routes: [
    {
      method: 'POST',
      path: '/with',
      roles: [roles.custom],
      handler: 'rawbody.withRawBody',
      middlewares: [],
      config: { title: 'With req.rawBody', description: 'With req.rawBody', rawBody: true, body, response }
    },
    {
      method: 'POST',
      path: '/without',
      roles: [roles.custom],
      handler: 'rawbody.withoutRawBody',
      middlewares: [],
      config: { title: 'Without req.rawBody', description: 'Without req.rawBody', body, response }
    }
  ]
}
