import { createServer, type AddressInfo, type Socket } from 'node:net'

export interface CaughtMail {
  to: string
  subject: string
  /** The HTML of the message, decoded. */
  html: string
}

const header = (part: string, name: string) => new RegExp(`^${name}: (.*)$`, 'im').exec(part)?.[1] ?? ''

function parse(raw: string): CaughtMail {
  // A plain text part and an HTML one, each with an encoding of its own.
  const boundary = /boundary="(.+?)"/.exec(raw)?.[1]
  const parts = boundary ? raw.split(`--${boundary}`) : [raw]
  const part = parts.find((each) => header(each, 'Content-Type').startsWith('text/html')) ?? ''
  const body = part.slice(part.indexOf('\n\n') + 2)
  const quoted = header(part, 'Content-Transfer-Encoding') === 'quoted-printable'
  const html = quoted ? body.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : body
  return { to: header(raw, 'To'), subject: header(raw, 'Subject'), html }
}

/** A mail server on this machine that takes whatever comes and keeps it. */
export async function mailCatcher() {
  const caught: CaughtMail[] = []
  const sockets = new Set<Socket>()
  const server = createServer((socket) => {
    sockets.add(socket)
    let message: string | undefined
    let pending = ''
    socket.write('220 catcher\r\n')
    socket.on('error', () => undefined)
    socket.on('data', (chunk) => {
      pending += chunk.toString('utf8')
      for (let end = pending.indexOf('\r\n'); end !== -1; end = pending.indexOf('\r\n')) {
        const line = pending.slice(0, end)
        pending = pending.slice(end + 2)
        if (message !== undefined) {
          if (line === '.') {
            caught.push(parse(message))
            message = undefined
            socket.write('250 kept\r\n')
          } else message += `${line}\n`
        } else if (line === 'DATA') {
          message = ''
          socket.write('354 go on\r\n')
        } else if (line === 'QUIT') socket.end('221 bye\r\n')
        else socket.write('250 ok\r\n')
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    port: String((server.address() as AddressInfo).port),
    caught,
    /**
     * The mail to this address, one other than `after`: they leave beside the answer, so it waits for at
     * most a second.
     */
    async to(address: string, subject: RegExp, after?: CaughtMail): Promise<CaughtMail | undefined> {
      for (let i = 0; i < 50; i++) {
        const found = caught.findLast((mail) => mail !== after && mail.to === address && subject.test(mail.subject))
        if (found) return found
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      return undefined
    },
    close: () => {
      for (const socket of sockets) socket.destroy()
      return new Promise((resolve) => server.close(resolve))
    }
  }
}
