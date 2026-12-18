
import type {
  GetUpcomingMatches,
} from "../../../football/application/use-cases/GetUpcomingMatches";

import {
  buildFollowFixtureCatalog,
} from "../../application/services/BuildFollowFixtureCatalog";

import type {
  FollowFixture,
} from "../../application/services/MatchFollowFixtures";

import {
  DispatchWatchlistReminders,
} from "../../application/services/DispatchWatchlistReminders";

export class WatchlistReminderScheduler {
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private running = false;

  private fixtures: FollowFixture[] = [];
  private refreshedAt = 0;

  private scanNumber = 0;

  private readonly intervalMs = 60_000;
  private readonly refreshMs = 10 * 60_000;

  constructor(
    private readonly upcoming:
      Pick<GetUpcomingMatches, "execute">,

    private readonly dispatcher:
      DispatchWatchlistReminders
  ) {}

  public start(): void {
    if (
      process.env.WATCHLIST_REMINDER_SCAN_ENABLED !==
      "true"
    ) {
      console.log(
        "[WatchlistReminderScheduler] disabled"
      );
      return;
    }

    if (this.timer || this.initialTimer) {
      return;
    }

    console.log(
      "[WatchlistReminderScheduler] started"
    );

    this.initialTimer = setTimeout(() => {
      this.initialTimer = null;
      void this.runOnce().catch(() => undefined);
    }, 15_000);

    this.timer = setInterval(() => {
      void this.runOnce().catch(() => undefined);
    }, this.intervalMs);
  }

  public stop(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async runOnce(): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;
    this.scanNumber++;

    try {
      const now = Date.now();

      /*
       * Reutilizar la implementación
       * del calendario de próximos
       * partidos.
       *
       * Solo actualizar el catálogo
       * periódicamente.
       */
      if (
        !this.refreshedAt ||
        now - this.refreshedAt >= this.refreshMs
      ) {
        const upcoming =
          await this.upcoming.execute({
            hours: 48,
            limit: 5000,
          });

        this.fixtures =
          buildFollowFixtureCatalog(
            upcoming,
            new Date()
          );

        this.refreshedAt = Date.now();
      }

      const sendRequested =
        process.env
          .WATCHLIST_REMINDER_SEND_ENABLED ===
        "true";

const result =
  await this.dispatcher.execute(
    this.fixtures,
    {
      send: sendRequested,
    }
  );

      console.log(
        "[WatchlistReminderScheduler]",
        `scan=${this.scanNumber}`,
        `fixtures=${result.fixtures}`,
        `follows=${result.configuredFollows}`,
        `authorized=${result.authorizedFollows}`,
        `matched=${result.matched}`,
        `due=${result.due}`,
		`sendRequested=${sendRequested}`,
`deliveryEnabled=${result.deliveryEnabled}`,
        `claimed=${result.claimed}`,
        `duplicates=${result.duplicates}`,
        `accepted=${result.accepted}`,
        `rejected=${result.rejected}`,
        `unknown=${result.unknown}`
      );
    } catch (error) {
      console.error(
        "[WatchlistReminderScheduler] failed",
        error
      );

      throw error;
    } finally {
      this.running = false;
    }
  }
}

