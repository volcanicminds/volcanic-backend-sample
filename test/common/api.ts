/* eslint-disable @typescript-eslint/no-explicit-any */
import { ADMIN } from '../setup.js'

export const baseURL = `http://127.0.0.1:${process.env.PORT}/`

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'
export interface Answer {
  status: number
  data: any
  headers: Record<string, string>
}

/** A request as it is: status, body and headers, without throwing on a 4xx. */
export async function call(method: Method, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const form = body instanceof FormData
  const response = await fetch(new URL(path.replace(/^\//, ''), baseURL), {
    method,
    headers: { ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...headers },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await response.text()
  const json = (response.headers.get('content-type') ?? '').startsWith('application/json')
  return { status: response.status, data: json && text ? JSON.parse(text) : text, headers: Object.fromEntries(response.headers) }
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

// The session of the helpers below: the last login, until the logout.
let session: string | undefined

async function expectOk(method: Method, path: string, body?: unknown): Promise<Answer> {
  const answer = await call(method, path, body, session ? bearer(session) : {})
  if (answer.status >= 400) {
    throw Object.assign(new Error(`${method} ${path} answered ${answer.status}: ${JSON.stringify(answer.data)}`), { response: answer })
  }
  return answer
}

/**
 * A login with a password (docs/AUTH_FLOW_V5.md of the framework). The tests run in bearer mode,
 * so a completed login answers 200 with the token; a 202 means a further stage is owed, and this
 * helper, which is for subjects that owe none, says so instead of guessing.
 */
export async function login(email = ADMIN.email, password = ADMIN.password) {
  session = undefined
  const { status, data } = await expectOk('POST', '/auth/flow/start', { method: 'password', email, password })
  if (status === 202) throw new Error(`login(${email}) owes a further stage: ${JSON.stringify(data.stage)}`)
  return useToken(data)
}

/** Keeps the token of a completed login for the next requests. */
export function useToken(data: { token: string }) {
  session = data.token
  return data
}

/** A flow request as it is, status and body, without a token and without throwing on 4xx. */
export async function flow(path: 'start' | 'step' | 'challenge' | 'cancel', body: Record<string, unknown>) {
  const { status, data } = await call('POST', `/auth/flow/${path}`, body)
  return { status, data }
}

export async function logout() {
  session = undefined
}

export const get = async (path: string) => (await expectOk('GET', path)).data
export const get_with_headers = async (path: string) => expectOk('GET', path)
export const post = async (path: string, body: unknown) => (await expectOk('POST', path, body)).data
export const put = async (path: string, body: unknown) => (await expectOk('PUT', path, body)).data
export const del = async (path: string) => (await expectOk('DELETE', path)).data
