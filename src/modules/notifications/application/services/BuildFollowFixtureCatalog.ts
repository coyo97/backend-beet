
import type {
  LiveMatch,
  MatchSource,
} from "../../../football/domain/entities/LiveMatch";

import type {
  FollowFixture,
} from "./MatchFollowFixtures";

const HOUR_MS = 60 * 60 * 1000;

function preferredSource(
  sources: readonly MatchSource[]
): MatchSource | null {
  const valid = sources.filter(source =>
    typeof source.externalId === "string" &&
    source.externalId.trim().length > 0 &&
    source.externalId.length <= 128
  );

  return (
    valid.find(source =>
      source.provider === "flashscore"
    ) ??
    valid.find(source =>
      source.provider === "sofascore"
    ) ??
    valid[0] ??
    null
  );
}

export function buildFollowFixtureCatalog(
  matches: readonly LiveMatch[],
  now = new Date()
): FollowFixture[] {
  const fixtures = new Map<
    string,
    FollowFixture
  >();

  const nowMs = now.getTime();
  const horizonMs = nowMs + 48 * HOUR_MS;

  for (const match of matches) {
    if (match.status.short !== "NS") {
      continue;
    }

    const kickoffMs = Date.parse(
      match.kickoffAt
    );

    if (
      !Number.isFinite(kickoffMs) ||
      kickoffMs <= nowMs ||
      kickoffMs > horizonMs
    ) {
      continue;
    }

    const source = preferredSource(
      match.sources
    );

    if (!source) {
      continue;
    }

    const homeName =
      match.home.name.trim();

    const awayName =
      match.away.name.trim();

    if (!homeName || !awayName) {
      continue;
    }

    const matchKey =
      `${source.provider}:${source.externalId}`;

    const sources = match.sources
      .filter(item =>
        Boolean(item.externalId?.trim())
      )
      .map(item => ({
        provider: item.provider,
        externalId: item.externalId,
      }));

    fixtures.set(matchKey, {
      matchKey,
      kickoffAt: new Date(kickoffMs),
      homeName,
      awayName,
      competitionName:
        match.competition.name,
      country:
        match.competition.country,
      sources,
    });
  }

  return [...fixtures.values()].sort(
    (a, b) =>
      a.kickoffAt.getTime() -
      b.kickoffAt.getTime()
  );
}

