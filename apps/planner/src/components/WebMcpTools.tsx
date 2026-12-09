// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useWebMCP } from 'use-webmcp-tool'
import { attributeTool } from '../agents'
import { clipOutput, TOOL_SPECS, type ToolSpec } from '../webmcp'

/** One hook call per tool: registered while mounted, gone when not, errors turned into results. */
function ToolRegistration({ spec }: { readonly spec: ToolSpec }) {
  useWebMCP({
    name: spec.name,
    description: spec.description,
    inputSchema: spec.inputSchema,
    annotations: spec.annotations,
    execute: spec.execute,
    formatOutput: (result) => clipOutput(String(result)),
  })
  return null
}

/** A browser agent's changes are written to the log as its own (src/agents.ts). */
const AGENT_TOOLS = TOOL_SPECS.map((spec) => attributeTool(spec, 'agent:webmcp'))

/** Mounts the planner's WebMCP tools for the life of the app. Renders nothing. */
export function WebMcpTools() {
  return (
    <>
      {AGENT_TOOLS.map((spec) => (
        <ToolRegistration key={spec.name} spec={spec} />
      ))}
    </>
  )
}
