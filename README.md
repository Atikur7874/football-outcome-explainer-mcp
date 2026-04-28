# football-outcome-explainer-mcp

Explainable football match outcome prediction MCP with fair odds, confidence scoring, and factor-level reasoning for bettors, analysts, and developers.

[![Available on MCPize](https://img.shields.io/badge/MCPize-Available-blue)](https://mcpize.com/servers/football-outcome-explainer-mcp)
[![Available on MCPize](https://img.shields.io/badge/MCPize-Available-blue)](https://mcpize.com/mcp/football-outcome-explainer-mcp)

## Tools

| Tool | Description |
|------|-------------|
| `get_match_outcome_probabilities` | Predicts home/draw/away probabilities from team form and Elo-like signal |
| `explain_prediction_factors` | Returns weighted explanation factors for model output |
| `get_fair_odds` | Converts probabilities into margin-free decimal odds |
| `get_prediction_confidence` | Calculates confidence tier and uncertainty |
| `list_upcoming_value_candidates` | Ranks upcoming fixtures by model-vs-market edge |

## Quick Start

### Run locally

```bash
npm install
cp .env.example .env
# Add your FOOTBALL_DATA_API_KEY in .env
npm run dev
```

Server endpoint: `http://localhost:8080/mcp`  
Health check: `http://localhost:8080/health`

### Dev commands

```bash
npm run dev
npm run build
npm test
```

## Configuration

| Variable | Required | Description |
|----------|----------|-------------|
| `FOOTBALL_DATA_API_KEY` | Yes | football-data.org API key for fixtures/results |
| `PORT` | No | HTTP port (default `8080`) |
| `NODE_ENV` | No | `development` or `production` |

## MCP Protocol Smoke Test

```bash
bash test-mcp.sh
```

This checks initialize, `tools/list`, and core `tools/call` flows.

## Deploy

```bash
mcpize login
mcpize secrets set FOOTBALL_DATA_API_KEY your-key-here
mcpize deploy
```

## Connect via MCPize

Marketplace page: https://mcpize.com/mcp/football-outcome-explainer-mcp

### Per-client install commands

```bash
# Claude
claude mcp add --transport http football-outcome-explainer-mcp https://football-outcome-explainer-mcp.mcpize.run/mcp

# Cursor
cursor mcp add football-outcome-explainer-mcp https://football-outcome-explainer-mcp.mcpize.run/mcp

# Windsurf
windsurf mcp add football-outcome-explainer-mcp https://football-outcome-explainer-mcp.mcpize.run/mcp

# Cline
cline mcp add football-outcome-explainer-mcp https://football-outcome-explainer-mcp.mcpize.run/mcp
```

### JSON config

```json
{
  "mcpServers": {
    "football-outcome-explainer-mcp": {
      "url": "https://football-outcome-explainer-mcp.mcpize.run/mcp"
    }
  }
}
```

## License

MIT
