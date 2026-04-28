import { mean } from "simple-statistics";

export type ConfidenceTier = "low" | "medium" | "high";

export interface TeamFormSnapshot {
  [key: string]: unknown;
  team: string;
  matches: number;
  pointsPerMatch: number;
  goalsForPerMatch: number;
  goalsAgainstPerMatch: number;
  cleanSheetRate: number;
  recentTrend: number;
}

export interface OutcomeProbabilities {
  [key: string]: unknown;
  homeWin: number;
  draw: number;
  awayWin: number;
  expectedHomeGoals: number;
  expectedAwayGoals: number;
  confidence: ConfidenceTier;
  uncertainty: number;
}

export interface PredictionFactorsResult {
  [key: string]: unknown;
  summary: string;
  factors: Array<{
    name: string;
    weight: number;
    effect: "home" | "away" | "draw";
    explanation: string;
  }>;
}

export interface FairOddsResult {
  [key: string]: unknown;
  fairOdds: {
    homeWin: number;
    draw: number;
    awayWin: number;
  };
  impliedProbabilities: {
    homeWin: number;
    draw: number;
    awayWin: number;
  };
}

export interface PredictionConfidenceResult {
  [key: string]: unknown;
  confidence: ConfidenceTier;
  uncertainty: number;
  rationale: string;
}

export interface ValueCandidate {
  [key: string]: unknown;
  fixtureId: number;
  homeTeam: string;
  awayTeam: string;
  kickoff: string;
  edge: number;
  market: "homeWin" | "draw" | "awayWin";
  confidence: ConfidenceTier;
}

export interface CandidateFixtureInput {
  [key: string]: unknown;
  fixtureId: number;
  homeTeam: string;
  awayTeam: string;
  kickoff: string;
  probabilities: {
    homeWin: number;
    draw: number;
    awayWin: number;
  };
  marketOdds?: {
    homeWin?: number;
    draw?: number;
    awayWin?: number;
  };
  confidence: ConfidenceTier;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const round = (value: number, decimals = 4): number =>
  Number(value.toFixed(decimals));

function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let factorial = 1;
  for (let i = 2; i <= k; i += 1) factorial *= i;
  return (Math.exp(-lambda) * lambda ** k) / factorial;
}

function normalizeThreeWay(homeWin: number, draw: number, awayWin: number): {
  homeWin: number;
  draw: number;
  awayWin: number;
} {
  const total = homeWin + draw + awayWin;
  if (total <= 0) {
    return { homeWin: 0.3333, draw: 0.3333, awayWin: 0.3334 };
  }
  return {
    homeWin: homeWin / total,
    draw: draw / total,
    awayWin: awayWin / total,
  };
}

function calculateMatchUncertainty(probabilities: {
  homeWin: number;
  draw: number;
  awayWin: number;
}): number {
  const maxProb = Math.max(probabilities.homeWin, probabilities.draw, probabilities.awayWin);
  return round(1 - maxProb, 4);
}

export function calculatePredictionConfidence(uncertainty: number): ConfidenceTier {
  if (uncertainty <= 0.38) return "high";
  if (uncertainty <= 0.48) return "medium";
  return "low";
}

export function buildTeamFormSnapshot(input: {
  team: string;
  goalsFor: number[];
  goalsAgainst: number[];
  points: number[];
}): TeamFormSnapshot {
  const matches = Math.min(input.goalsFor.length, input.goalsAgainst.length, input.points.length);
  const goalsFor = input.goalsFor.slice(0, matches);
  const goalsAgainst = input.goalsAgainst.slice(0, matches);
  const points = input.points.slice(0, matches);

  const recentPoints = points.slice(0, Math.min(3, points.length));
  const earlierPoints = points.slice(Math.min(3, points.length));
  const recentAvg = recentPoints.length ? mean(recentPoints) : 0;
  const earlierAvg = earlierPoints.length ? mean(earlierPoints) : recentAvg;

  return {
    team: input.team,
    matches,
    pointsPerMatch: round(mean(points) || 0, 3),
    goalsForPerMatch: round(mean(goalsFor) || 0, 3),
    goalsAgainstPerMatch: round(mean(goalsAgainst) || 0, 3),
    cleanSheetRate: round(goalsAgainst.filter((x) => x === 0).length / Math.max(1, matches), 3),
    recentTrend: round(recentAvg - earlierAvg, 3),
  };
}

export function getMatchOutcomeProbabilities(input: {
  homeTeam: string;
  awayTeam: string;
  homeElo?: number;
  awayElo?: number;
  homeForm: TeamFormSnapshot;
  awayForm: TeamFormSnapshot;
}): OutcomeProbabilities {
  const eloDelta = (input.homeElo ?? 1500) - (input.awayElo ?? 1500);
  const eloStrength = clamp(eloDelta / 400, -0.75, 0.75);
  const formStrength =
    (input.homeForm.pointsPerMatch - input.awayForm.pointsPerMatch) * 0.22 +
    (input.homeForm.recentTrend - input.awayForm.recentTrend) * 0.12;
  const defenseFactor = (input.awayForm.goalsAgainstPerMatch - input.homeForm.goalsAgainstPerMatch) * 0.08;

  const baseHomeXg = clamp(
    1.45 + eloStrength * 0.45 + formStrength + defenseFactor + 0.15,
    0.2,
    3.5
  );
  const baseAwayXg = clamp(
    1.2 - eloStrength * 0.35 - formStrength - defenseFactor * 0.5,
    0.2,
    3.2
  );

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  for (let h = 0; h <= 8; h += 1) {
    for (let a = 0; a <= 8; a += 1) {
      const p = poissonPmf(h, baseHomeXg) * poissonPmf(a, baseAwayXg);
      if (h > a) homeWin += p;
      else if (h === a) draw += p;
      else awayWin += p;
    }
  }

  const normalized = normalizeThreeWay(homeWin, draw, awayWin);
  const uncertainty = calculateMatchUncertainty(normalized);
  return {
    homeWin: round(normalized.homeWin),
    draw: round(normalized.draw),
    awayWin: round(normalized.awayWin),
    expectedHomeGoals: round(baseHomeXg, 3),
    expectedAwayGoals: round(baseAwayXg, 3),
    confidence: calculatePredictionConfidence(uncertainty),
    uncertainty,
  };
}

export function getFairOdds(probabilities: {
  homeWin: number;
  draw: number;
  awayWin: number;
}): FairOddsResult {
  const normalized = normalizeThreeWay(probabilities.homeWin, probabilities.draw, probabilities.awayWin);
  return {
    fairOdds: {
      homeWin: round(1 / Math.max(normalized.homeWin, 0.0001), 3),
      draw: round(1 / Math.max(normalized.draw, 0.0001), 3),
      awayWin: round(1 / Math.max(normalized.awayWin, 0.0001), 3),
    },
    impliedProbabilities: {
      homeWin: round(normalized.homeWin),
      draw: round(normalized.draw),
      awayWin: round(normalized.awayWin),
    },
  };
}

export function explainPredictionFactors(input: {
  homeTeam: string;
  awayTeam: string;
  homeForm: TeamFormSnapshot;
  awayForm: TeamFormSnapshot;
  probabilities: {
    homeWin: number;
    draw: number;
    awayWin: number;
  };
}): PredictionFactorsResult {
  const pointsDiff = input.homeForm.pointsPerMatch - input.awayForm.pointsPerMatch;
  const goalDiff = input.homeForm.goalsForPerMatch - input.awayForm.goalsForPerMatch;
  const defenseDiff = input.awayForm.goalsAgainstPerMatch - input.homeForm.goalsAgainstPerMatch;
  const trendDiff = input.homeForm.recentTrend - input.awayForm.recentTrend;

  const factors: PredictionFactorsResult["factors"] = [
    {
      name: "form_strength",
      weight: round(clamp(pointsDiff * 18, -35, 35), 2),
      effect: pointsDiff >= 0 ? "home" : "away",
      explanation: `${input.homeTeam} vs ${input.awayTeam} points-per-match gap is ${round(pointsDiff, 2)}.`,
    },
    {
      name: "attack_output",
      weight: round(clamp(goalDiff * 14, -30, 30), 2),
      effect: goalDiff >= 0 ? "home" : "away",
      explanation: `Goals-for per match edge is ${round(goalDiff, 2)}.`,
    },
    {
      name: "defensive_reliability",
      weight: round(clamp(defenseDiff * 16, -28, 28), 2),
      effect: defenseDiff >= 0 ? "home" : "away",
      explanation: `Goals-against advantage is ${round(defenseDiff, 2)}.`,
    },
    {
      name: "momentum_trend",
      weight: round(clamp(trendDiff * 22, -20, 20), 2),
      effect: trendDiff >= 0 ? "home" : "away",
      explanation: `Recent trend delta is ${round(trendDiff, 2)}.`,
    },
  ];

  const dominant = ["homeWin", "draw", "awayWin"].reduce(
    (best, current) => (input.probabilities[current as keyof typeof input.probabilities] > input.probabilities[best as keyof typeof input.probabilities] ? current : best),
    "homeWin"
  );
  const summary = `Model leans ${dominant} with distribution ${round(input.probabilities.homeWin, 3)}/${round(input.probabilities.draw, 3)}/${round(input.probabilities.awayWin, 3)} (H/D/A).`;

  return { summary, factors };
}

export function getPredictionConfidence(input: {
  probabilities: {
    homeWin: number;
    draw: number;
    awayWin: number;
  };
}): PredictionConfidenceResult {
  const normalized = normalizeThreeWay(input.probabilities.homeWin, input.probabilities.draw, input.probabilities.awayWin);
  const uncertainty = calculateMatchUncertainty(normalized);
  const confidence = calculatePredictionConfidence(uncertainty);
  const rationale =
    confidence === "high"
      ? "One outcome is clearly dominant."
      : confidence === "medium"
        ? "Signal exists, but alternatives remain plausible."
        : "Distribution is close; match outcome is highly volatile.";
  return { confidence, uncertainty, rationale };
}

export function listUpcomingValueCandidates(fixtures: CandidateFixtureInput[]): ValueCandidate[] {
  const candidates: ValueCandidate[] = [];

  for (const fixture of fixtures) {
    if (!fixture.marketOdds) continue;
    const fairOdds = getFairOdds(fixture.probabilities).fairOdds;
    const selections: Array<"homeWin" | "draw" | "awayWin"> = ["homeWin", "draw", "awayWin"];

    for (const market of selections) {
      const marketOdd = fixture.marketOdds[market];
      if (!marketOdd || marketOdd <= 1.01) continue;
      const edge = (marketOdd - fairOdds[market]) / fairOdds[market];
      if (edge > 0.05) {
        candidates.push({
          fixtureId: fixture.fixtureId,
          homeTeam: fixture.homeTeam,
          awayTeam: fixture.awayTeam,
          kickoff: fixture.kickoff,
          edge: round(edge, 4),
          market,
          confidence: fixture.confidence,
        });
      }
    }
  }

  return candidates.sort((a, b) => b.edge - a.edge);
}
