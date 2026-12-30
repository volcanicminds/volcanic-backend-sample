import { PARTNER_TYPES } from '../tables/enums.js'

export const partnerBodySchema = {
  $id: 'partnerBodySchema',
  type: 'object',
  // What a caller may write, and nothing else: any other property is dropped before the handler sees it.
  additionalProperties: false,
  properties: {
    // The list the table's own check is made of: a value outside it is a 400 here, not an error of the database.
    type: { type: 'string', enum: [...PARTNER_TYPES] },
    name: { type: 'string', maxLength: 200 },
    email: { type: 'string', maxLength: 320 },
    website: { type: 'string', maxLength: 2048 }
  }
}

export const partnerSchema = {
  $id: 'partnerSchema',
  type: 'object',
  nullable: true,
  properties: {
    id: { type: 'string' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    type: { type: 'string', enum: [...PARTNER_TYPES] },
    name: { type: 'string' },
    email: { type: 'string' },
    website: { type: 'string' }
  }
}
