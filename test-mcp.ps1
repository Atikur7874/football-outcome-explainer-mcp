$ErrorActionPreference = "Stop"

$mcpUrl = if ($env:MCP_URL) { $env:MCP_URL } else { "http://localhost:3000" }
$headers = @{
  "Content-Type" = "application/json"
  "Accept"       = "application/json, text/event-stream"
}

function Invoke-Mcp([string]$body) {
  return Invoke-RestMethod -Uri "$mcpUrl/mcp" -Method Post -Headers $headers -Body $body
}

Write-Host "Health check..."
Invoke-RestMethod -Uri "$mcpUrl/health" -Method Get | Out-Null

Write-Host "Initialize..."
Invoke-Mcp '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke-test","version":"1.0.0"}}}' | Out-Null

Write-Host "Tools list..."
$toolsResponse = Invoke-Mcp '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
$toolNames = @($toolsResponse.result.tools | ForEach-Object { $_.name })
$expected = @(
  "get_match_outcome_probabilities",
  "explain_prediction_factors",
  "get_fair_odds",
  "get_prediction_confidence",
  "list_upcoming_value_candidates"
)
foreach ($name in $expected) {
  if ($toolNames -notcontains $name) {
    throw "Missing tool in tools/list: $name"
  }
}

Write-Host "Call get_fair_odds..."
$fair = Invoke-Mcp '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_fair_odds","arguments":{"homeWinProbability":0.5,"drawProbability":0.25,"awayWinProbability":0.25}}}'
if (-not $fair.result.structuredContent.fairOdds.homeWin) {
  throw "get_fair_odds did not return expected fair odds payload"
}

Write-Host "Call get_prediction_confidence..."
$confidence = Invoke-Mcp '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_prediction_confidence","arguments":{"homeWinProbability":0.34,"drawProbability":0.33,"awayWinProbability":0.33}}}'
if (-not $confidence.result.structuredContent.uncertainty) {
  throw "get_prediction_confidence did not return uncertainty"
}

Write-Host "Call explain_prediction_factors..."
$factors = Invoke-Mcp '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"explain_prediction_factors","arguments":{"homeTeam":"Arsenal","awayTeam":"Chelsea","homePointsPerMatch":2.1,"awayPointsPerMatch":1.4,"homeGoalsForPerMatch":1.9,"awayGoalsForPerMatch":1.2,"homeGoalsAgainstPerMatch":0.9,"awayGoalsAgainstPerMatch":1.4,"homeRecentTrend":0.2,"awayRecentTrend":-0.1,"homeWinProbability":0.56,"drawProbability":0.25,"awayWinProbability":0.19}}}'
if (-not $factors.result.structuredContent.factors) {
  throw "explain_prediction_factors did not return factors array"
}

Write-Host "Ping..."
Invoke-Mcp '{"jsonrpc":"2.0","id":6,"method":"ping","params":{}}' | Out-Null

Write-Host "PowerShell smoke test passed."
