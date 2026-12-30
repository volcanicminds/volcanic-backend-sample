import service from './service.js'
import translation from './translation.js'

export default function load() {
  describe('Unit', () => {
    service()
    translation()
  })
}
