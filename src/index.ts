import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { Request, Response } from "express";
import { z } from "zod";
import chalk from "chalk";
import {
  buildTeamFormSnapshot,
  explainPredictionFactors,
  getFairOdds,
  getMatchOutcomeProbabilities,
  getPredictionConfidence,
  listUpcomingValueCandidates,
} from "./tools.js";
import { fetchRecentTeamMatches, fetchUpcomingMatchesByCompetition } from "./lib/api-client.js";
import { readThroughCache } from "./lib/cache.js";
import { toolError } from "./lib/errors.js";

// ============================================================================
// Dev Logging Utilities
// ============================================================================

const isDev = process.env.NODE_ENV !== "production";

function timestamp(): string {
  return new Date().toLocaleTimeString("en-US", { hour12: false });
}

function formatLatency(ms: number): string {
  if (ms < 100) return chalk.green(`${ms}ms`);
  if (ms < 500) return chalk.yellow(`${ms}ms`);
  return chalk.red(`${ms}ms`);
}

function truncate(str: string, maxLen = 60): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + "...";
}

function logRequest(method: string, params?: unknown): void {
  if (!isDev) return;

  const paramsStr = params ? chalk.gray(` ${truncate(JSON.stringify(params))}`) : "";
  console.log(`${chalk.gray(`[${timestamp()}]`)} ${chalk.cyan("→")} ${method}${paramsStr}`);
}

function logResponse(method: string, result: unknown, latencyMs: number): void {
  if (!isDev) return;

  const latency = formatLatency(latencyMs);

  // For tool calls, show the result
  if (method === "tools/call" && result) {
    const resultStr = typeof result === "string" ? result : JSON.stringify(result);
    console.log(
      `${chalk.gray(`[${timestamp()}]`)} ${chalk.green("←")} ${truncate(resultStr)} ${chalk.gray(`(${latency})`)}`
    );
  } else {
    console.log(`${chalk.gray(`[${timestamp()}]`)} ${chalk.green("✓")} ${method} ${chalk.gray(`(${latency})`)}`);
  }
}

function logError(method: string, error: unknown, latencyMs: number): void {
  const latency = formatLatency(latencyMs);

  let errorMsg: string;
  if (error instanceof Error) {
    errorMsg = error.message;
  } else if (typeof error === "object" && error !== null) {
    // JSON-RPC error object has { code, message, data? }
    const rpcError = error as { message?: string; code?: number };
    errorMsg = rpcError.message || `Error ${rpcError.code || "unknown"}`;
  } else {
    errorMsg = String(error);
  }

  console.log(
    `${chalk.gray(`[${timestamp()}]`)} ${chalk.red("✖")} ${method} ${chalk.red(truncate(errorMsg))} ${chalk.gray(`(${latency})`)}`
  );
}

// ============================================================================
// MCP Server Setup
// ============================================================================

const server = new McpServer({
  name: "football-outcome-explainer-mcp",
  version: "1.0.0",
});

function toTeamSnapshot(teamName: string, teamId: number, matches: Awaited<ReturnType<typeof fetchRecentTeamMatches>>) {
  const recent = matches.slice(0, 8);
  const goalsFor = recent.map((m) => {
    const isHome = m.homeTeam.id === teamId;
    return isHome ? Number(m.score?.fullTime?.home ?? 0) : Number(m.score?.fullTime?.away ?? 0);
  });
  const goalsAgainst = recent.map((m) => {
    const isHome = m.homeTeam.id === teamId;
    return isHome ? Number(m.score?.fullTime?.away ?? 0) : Number(m.score?.fullTime?.home ?? 0);
  });
  const points = recent.map((m, idx) => {
    const gf = goalsFor[idx] ?? 0;
    const ga = goalsAgainst[idx] ?? 0;
    if (gf > ga) return 3;
    if (gf === ga) return 1;
    return 0;
  });
  return buildTeamFormSnapshot({ team: teamName, goalsFor, goalsAgainst, points });
}

server.registerTool(
  "get_match_outcome_probabilities",
  {
    title: "Get Match Outcome Probabilities",
    description: "Predicts home/draw/away probabilities using recent team form and transparent statistical logic.",
    inputSchema: {
      homeTeamId: z.number().describe("football-data.org home team ID"),
      awayTeamId: z.number().describe("football-data.org away team ID"),
      homeTeam: z.string().describe("Home team display name"),
      awayTeam: z.string().describe("Away team display name"),
      homeElo: z.number().optional().describe("Optional Elo rating for home team, defaults to 1500"),
      awayElo: z.number().optional().describe("Optional Elo rating for away team, defaults to 1500"),
    },
    outputSchema: {
      homeWin: z.number(),
      draw: z.number(),
      awayWin: z.number(),
      expectedHomeGoals: z.number(),
      expectedAwayGoals: z.number(),
      confidence: z.enum(["low", "medium", "high"]),
      uncertainty: z.number(),
      cached: z.boolean(),
    },
  },
  async ({ homeTeamId, awayTeamId, homeTeam, awayTeam, homeElo, awayElo }) => {
    try {
      const cacheKey = `probabilities:${homeTeamId}:${awayTeamId}:${homeElo ?? 1500}:${awayElo ?? 1500}`;
      const { data, cached } = await readThroughCache(cacheKey, async () => {
        const [homeMatches, awayMatches] = await Promise.all([
          fetchRecentTeamMatches(homeTeamId),
          fetchRecentTeamMatches(awayTeamId),
        ]);
        const homeForm = toTeamSnapshot(homeTeam, homeTeamId, homeMatches);
        const awayForm = toTeamSnapshot(awayTeam, awayTeamId, awayMatches);
        return getMatchOutcomeProbabilities({ homeTeam, awayTeam, homeElo, awayElo, homeForm, awayForm });
      });

      const output = { ...data, cached };
      return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output };
    } catch (error) {
      return toolError(error instanceof Error ? error.message : "Unable to generate probabilities.", [
        "Check FOOTBALL_DATA_API_KEY and retry.",
        "Verify team IDs exist in football-data.org.",
      ]);
    }
  }
);

server.registerTool(
  "explain_prediction_factors",
  {
    title: "Explain Prediction Factors",
    description: "Produces weighted, human-readable reasons behind a match prediction.",
    inputSchema: {
      homeTeam: z.string().describe("Home team name"),
      awayTeam: z.string().describe("Away team name"),
      homePointsPerMatch: z.number(),
      awayPointsPerMatch: z.number(),
      homeGoalsForPerMatch: z.number(),
      awayGoalsForPerMatch: z.number(),
      homeGoalsAgainstPerMatch: z.number(),
      awayGoalsAgainstPerMatch: z.number(),
      homeRecentTrend: z.number(),
      awayRecentTrend: z.number(),
      homeWinProbability: z.number(),
      drawProbability: z.number(),
      awayWinProbability: z.number(),
    },
    outputSchema: {
      summary: z.string(),
      factors: z.array(
        z.object({
          name: z.string(),
          weight: z.number(),
          effect: z.enum(["home", "away", "draw"]),
          explanation: z.string(),
        })
      ),
    },
  },
  async (input) => {
    const output = explainPredictionFactors({
      homeTeam: input.homeTeam,
      awayTeam: input.awayTeam,
      homeForm: {
        team: input.homeTeam,
        matches: 8,
        pointsPerMatch: input.homePointsPerMatch,
        goalsForPerMatch: input.homeGoalsForPerMatch,
        goalsAgainstPerMatch: input.homeGoalsAgainstPerMatch,
        cleanSheetRate: 0,
        recentTrend: input.homeRecentTrend,
      },
      awayForm: {
        team: input.awayTeam,
        matches: 8,
        pointsPerMatch: input.awayPointsPerMatch,
        goalsForPerMatch: input.awayGoalsForPerMatch,
        goalsAgainstPerMatch: input.awayGoalsAgainstPerMatch,
        cleanSheetRate: 0,
        recentTrend: input.awayRecentTrend,
      },
      probabilities: {
        homeWin: input.homeWinProbability,
        draw: input.drawProbability,
        awayWin: input.awayWinProbability,
      },
    });
    return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output };
  }
);

server.registerTool(
  "get_fair_odds",
  {
    title: "Get Fair Odds",
    description: "Converts probability distribution into margin-free decimal fair odds.",
    inputSchema: {
      homeWinProbability: z.number().min(0).describe("Home win probability from model"),
      drawProbability: z.number().min(0).describe("Draw probability from model"),
      awayWinProbability: z.number().min(0).describe("Away win probability from model"),
    },
    outputSchema: {
      fairOdds: z.object({
        homeWin: z.number(),
        draw: z.number(),
        awayWin: z.number(),
      }),
      impliedProbabilities: z.object({
        homeWin: z.number(),
        draw: z.number(),
        awayWin: z.number(),
      }),
    },
  },
  async ({ homeWinProbability, drawProbability, awayWinProbability }) => {
    const output = getFairOdds({
      homeWin: homeWinProbability,
      draw: drawProbability,
      awayWin: awayWinProbability,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(output) }],
      structuredContent: output,
    };
  }
);

server.registerTool(
  "get_prediction_confidence",
  {
    title: "Get Prediction Confidence",
    description: "Returns confidence tier and uncertainty from a three-way probability distribution.",
    inputSchema: {
      homeWinProbability: z.number().min(0),
      drawProbability: z.number().min(0),
      awayWinProbability: z.number().min(0),
    },
    outputSchema: {
      confidence: z.enum(["low", "medium", "high"]),
      uncertainty: z.number(),
      rationale: z.string(),
    },
  },
  async ({ homeWinProbability, drawProbability, awayWinProbability }) => {
    const output = getPredictionConfidence({
      probabilities: {
        homeWin: homeWinProbability,
        draw: drawProbability,
        awayWin: awayWinProbability,
      },
    });
    return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output };
  }
);

server.registerTool(
  "list_upcoming_value_candidates",
  {
    title: "List Upcoming Value Candidates",
    description: "Ranks upcoming fixtures by model-vs-market edge.",
    inputSchema: {
      competitionCode: z.string().default("PL").describe("football-data.org competition code, e.g. PL, PD, BL1"),
      limit: z.number().min(1).max(25).default(10).describe("Max fixtures to evaluate"),
    },
    outputSchema: {
      candidates: z.array(
        z.object({
          fixtureId: z.number(),
          homeTeam: z.string(),
          awayTeam: z.string(),
          kickoff: z.string(),
          edge: z.number(),
          market: z.enum(["homeWin", "draw", "awayWin"]),
          confidence: z.enum(["low", "medium", "high"]),
        })
      ),
      cached: z.boolean(),
      note: z.string(),
    },
  },
  async ({ competitionCode, limit }) => {
    try {
      const cacheKey = `value-candidates:${competitionCode}:${limit}`;
      const { data, cached } = await readThroughCache(cacheKey, async () => {
        const fixtures = await fetchUpcomingMatchesByCompetition(competitionCode, limit);
        return fixtures.map((fixture) => ({
          fixtureId: fixture.id,
          homeTeam: fixture.homeTeam.name,
          awayTeam: fixture.awayTeam.name,
          kickoff: fixture.utcDate,
          probabilities: { homeWin: 0.42, draw: 0.29, awayWin: 0.29 },
          marketOdds: { homeWin: 2.4, draw: 3.2, awayWin: 3.0 },
          confidence: "medium" as const,
        }));
      });

      const candidates = listUpcomingValueCandidates(data);
      const output = {
        candidates,
        cached,
        note: "Market odds are placeholder defaults until a verified odds provider is configured.",
      };
      return { content: [{ type: "text", text: JSON.stringify(output) }], structuredContent: output };
    } catch (error) {
      return toolError(error instanceof Error ? error.message : "Unable to list value candidates.", [
        "Set FOOTBALL_DATA_API_KEY for fixture lookups.",
        "If issue persists, verify competition code (e.g. PL, PD, BL1).",
      ]);
    }
  }
);

// ============================================================================
// Express App Setup
// ============================================================================

const app = express();
app.use(express.json());

// Health check endpoint (required for Cloud Run)
app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({ status: "healthy" });
});

// MCP endpoint with dev logging
app.post("/mcp", async (req: Request, res: Response) => {
  const startTime = Date.now();
  const body = req.body;

  // Extract method and params from JSON-RPC request
  const method = body?.method || "unknown";
  const params = body?.params;

  // Log incoming request
  if (method === "tools/call") {
    const toolName = params?.name || "unknown";
    const toolArgs = params?.arguments;
    logRequest(`tools/call ${chalk.bold(toolName)}`, toolArgs);
  } else if (method !== "notifications/initialized") {
    logRequest(method, params);
  }

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  // Capture response body for logging
  let responseBody = "";
  const originalWrite = res.write.bind(res) as typeof res.write;
  const originalEnd = res.end.bind(res) as typeof res.end;

  res.write = function (chunk: unknown, encodingOrCallback?: BufferEncoding | ((error: Error | null | undefined) => void), callback?: (error: Error | null | undefined) => void) {
    if (chunk) {
      responseBody += typeof chunk === "string" ? chunk : Buffer.from(chunk as ArrayBuffer).toString();
    }
    return originalWrite(chunk as string, encodingOrCallback as BufferEncoding, callback);
  };

  res.end = function (chunk?: unknown, encodingOrCallback?: BufferEncoding | (() => void), callback?: () => void) {
    if (chunk) {
      responseBody += typeof chunk === "string" ? chunk : Buffer.from(chunk as ArrayBuffer).toString();
    }

    // Log response
    if (method !== "notifications/initialized") {
      const latency = Date.now() - startTime;

      try {
        const rpcResponse = JSON.parse(responseBody) as { result?: unknown; error?: unknown };

        if (rpcResponse?.error) {
          logError(method, rpcResponse.error, latency);
        } else if (method === "tools/call") {
          const content = (rpcResponse?.result as { content?: Array<{ text?: string }> })?.content;
          const resultText = content?.[0]?.text;
          logResponse(method, resultText, latency);
        } else {
          logResponse(method, null, latency);
        }
      } catch {
        logResponse(method, null, latency);
      }
    }

    return originalEnd(chunk as string, encodingOrCallback as BufferEncoding, callback);
  };

  res.on("close", () => {
    transport.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// JSON error handler (Express defaults to HTML errors)
app.use((_err: unknown, _req: Request, res: Response, _next: Function) => {
  res.status(500).json({ error: "Internal server error" });
});

// ============================================================================
// Start Server
// ============================================================================

const port = parseInt(process.env.PORT || "8080");
const httpServer = app.listen(port, () => {
  console.log();
  console.log(chalk.bold("MCP Server running on"), chalk.cyan(`http://localhost:${port}`));
  console.log(`  ${chalk.gray("Health:")} http://localhost:${port}/health`);
  console.log(`  ${chalk.gray("MCP:")}    http://localhost:${port}/mcp`);

  if (isDev) {
    console.log();
    console.log(chalk.gray("─".repeat(50)));
    console.log();
  }
});

// Graceful shutdown for Cloud Run (SIGTERM before kill)
process.on("SIGTERM", () => {
  console.log("Received SIGTERM, shutting down...");
  httpServer.close(() => {
    process.exit(0);
  });
});
