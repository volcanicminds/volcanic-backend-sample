import 'fastify'

declare module 'fastify' {
  export interface FastifyRequest {
    userContext: UserContext
  }
}

/**
 * What the application knows about the caller, derived once per request from the token.
 *
 * It is never read from a global, which could answer a request with another container's data.
 */
export interface UserContext {
  userId: string | null
  roles: string[]
  /** The container this request works on: `control`, or the tenant's id. */
  container: string
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  // Injected by @volcanicminds/backend. No container among them: it is something a request is
  // handed, never something ambient that code can reach for.
  var log: any
  var server: any
  var config: any
  var roles: any
}

export {}
