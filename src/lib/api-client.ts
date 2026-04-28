import axios, { AxiosError } from "axios";

const BASE_URL = "https://api.football-data.org/v4";

export interface MatchApiFixture {
  id: number;
  utcDate: string;
  status: string;
  homeTeam: { id: number; name: string };
  awayTeam: { id: number; name: string };
  score?: {
    fullTime?: { home?: number | null; away?: number | null };
  };
}

function requireApiKey(): string {
  const key = process.env.FOOTBALL_DATA_API_KEY;
  if (!key) {
    throw new Error(
      "Missing FOOTBALL_DATA_API_KEY. Add it to .env for local dev or use `mcpize secrets set FOOTBALL_DATA_API_KEY <value>` before deploy."
    );
  }
  return key;
}

export async function fetchRecentTeamMatches(teamId: number, limit = 8): Promise<MatchApiFixture[]> {
  const apiKey = requireApiKey();
  const dateTo = new Date();
  const dateFrom = new Date();
  dateFrom.setDate(dateTo.getDate() - 90);

  try {
    const response = await axios.get<{ matches: MatchApiFixture[] }>(`${BASE_URL}/teams/${teamId}/matches`, {
      params: {
        dateFrom: dateFrom.toISOString().slice(0, 10),
        dateTo: dateTo.toISOString().slice(0, 10),
        status: "FINISHED",
        limit,
      },
      headers: {
        "X-Auth-Token": apiKey,
      },
      timeout: 12000,
    });

    return response.data?.matches ?? [];
  } catch (error) {
    const err = error as AxiosError;
    const status = err.response?.status ?? 500;
    const detail = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    throw new Error(`football-data.org request failed (${status}): ${detail}`);
  }
}

export async function fetchUpcomingMatchesByCompetition(competitionCode: string, limit = 10): Promise<MatchApiFixture[]> {
  const apiKey = requireApiKey();
  const dateFrom = new Date();
  const dateTo = new Date();
  dateTo.setDate(dateFrom.getDate() + 10);

  try {
    const response = await axios.get<{ matches: MatchApiFixture[] }>(`${BASE_URL}/competitions/${competitionCode}/matches`, {
      params: {
        dateFrom: dateFrom.toISOString().slice(0, 10),
        dateTo: dateTo.toISOString().slice(0, 10),
      },
      headers: {
        "X-Auth-Token": apiKey,
      },
      timeout: 12000,
    });
    return (response.data?.matches ?? []).slice(0, limit);
  } catch (error) {
    const err = error as AxiosError;
    const status = err.response?.status ?? 500;
    const detail = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    throw new Error(`football-data.org fixtures request failed (${status}): ${detail}`);
  }
}
