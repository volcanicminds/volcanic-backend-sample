//
// The sample's MCP server (T-14.7 of the framework): an assistant connected to `/mcp` acts as the
// person whose credential it presents, a session or an integration token, and sees what that
// person would see.
//
// The tools reach the application only through its API, with `server.inject` and the caller's
// own cookie or Authorization header: never a service credential, never the database. So every
// rule of a route holds for the assistant too: its roles, the rows the service restricts, and the
// step-up of a `freshAuth` route, which reaches the client as the tool's error.
//
import { createMcpHandler, defineTool, originsFromList } from '@volcanicminds/tools/mcp'
import { z } from 'zod'

const myProfile = defineTool({
  name: 'my_profile',
  description: 'The profile of the person using the assistant: first name, last name and language',
  input: z.object({}),
  execute: (_input, { call }) => call({ method: 'GET', path: '/profile' })
})

const findPartners = defineTool({
  name: 'find_partners',
  description: 'Partners whose name contains the given text, ignoring case; without a name, the first page of all of them',
  input: z.object({
    name: z.string().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).default(20)
  }),
  execute: ({ name, pageSize }, { call }) =>
    call({
      method: 'GET',
      path: '/partners',
      query: { ...(name ? { 'name:containsi': name } : {}), _pageSize: String(pageSize) }
    })
})

const deletePartner = defineTool({
  name: 'delete_partner',
  description: 'Deletes a partner by id. Allowed only to a person who confirmed their identity in the last minutes',
  // A uuid cannot carry a '/' or a '?': the id stays one path segment.
  input: z.object({ id: z.uuid() }),
  execute: ({ id }, { call }) => call({ method: 'DELETE', path: `/partners/${id}` })
})

// Built when the controller is loaded, so a missing MCP SDK or a malformed origin stops the boot
// instead of the first assistant that connects.
export const mcp = await createMcpHandler({
  name: 'volcanic-backend-sample',
  // The version of this tool surface, not of the package: it changes when a tool does.
  version: '1.0.0',
  tools: [myProfile, findPartners, deletePartner],
  // The browser origins the API already trusts. MCP clients that are not browsers send no `Origin` and
  // are not affected.
  allowedOrigins: originsFromList(process.env.CORS_ORIGINS),
  onError: (error, tool) => {
    if (log.e) log.error(`MCP tool ${tool} failed: ${error instanceof Error ? error.stack : String(error)}`)
  }
})
