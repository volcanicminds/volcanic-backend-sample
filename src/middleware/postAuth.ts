import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'
import { deliverAccountMail } from '../services/auth.js'

// Replaces the framework's `global.postAuth`, which its `/auth` routes declare: the router looks
// in this project's `src/middleware/` first. Named after WHEN it runs (after an auth route has
// answered) and exporting the Fastify hook it becomes, because the router groups middleware by
// export name.
//
// Two of those routes leave a token here for the person to confirm their address with:
// `POST /auth/register` and `POST /auth/resend-confirmation`. Not awaited: see `deliverAccountMail`.
export async function preSerialization(req: FastifyRequest, _reply: FastifyReply, payload: unknown) {
  const { email } = req.bodyData() as { email?: string }
  if (req.confirmationToken && email) void deliverAccountMail({ purpose: 'confirmation', to: email, token: req.confirmationToken })
  return payload
}
