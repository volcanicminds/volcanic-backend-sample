import { expect } from 'expect'
import { call, flow, login, logout, post } from '../common/api.js'
import { mailCatcher } from '../common/mailCatcher.js'
import { deliverAccountMail, devAccountOutbox } from '../../src/services/auth.js'

//
// The two mails an account needs, sent by the project's own middlewares (`src/middleware/postAuth.ts` and
// `postForgotPassword.ts`): the code that confirms an address, and the link that chooses a password again.
// They go through a mail server of the test, read back as the person would.
//
export default () => {
  describe('the mails of an account', () => {
    const stamp = Date.now()
    const dora = { email: `dora-${stamp}@example.test`, username: `dora-${stamp}`, password: 'Sample-pw-123456!' }
    const elio = { email: `elio-${stamp}@example.test`, password: 'Sample-pw-123456!' }
    let mail: Awaited<ReturnType<typeof mailCatcher>>

    before(async () => {
      await login()
      await post('/users', dora)
      await post('/users', { ...elio, confirmed: false })
      await logout()
      mail = await mailCatcher()
      Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: mail.port, MAIL_FROM: 'sample@example.test' })
    })
    after(async () => {
      process.env.SMTP_HOST = ''
      await mail.close()
    })

    it('sends the link of a forgotten password to the address of the account, and it sets a new one', async () => {
      const asked = await call('POST', '/auth/forgot-password', { username: dora.username })
      expect([asked.status, asked.data]).toEqual([200, { ok: true }])

      const { html } = (await mail.to(dora.email, /password/))!
      const token = /href="https:\/\/console\.example\.test\/reset-password\?token=([^"]+)"/.exec(html)?.[1]
      expect(token).toEqual(expect.any(String))

      const password = 'Another-pw-654321!'
      const reset = await call('POST', '/auth/reset-password', { code: decodeURIComponent(token!), newPassword1: password, newPassword2: password })
      expect([reset.status, reset.data]).toEqual([200, { ok: true }])
      expect((await flow('start', { method: 'password', email: dora.email, password: dora.password })).status).toBe(401)
      expect((await flow('start', { method: 'password', email: dora.email, password })).status).toBe(200)
    })

    it('sends the link to the address the account holds, however the request writes it', async () => {
      const gaia = { email: `gaia-k-${stamp}@example.test`, password: 'Sample-pw-123456!' }
      await login()
      await post('/users', gaia)
      await logout()
      const before = mail.caught.length
      // U+212A, the Kelvin sign, whose lowercase is an ASCII k: another mailbox, the same lookup.
      const disguised = { email: gaia.email.replace('-k-', '-\u212A-'), username: 'anyone' }
      expect((await call('POST', '/auth/forgot-password', disguised)).status).toBe(400)
      expect((await call('POST', '/auth/forgot-password', { email: gaia.email.toUpperCase() })).status).toBe(200)
      expect(await mail.to(gaia.email, /password/)).toBeDefined()
      expect(mail.caught.slice(before).map(({ to }) => to)).toEqual([gaia.email])
    })

    it('answers the same for an address nobody has, and sends nothing', async () => {
      const known = await call('POST', '/auth/forgot-password', { email: elio.email })
      expect(await mail.to(elio.email, /password/)).toBeDefined()
      const before = mail.caught.length
      const nobody = await call('POST', '/auth/forgot-password', { email: `nobody-${stamp}@example.test` })
      expect([nobody.status, nobody.data]).toEqual([known.status, known.data])
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(mail.caught.length).toBe(before)
    })

    it('sends the code that confirms an address, at the registration and when asked again', async () => {
      const fulvia = { email: `fulvia-${stamp}@example.test`, password: 'Sample-pw-123456!' }
      const options = global.config.options as unknown as { accountCreation: { default: string }; confirmation_token_ttl: number }
      options.accountCreation.default = 'open'
      try {
        const { email, password } = fulvia
        const form = { username: `fulvia-${stamp}`, email, password1: password, password2: password }
        expect((await call('POST', '/auth/register', form)).status).toBe(200)
      } finally {
        options.accountCreation.default = 'invite'
      }
      const codeIn = ({ html }: { html: string }) => /<strong>(.+?)<\/strong>/.exec(html)![1]
      const first = (await mail.to(fulvia.email, /confirm/i))!
      expect((await flow('start', { method: 'password', ...fulvia })).status).toBe(401)

      // Within a minute of the last one the server sends no other: with a longer life for the codes this
      // one counts as older.
      const ttl = options.confirmation_token_ttl
      options.confirmation_token_ttl = 30 * 24 * 3600
      try {
        expect((await call('POST', '/auth/resend-confirmation', { email: fulvia.email })).status).toBe(200)
      } finally {
        options.confirmation_token_ttl = ttl
      }
      const second = await mail.to(fulvia.email, /confirm/i, first)
      expect((await call('POST', '/auth/confirm-email', { code: codeIn(first) })).status).toBe(200)
      // The first code used confirms the address and ends the others.
      expect((await call('POST', '/auth/confirm-email', { code: codeIn(second!) })).status).toBe(403)
      expect((await flow('start', { method: 'password', ...fulvia })).status).toBe(200)
    })

    it('fails neither the request nor the process when the mail cannot leave', async () => {
      const gone = await mailCatcher()
      await gone.close()
      const env = { SMTP_HOST: '127.0.0.1', SMTP_PORT: gone.port, MAIL_FROM: 'sample@example.test' }
      await deliverAccountMail({ purpose: 'reset', to: dora.email, token: 'lost' }, env)
      // With no mail server a production keeps the token nowhere, and a development in its outbox.
      await deliverAccountMail({ purpose: 'reset', to: dora.email, token: 'lost' }, { NODE_ENV: 'production' })
      expect(devAccountOutbox).toEqual([])
      await deliverAccountMail({ purpose: 'reset', to: dora.email, token: 'kept' }, { NODE_ENV: 'development' })
      expect(devAccountOutbox.map(({ token }) => token)).toEqual(['kept'])
    })
  })
}
