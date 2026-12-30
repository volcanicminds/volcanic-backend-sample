import { FastifyReply, FastifyRequest } from '@volcanicminds/backend'

export async function file(req: FastifyRequest, reply: FastifyReply) {
  const data = req.isMultipart() ? await req.file() : undefined
  if (!data) return reply.status(400).send({ statusCode: 400, error: 'Bad Request', message: 'Missing the file to upload' })

  // In memory, up to the `fileSize` of src/config/plugins.ts. What to do with it is up to the project.
  const { length } = await data.toBuffer()
  if (log.d) log.debug({ filename: data.filename, size: length }, 'File received')
  return { ok: true }
}
