#!/usr/bin/env bash
set -euo pipefail

MCP_URL="${MCP_URL:-http://localhost:8080}"

request() {
  local payload="$1"
  curl -sS -X POST "${MCP_URL}/mcp" \
    -H "Content-Type: application/json" \
    -H "Accept: application/json, text/event-stream" \
    -d "${payload}"
}

echo "Health check..."
curl -sS "${MCP_URL}/health" >/dev/null

echo "initialize..."
request '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke-test","version":"1.0.0"}}}' >/dev/null

echo "tools/list..."
TOOLS="$(request '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}')"
echo "${TOOLS}" | rg -q "get_match_outcome_probabilities"
echo "${TOOLS}" | rg -q "explain_prediction_factors"
echo "${TOOLS}" | rg -q "get_fair_odds"
echo "${TOOLS}" | rg -q "get_prediction_confidence"
echo "${TOOLS}" | rg -q "list_upcoming_value_candidates"

echo "tools/call get_fair_odds..."
request '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_fair_odds","arguments":{"homeWinProbability":0.5,"drawProbability":0.25,"awayWinProbability":0.25}}}' | rg -q "fairOdds"

echo "tools/call get_prediction_confidence..."
request '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_prediction_confidence","arguments":{"homeWinProbability":0.34,"drawProbability":0.33,"awayWinProbability":0.33}}}' | rg -q "uncertainty"

echo "tools/call explain_prediction_factors..."
request '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"explain_prediction_factors","arguments":{"homeTeam":"Arsenal","awayTeam":"Chelsea","homePointsPerMatch":2.1,"awayPointsPerMatch":1.4,"homeGoalsForPerMatch":1.9,"awayGoalsForPerMatch":1.2,"homeGoalsAgainstPerMatch":0.9,"awayGoalsAgainstPerMatch":1.4,"homeRecentTrend":0.2,"awayRecentTrend":-0.1,"homeWinProbability":0.56,"drawProbability":0.25,"awayWinProbability":0.19}}}' | rg -q "factors"

echo "ping..."
request '{"jsonrpc":"2.0","id":6,"method":"ping","params":{}}' >/dev/null

echo "Smoke test passed."
