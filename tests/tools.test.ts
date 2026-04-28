import { describe, expect, it } from "vitest";
import {
  buildTeamFormSnapshot,
  explainPredictionFactors,
  getFairOdds,
  getMatchOutcomeProbabilities,
  getPredictionConfidence,
  listUpcomingValueCandidates,
} from "../src/tools.js";

describe("getMatchOutcomeProbabilities", () => {
  it("returns normalized probabilities with confidence", () => {
    const homeForm = buildTeamFormSnapshot({
      team: "Home FC",
      goalsFor: [2, 1, 3, 1, 2],
      goalsAgainst: [0, 1, 1, 1, 0],
      points: [3, 1, 3, 1, 3],
    });
    const awayForm = buildTeamFormSnapshot({
      team: "Away FC",
      goalsFor: [1, 0, 2, 1, 1],
      goalsAgainst: [2, 1, 1, 2, 1],
      points: [0, 1, 3, 0, 1],
    });

    const result = getMatchOutcomeProbabilities({
      homeTeam: "Home FC",
      awayTeam: "Away FC",
      homeElo: 1560,
      awayElo: 1490,
      homeForm,
      awayForm,
    });

    const sum = result.homeWin + result.draw + result.awayWin;
    expect(sum).toBeGreaterThan(0.99);
    expect(sum).toBeLessThan(1.01);
    expect(result.confidence).toMatch(/low|medium|high/);
  });
});

describe("getFairOdds", () => {
  it("converts probabilities to fair decimal odds", () => {
    const fair = getFairOdds({ homeWin: 0.5, draw: 0.25, awayWin: 0.25 });
    expect(fair.fairOdds.homeWin).toBeCloseTo(2, 2);
    expect(fair.fairOdds.draw).toBeCloseTo(4, 2);
    expect(fair.fairOdds.awayWin).toBeCloseTo(4, 2);
  });
});

describe("explainPredictionFactors", () => {
  it("returns weighted factor breakdown", () => {
    const homeForm = buildTeamFormSnapshot({
      team: "Home FC",
      goalsFor: [2, 2, 1, 3],
      goalsAgainst: [0, 1, 1, 0],
      points: [3, 3, 1, 3],
    });
    const awayForm = buildTeamFormSnapshot({
      team: "Away FC",
      goalsFor: [1, 1, 0, 1],
      goalsAgainst: [2, 2, 1, 2],
      points: [0, 1, 0, 0],
    });
    const output = explainPredictionFactors({
      homeTeam: "Home FC",
      awayTeam: "Away FC",
      homeForm,
      awayForm,
      probabilities: { homeWin: 0.62, draw: 0.22, awayWin: 0.16 },
    });

    expect(output.factors.length).toBe(4);
    expect(output.summary.length).toBeGreaterThan(10);
  });
});

describe("getPredictionConfidence", () => {
  it("flags high uncertainty for balanced markets", () => {
    const result = getPredictionConfidence({
      probabilities: { homeWin: 0.34, draw: 0.33, awayWin: 0.33 },
    });
    expect(result.confidence).toBe("low");
    expect(result.uncertainty).toBeGreaterThan(0.6);
  });
});

describe("listUpcomingValueCandidates", () => {
  it("returns ranked edges above threshold", () => {
    const output = listUpcomingValueCandidates([
      {
        fixtureId: 1,
        homeTeam: "A",
        awayTeam: "B",
        kickoff: "2026-05-02T15:00:00Z",
        probabilities: { homeWin: 0.5, draw: 0.25, awayWin: 0.25 },
        marketOdds: { homeWin: 2.3, draw: 3.5, awayWin: 3.7 },
        confidence: "high",
      },
      {
        fixtureId: 2,
        homeTeam: "C",
        awayTeam: "D",
        kickoff: "2026-05-03T15:00:00Z",
        probabilities: { homeWin: 0.45, draw: 0.28, awayWin: 0.27 },
        marketOdds: { homeWin: 2.1, draw: 3.0, awayWin: 3.2 },
        confidence: "medium",
      },
    ]);

    expect(output.length).toBeGreaterThan(0);
    expect(output[0].edge).toBeGreaterThan(0.05);
  });
});
