import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'
import { deliverAccountMail } from '../services/auth.js'
import { container } from '../utils/context.js'

// Replaces the framework's `global.postForgotPassword`, which `POST /auth/forgot-password` declares.
// The token is there only when somebody is to receive it: the answer is the same for every address,
// and a second request within a minute brings none. Not awaited: see `deliverAccountMail`.
export async function preSerialization(req: FastifyRequest, _reply: FastifyReply, payload: unknown) {
  if (req.resetToken) {
    const { email, username } = req.bodyData() as { email?: string; username?: string }
    const users = req.server['userManager']
    // The token goes to the address the account holds, never to the one of the request.
    const account = email
      ? await users.retrieveUserByEmail(container(req), email)
      : username
        ? await users.retrieveUserByUsername(container(req), username)
        : null
    if (account?.email) void deliverAccountMail({ purpose: 'reset', to: account.email, token: req.resetToken })
  }
  return payload
}
