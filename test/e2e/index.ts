import accounts from './accounts.js'
import demo from './demo.js'
import guards from './guards.js'
import login from './login.js'
import mcp from './mcp.js'

export default function load() {
  describe('e2e', () => {
    demo()
    login()
    accounts()
    guards()
    mcp()
  })
}
