# Docker

> Images based on **node:26-bookworm-slim** (Node 26 or later). glibc is preferred over musl because `bcrypt`
> runs on the libuv threadpool, where the musl allocator causes contention under load; bookworm ships
> native prebuilts and gives more predictable runtime performance. The sample uses the data layer of
> `@volcanicminds/backend` (`drizzle-orm`, `pg`, `bcrypt`): a reachable Postgres is required to run it.

## PostgreSQL

The semantic search needs the `vector` extension, so the image is pgvector's, on PostgreSQL 18:

```zsh
# without data mount
docker run -d --name volcanic-sample-database \
  -e POSTGRES_USER=sample -e POSTGRES_PASSWORD=sample -e POSTGRES_DB=sample \
  -p 127.0.0.1:5432:5432 pgvector/pgvector:pg18

# with data mount
docker run -d --name volcanic-sample-database \
  -e POSTGRES_USER=sample -e POSTGRES_PASSWORD=sample -e POSTGRES_DB=sample \
  -p 127.0.0.1:5432:5432 \
  -v ${PWD}/data:/var/lib/postgresql \
  pgvector/pgvector:pg18
```

`DATABASE_URL` in `.env.example` is the address of this container.

## pgAdmin (PostgreSQL GUI client)

```zsh
docker network create vminds
docker network connect vminds volcanic-sample-database

docker run -d --name volcanic-pgadmin --network vminds -p 127.0.0.1:5051:80 \
  -e PGADMIN_DEFAULT_EMAIL=admin@example.com -e PGADMIN_DEFAULT_PASSWORD=<a password> \
  dpage/pgadmin4
```

Open `http://127.0.0.1:5051`, log in with that email and password and add a server: host
`volcanic-sample-database`, port 5432, user and password of the database.

## Build and run

The images install the packages from the registry. As long as `package.json` takes
`@volcanicminds/backend` and `@volcanicminds/tools` from the checkouts next door (`file:../`), those
folders are outside what Docker sees and `npm ci` stops: put versions of the registry, or two `npm pack`
archives copied into this folder, in `package.json` and in the lockfile first. With the archives:

```zsh
npm pack --pack-destination . ../volcanic-backend ../volcanic-tools
npm install ./volcanicminds-backend-5.0.0.tgz ./volcanicminds-tools-5.0.0.tgz
```

```zsh
# dev (hot reload through tsx watch; the source is a volume, and `.env` is in it)
docker build -f Dockerfile -t volcanic-backend-sample:dev .
docker run --rm -p 2230:2230 \
  -v ${PWD}:/usr/src/app -v /usr/src/app/node_modules \
  -e HOST=0.0.0.0 -it volcanic-backend-sample:dev

# prod (multi-stage: tsc build and slim runtime)
docker build -f Dockerfile.prod -t volcanic-backend-sample-prod .
docker run -d --name volcanic-sample -p 2230:2230 --env-file .env.production \
  -e HOST=0.0.0.0 volcanic-backend-sample-prod

# stop it with more time than the server gives itself to finish (SHUTDOWN_TIMEOUT_MS, 30 seconds)
docker stop -t 35 volcanic-sample
```

- The environment of production is a file of its own, never part of the image: the build leaves every
  `.env` out. It needs secrets of its own, `CORS_ORIGINS`, and `SMTP_HOST` for the sign-in codes; the
  server says at the start what is missing. `--env-file` takes everything after the `=`, quotes
  included, so write the values without them.
- The production image runs `node` directly, as the user `node`, from `dist`, where the build puts this
  project's `migrations` too.
- **Network.** Between containers, use a shared network (`docker network create vminds`, and
  `--network vminds` on both) and the name of the database's container as the host of `DATABASE_URL`:
  `postgres://sample:sample@volcanic-sample-database:5432/sample`. On Docker Desktop
  `host.docker.internal` reaches the machine instead.
