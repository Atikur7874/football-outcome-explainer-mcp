# football-outcome-explainer-mcp

## Project structure

- `src/index.ts`: Express + MCP server bootstrap, tool registration, transport handling, and dev request logging
- `src/tools.ts`: Pure model/statistics functions (Poisson-style probabilities, fair odds, confidence, explanations)
- `src/lib/api-client.ts`: football-data.org integration helpers
- `src/lib/cache.ts`: shared TTL cache helpers
- `src/lib/errors.ts`: standardized tool error payloads
- `tests/tools.test.ts`: unit tests for pure logic in `src/tools.ts`
- `test-mcp.sh`: MCP protocol smoke test script

## Key commands

- `npm run dev` - Start local server with hot reload
- `npm run build` - TypeScript build
- `npm test` - Run unit tests
- `bash test-mcp.sh` - Run protocol smoke test (requires server running)
- `mcpize dev --playground` - Tunnel + interactive MCP testing
- `mcpize doctor` - Pre-deploy checks
- `mcpize deploy` - Deploy to MCPize

## Environment variables

- `FOOTBALL_DATA_API_KEY` (required): a0c4c21ce6534a699229d6a0595a33a6
- `PORT` (optional): HTTP port (default `8080`)
- `NODE_ENV` (optional): `development` or `production`

## Adding a new tool

1. Add pure computation/business logic to `src/tools.ts` (test-first where possible)
2. Register tool in `src/index.ts` with strict `zod` input + output schemas
3. Return both `content` and `structuredContent`
4. Add unit tests in `tests/tools.test.ts`
5. If external API is needed, add client method in `src/lib/api-client.ts` and cache via `readThroughCache`

## Guardrails

- Keep HTTP transport (`StreamableHTTPServerTransport`) unchanged for MCPize compatibility
- Do not remove `/health` endpoint
- Handle external API failures via `toolError(...)` to avoid crashing tool calls
- Avoid hardcoding market/odds data in production paths; current placeholders are explicitly temporary
