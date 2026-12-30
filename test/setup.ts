//
// What every run of the suites stands on. `test/common/bootstrap.ts` imports it before anything else,
// because `@volcanicminds/backend` fills from `.env` every variable still missing when it is imported:
// what is assigned here cannot come from the development server's own settings.
//
// The database is Postgres inside the process. `DATABASE_URL=... npm test` runs on a server instead, one
// with pgvector; there the suites drop and make again the schemas named here, and touch no other.
//
export const ADMIN = { email: 'admin@sample.test', password: 'Suite-sample-123456' }

/** The multi-tenant deployment is a suite of its own (`npm run test:tenants`). */
export const TENANCY = process.env.SAMPLE_TENANTS === 'header'

/** The containers the tenants' suite makes, each a schema. */
export const TENANTS = { alpha: 'sample_alpha_test', beta: 'sample_beta_test' }

export const SCHEMA = TENANCY ? 'sample_platform_test' : 'sample_test'

/** The schemas a run starts by dropping, on a server. */
export const DISPOSABLE = TENANCY ? [SCHEMA, ...Object.values(TENANTS)] : [SCHEMA]

Object.assign(process.env, {
  NODE_ENV: 'memory',
  AUTH_MODE: 'BEARER',
  HOST: '127.0.0.1',
  PORT: TENANCY ? '2232' : '2231',
  LOG_LEVEL: process.env.LOG_LEVEL || 'silent',
  DATABASE_URL: process.env.DATABASE_URL || '',
  DB_SCHEMA: SCHEMA,
  ADMIN_EMAIL: ADMIN.email,
  ADMIN_PASSWORD: ADMIN.password,
  JWT_SECRET: 'suite-jwt-4b8e1d7a2c9f6053-suite-only',
  COOKIE_SECRET: 'suite-cookie-9a3c7e5f1b2d8046-suite-only',
  MFA_DB_SECRET: 'suite-mfa-6d1f8b3a9c2e7054-suite-only',
  MFA_DB_SECRET_PREVIOUS: '',
  // The tenants' suite checks the framework's own limit; the other logs in more often than a person.
  AUTH_RATELIMIT_MAX: TENANCY ? '10' : '100000',
  SAMPLE_TENANTS: TENANCY ? 'header' : '',
  SAMPLE_MANIFEST: 'on',
  // Nothing leaves the machine: no mail server, no provider of embeddings.
  SMTP_HOST: '',
  CONSOLE_URL: 'https://console.example.test/',
  AI_PROVIDER: '',
  AI_EMBEDDING_PROVIDER: '',
  EMBEDDING_DIM: '16',
  CORS_ORIGINS: '',
  TRUSTED_PROXIES: ''
})
