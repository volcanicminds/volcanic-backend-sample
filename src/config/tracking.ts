//
// What gets an audit trail.
//
// There is one `change_log` table per container, written inside the container the request ran in.
//
// A failed tracking write fails the request, unless a route says otherwise with
// `tracking: { strict: false }`. An untracked write on a system that promises an audit trail
// is worse than a visible error.
//
export default {
  config: {
    enableAll: false, // optional, default true
    primaryKey: 'id' // optional, default 'id'
  },
  changes: [
    {
      method: 'PUT',
      path: '/partners/:id',
      fields: { excludes: ['createdAt', 'updatedAt'] },
      entity: 'partner'
    }
  ]
}
