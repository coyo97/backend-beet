
export const FOLLOW_REMINDER_MINUTES = [
  1440,
  60,
  30,
  15,
  10,
  0,
] as const;

export type FollowReminderMinute =
  (typeof FOLLOW_REMINDER_MINUTES)[number];

export interface MatchedFollowFixture {
  ownerId: string;
  watchlistId: string;
  matchKey: string;

  kickoffAt: Date;

  homeName: string;
  awayName: string;

  reminderMinutes: readonly number[];
}

export interface DueWatchlistReminder {
  ownerId: string;
  watchlistId: string;
  matchKey: string;

  windowMinutes: FollowReminderMinute;

  dueAt: Date;
  kickoffAt: Date;

  dedupKey: string;

  title: string;
  body: string;
}

const MINUTE_MS = 60_000;

function isAllowedMinute(
  value: number
): value is FollowReminderMinute {
  return (
    Number.isInteger(value) &&
    FOLLOW_REMINDER_MINUTES.some(
      allowed => allowed === value
    )
  );
}

function latenessMs(
  minutes: FollowReminderMinute
): number {
  if (minutes === 1440) {
    return 15 * MINUTE_MS;
  }

  if (minutes === 60) {
    return 5 * MINUTE_MS;
  }

  return 2 * MINUTE_MS;
}

function describeWindow(
  minutes: FollowReminderMinute
): string {
  switch (minutes) {
    case 1440:
      return "24 horas";

    case 60:
      return "1 hora";

    case 30:
      return "30 minutos";

    case 15:
      return "15 minutos";

    case 10:
      return "10 minutos";

    case 0:
      return "ahora";
  }
}

export function findDueWatchlistReminders(
  fixtures: readonly MatchedFollowFixture[],
  now = new Date()
): DueWatchlistReminder[] {
  const nowMs = now.getTime();

  if (!Number.isFinite(nowMs)) {
    throw new Error("Invalid current date");
  }

  /*
   * Una alerta por usuario,
   * partido y ventana.
   *
   * Si sigue al equipo y también
   * a la liga, no duplicamos el aviso.
   */
  const due = new Map<
    string,
    DueWatchlistReminder
  >();

  for (const fixture of fixtures) {
    if (
      !fixture.ownerId ||
      !fixture.watchlistId ||
      !fixture.matchKey ||
      !fixture.homeName.trim() ||
      !fixture.awayName.trim()
    ) {
      continue;
    }

    const kickoffMs =
      fixture.kickoffAt.getTime();

    if (!Number.isFinite(kickoffMs)) {
      continue;
    }

    for (const rawMinutes of fixture.reminderMinutes) {
      if (!isAllowedMinute(rawMinutes)) {
        continue;
      }

      const minutes = rawMinutes;

      const dueMs =
        kickoffMs - minutes * MINUTE_MS;

      const maxLate =
        latenessMs(minutes);

      if (
        nowMs < dueMs ||
        nowMs > dueMs + maxLate
      ) {
        continue;
      }

      /*
       * Los avisos previos no deben
       * enviarse después del inicio.
       */
      if (
        minutes > 0 &&
        nowMs >= kickoffMs
      ) {
        continue;
      }

      const dedupKey = JSON.stringify([
        fixture.ownerId,
        fixture.matchKey,
        minutes,
      ]);

      if (due.has(dedupKey)) {
        continue;
      }

      const teams =
        `${fixture.homeName} vs ${fixture.awayName}`;

      const title =
        minutes === 0
          ? "⚽ Hora prevista de inicio"
          : `⚽ Faltan ${describeWindow(minutes)}`;

      const body =
        minutes === 0
          ? `${teams}. El partido tiene programado su inicio ahora.`
          : `${teams}. El partido está programado para comenzar en ${describeWindow(minutes)}.`;

      due.set(dedupKey, {
        ownerId: fixture.ownerId,
        watchlistId: fixture.watchlistId,
        matchKey: fixture.matchKey,

        windowMinutes: minutes,

        dueAt: new Date(dueMs),
        kickoffAt: fixture.kickoffAt,

        dedupKey,
        title,
        body,
      });
    }
  }

  return [...due.values()].sort(
    (a, b) =>
      a.dueAt.getTime() -
      b.dueAt.getTime()
  );
}

