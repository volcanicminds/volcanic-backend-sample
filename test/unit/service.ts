import { expect } from 'expect'
import { partnerService } from '../../src/services/partner.service.js'

// Called as a job or another service would, with no schema of a route in front.
export default () => {
  describe('BaseService', () => {
    it('writes the columns of the table and none of its own: the identity, the stamps, the deletion', async () => {
      const partners = partnerService.on(await global.server.provider.control())
      const nobody = { userId: null, roles: [], container: 'control' }
      const past = new Date('2020-01-01T00:00:00.000Z')
      const own = { id: 'mine', createdAt: past, updatedAt: past, deletedAt: past, invented: 'x' }

      const made = await partners.create(nobody, { name: 'service', type: 'client', ...own })
      expect(made).toMatchObject({ name: 'service', type: 'client', deletedAt: null })
      expect(made.id).not.toBe('mine')
      expect(new Date(made.createdAt).getTime()).toBeGreaterThan(past.getTime())

      const changed = await partners.update(nobody, made.id, { name: 'renamed', ...own })
      expect(changed).toMatchObject({ id: made.id, name: 'renamed', deletedAt: null })
      expect(await partners.remove(nobody, made.id)).toEqual({ affected: 1 })
      expect(await partners.update(nobody, made.id, { deletedAt: null })).toBeNull()
    })
  })
}
