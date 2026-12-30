//
// The two authentication managers the application brings (docs/AUTH_FLOW_V5.md of the framework).
//
// The data layer returns every manager that keeps data; these two do not keep any, they do
// something: compute a TOTP code, and deliver a sign-in code to a person. Both come from
// `@volcanicminds/tools`, wrapped in the contract the framework declares, and are handed to
// `startServer()` next to the layer. Without the first there is no second factor; without the
// second a flow that lists `email-otp` refuses the boot.
//
import * as mfa from '@volcanicminds/tools/mfa'
import { Mailer } from '@volcanicminds/tools/mailer'
import type { ChallengeDelivery, ChallengeDeliveryManagement, MfaManagement } from '@volcanicminds/backend'

export const mfaManager: MfaManagement & { isImplemented(): boolean } = {
  isImplemented: () => true,
  generateSetup: (appName, email) => mfa.generateSetupDetails(appName, email),
  // The matched time-step delta, not a boolean: the framework uses it to refuse a replayed code.
  verify: (token, secret) => mfa.verifyTokenDelta(token, secret)
}

/**
 * The codes delivered in development when no mail server is configured, newest last. Never in
 * production: a code in a log or in memory is a code whoever reads them can use.
 */
export const devOutbox: ChallengeDelivery[] = []

/** What each purpose says: a destruction code worded as a sign-in would hide what it confirms. */
function wording(message: ChallengeDelivery): { subject: string; intro: string } {
  const purpose = message.purpose
  switch (purpose) {
    case 'identify':
      return { subject: 'Your sign-in code', intro: 'Use this code to sign in' }
    case 'verify':
      return { subject: 'Your sign-in code', intro: 'Use this code to confirm your sign-in' }
    case 'destruction':
      return {
        subject: 'Code to destroy a tenant',
        intro: `Use this code to confirm the destruction of the data of tenant ${message.tenantId}. It cannot be undone`
      }
    default: {
      const unknown: never = purpose
      throw new Error(`No wording for the code purpose '${unknown}'`)
    }
  }
}

/** The message itself is the application's: the backend hands over data, not text. */
function compose(message: ChallengeDelivery) {
  const minutes = Math.max(1, Math.round((new Date(message.expiresAt).getTime() - Date.now()) / 60_000))
  const { subject, intro } = wording(message)
  return {
    subject: `${subject}: ${message.code}`,
    html: `<p>${intro}:</p><p style="font-size:24px;letter-spacing:4px"><strong>${message.code}</strong></p><p>It expires in ${minutes} minutes. If you did not ask for it, ignore this email.</p>`
  }
}

/** The mail server of `SMTP_HOST`, or none. */
function mailerOf(env: NodeJS.ProcessEnv): Mailer | undefined {
  if (!env.SMTP_HOST) return undefined
  return new Mailer({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    // With a user the password travels only on an encrypted connection. A relay on this machine that
    // asks for a user and speaks no TLS says so.
    ...(env.SMTP_REQUIRE_TLS === 'false' ? { requireTLS: false } : {}),
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD || '' } } : {}),
    defaultFrom: env.MAIL_FROM
  })
}

/** A token of `/auth` for the person who owns the address: to confirm it, or to choose a password again. */
export interface AccountMail {
  purpose: 'confirmation' | 'reset'
  to: string
  token: string
}

/** As `devOutbox`, for the tokens: development only. */
export const devAccountOutbox: AccountMail[] = []

function composeAccountMail({ purpose, token }: AccountMail, env: NodeJS.ProcessEnv) {
  switch (purpose) {
    case 'confirmation':
      return {
        subject: 'Confirm your address',
        html: `<p>Use this code to confirm your address:</p><p><strong>${token}</strong></p><p>If you did not ask for an account, ignore this email.</p>`
      }
    case 'reset': {
      // The page of the console that takes the token, when there is one.
      const page = env.CONSOLE_URL ? `${env.CONSOLE_URL.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(token)}` : undefined
      const how = page ? `<p><a href="${page}">Choose a new password</a></p>` : `<p>Use this code to choose a new password:</p><p><strong>${token}</strong></p>`
      return { subject: 'Choose a new password', html: `${how}<p>If you did not ask for it, ignore this email: your password stays as it is.</p>` }
    }
    default: {
      const unknown: never = purpose
      throw new Error(`No wording for the account mail '${unknown}'`)
    }
  }
}

/**
 * Sends the token, by the same rules as the sign-in codes. It never throws, because it is called while
 * the answer is on its way: an answer that waited for the mail, or failed with it, would tell a stranger
 * which addresses have an account.
 */
export async function deliverAccountMail(mail: AccountMail, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const failed = (why: unknown) => {
    if (log.e) log.error({ err: why }, `The ${mail.purpose} mail was not sent`)
  }
  try {
    const mailer = mailerOf(env)
    if (mailer) {
      await mailer.send({ to: mail.to, ...composeAccountMail(mail, env) })
    } else if (env.NODE_ENV === 'production') {
      failed(new Error('SMTP_HOST is not set'))
    } else {
      devAccountOutbox.push(mail)
      if (log.w) log.warn(`Token (${mail.purpose}) for ${mail.to} (development outbox, no SMTP_HOST): ${mail.token}`)
    }
  } catch (error) {
    failed(error)
  }
}

/**
 * A delivery on SMTP when `SMTP_HOST` is set; in development without it, an outbox in memory and
 * a log line; in production without it, none, so a flow that lists `email-otp` refuses the boot
 * instead of starting with sign-in codes nobody receives.
 */
export function challengeDeliveryManager(env: NodeJS.ProcessEnv = process.env): ChallengeDeliveryManagement | undefined {
  const mailer = mailerOf(env)
  if (mailer) {
    return {
      isImplemented: () => true,
      deliver: async (message) => {
        await mailer.send({ to: message.to, ...compose(message) })
      }
    }
  }

  if (env.NODE_ENV === 'production') {
    if (log.e) log.error('Sign-in codes: SMTP_HOST is not set, so no email code can be delivered')
    return undefined
  }

  return {
    isImplemented: () => true,
    deliver: async (message) => {
      devOutbox.push(message)
      if (log.w) log.warn(`Code (${message.purpose}) for ${message.to} (development outbox, no SMTP_HOST): ${message.code}`)
    }
  }
}
