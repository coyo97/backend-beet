
import type {
  LiveMatch,
} from "../../../domain/entities/LiveMatch";

import type {
  UpcomingMatchProvider,
} from "../../../domain/providers/UpcomingMatchProvider";

import {
  SofascoreSessionClient,
  type SofascoreApiLiveEvent,
} from "./SofascoreSessionClient";

import {
  SofascoreLiveProvider,
} from "./SofascoreLiveProvider";

const DAY_MS = 24 * 60 * 60 * 1000;
const HORIZON_MS = 48 * 60 * 60 * 1000;

export class SofascoreUpcomingMatchesProvider
  implements UpcomingMatchProvider {

  private readonly mapper: SofascoreLiveProvider;

  constructor(
    private readonly client: SofascoreSessionClient
  ) {
    this.mapper = new SofascoreLiveProvider(
      client
    );
  }

  public async getUpcomingMatches():
    Promise<LiveMatch[]> {

    const now = Date.now();
    const until = now + HORIZON_MS;

    const firstDay = Math.floor(
      now / DAY_MS
    ) * DAY_MS;

    const dates: string[] = [];

    for (
      let day = firstDay;
      day <= until;
      day += DAY_MS
    ) {
      dates.push(
        new Date(day)
          .toISOString()
          .slice(0, 10)
      );
    }

    const matches = new Map<
      string,
      LiveMatch
    >();

    let successfulDays = 0;

    for (const date of dates) {
      let events: SofascoreApiLiveEvent[];

      try {
        events =
          await this.client.getScheduledEvents(
            date
          );

        successfulDays++;
      } catch (error) {
        console.warn(
          "[SofascoreUpcoming] failed",
          date,
          error instanceof Error
            ? error.message
            : String(error)
        );

        continue;
      }

      for (const event of events) {
        if (
          typeof event.id !== "number" ||
          !Number.isSafeInteger(event.id)
        ) {
          continue;
        }

        const kickoffMs =
          typeof event.startTimestamp === "number"
            ? event.startTimestamp * 1000
            : NaN;

        if (
          !Number.isFinite(kickoffMs) ||
          kickoffMs <= now ||
          kickoffMs > until
        ) {
          continue;
        }

        const status =
          event.status?.type?.toLowerCase();

        const notStarted =
          status === "notstarted" ||
          status === "not_started" ||
          status === "not-started" ||
          event.status?.code === 0;

        if (!notStarted) {
          continue;
        }

        const mapped =
          this.mapper.mapEvent(event);

        if (!mapped) {
          continue;
        }

        const match: LiveMatch = {
          ...mapped,

          kickoffAt:
            new Date(kickoffMs).toISOString(),

          status: {
            short: "NS",
            long: "Not Started",
            minute: null,
          },

          home: {
            ...mapped.home,
            goals: null,
            winner: null,
          },

          away: {
            ...mapped.away,
            goals: null,
            winner: null,
          },

          dataAvailability: {
            score: false,
            events: false,
            redCards: false,
            statistics: false,
            possession: false,
            shots: false,
            corners: false,
            lineups: false,
            odds: false,
          },
        };

        matches.set(
          `sofascore:${event.id}`,
          match
        );
      }
    }

    if (successfulDays === 0) {
      throw new Error(
        "Sofascore upcoming calendar unavailable"
      );
    }

    console.log(
      "[SofascoreUpcoming]",
      `dates=${successfulDays}/${dates.length}`,
      `matches=${matches.size}`
    );

    return [...matches.values()].sort(
      (a, b) =>
        Date.parse(a.kickoffAt) -
        Date.parse(b.kickoffAt)
    );
  }
}

