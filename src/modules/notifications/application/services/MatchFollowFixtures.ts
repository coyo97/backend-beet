
import type {
  WatchlistItemType,
  WatchlistTarget,
} from "../../../watchlist/domain/entities/WatchlistItem";

import type {
  FollowReminderPreferences,
} from "../../../watchlist/domain/entities/FollowReminderPreferences";

import type {
  MatchedFollowFixture,
} from "./FindDueWatchlistReminders";

export interface FollowFixture {
  matchKey: string;
  kickoffAt: Date;
  homeName: string;
  awayName: string;
  competitionName: string;
  country: string;
  sources: readonly {
    provider: string;
    externalId: string;
  }[];
}

export interface ReminderFollow {
  id: string;
  ownerId: string;
  enabled: boolean;
  type: WatchlistItemType;
  target: WatchlistTarget;
  reminders: FollowReminderPreferences | null;
}

function normalize(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function matches(
  follow: ReminderFollow,
  fixture: FollowFixture
): boolean {
  const target = follow.target;

  switch (follow.type) {
    case "team": {
      const team = normalize(target.name);

      return Boolean(team) && (
        team === normalize(fixture.homeName) ||
        team === normalize(fixture.awayName)
      );
    }

    case "competition": {
      const competition = normalize(
        target.competition ?? target.name
      );

      if (
        !competition ||
        competition !==
          normalize(fixture.competitionName)
      ) {
        return false;
      }

      const country = normalize(target.country);

      return (
        !country ||
        country === normalize(fixture.country)
      );
    }

    case "country": {
      const country = normalize(
        target.country ?? target.name
      );

      return Boolean(country) &&
        country === normalize(fixture.country);
    }

    case "match": {
      const provider = normalize(
        target.provider
      );

      const externalId =
        target.externalId?.trim();

      if (!provider || !externalId) {
        return false;
      }

      return fixture.sources.some(
        source =>
          normalize(source.provider) === provider &&
          source.externalId === externalId
      );
    }

    default:
      return false;
  }
}

/*
 * Relacionar las preferencias personales
 * con el catálogo de próximos partidos.
 *
 * No envía Push.
 * No consulta proveedores.
 * No modifica MongoDB.
 */
export function matchFollowFixtures(
  follows: readonly ReminderFollow[],
  fixtures: readonly FollowFixture[]
): MatchedFollowFixture[] {
  const result: MatchedFollowFixture[] = [];

  for (const follow of follows) {
    const preferences = follow.reminders;

    if (
      !follow.enabled ||
      !follow.ownerId ||
      !preferences ||
      preferences.mode !== "per-match" ||
      preferences.minutesBefore.length === 0
    ) {
      continue;
    }

    for (const fixture of fixtures) {
      if (
        !fixture.matchKey ||
        !Number.isFinite(
          fixture.kickoffAt.getTime()
        ) ||
        !matches(follow, fixture)
      ) {
        continue;
      }

      result.push({
        ownerId: follow.ownerId,
        watchlistId: follow.id,
        matchKey: fixture.matchKey,
        kickoffAt: fixture.kickoffAt,
        homeName: fixture.homeName,
        awayName: fixture.awayName,
        reminderMinutes:
          preferences.minutesBefore,
      });
    }
  }

  return result;
}

