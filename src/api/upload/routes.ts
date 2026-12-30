//
// One file in a multipart form, read in memory within the limits of src/config/plugins.ts. A file is
// memory and bandwidth, so only who holds the role sends one.
//
export default {
  config: {
    title: 'Upload functions',
    description: 'Upload functions',
    controller: 'controller',
    enable: true,
    tags: ['Upload']
  },
  routes: [
    {
      method: 'POST',
      path: '/file',
      roles: [roles.custom],
      handler: 'upload.file',
      middlewares: [],
      config: {
        title: 'Upload file',
        description: 'Upload a sample file',
        consumes: ['multipart/form-data'],
        query: { $ref: 'getQueryParamsSchema' },
        body: { $ref: 'uploadBodySchema#' },
        response: {
          200: {
            description: 'Default response',
            $ref: 'uploadSchema#'
          }
        }
      }
    }
  ]
}
