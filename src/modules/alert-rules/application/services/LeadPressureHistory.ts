
import {
  detectLeadUnderPressure,
  type PressureDetection,
  type PressureSnapshot,
  type SupportedSide,
} from "./DetectLeadUnderPressure";

const MINUTE_MS = 60_000;

export class LeadPressureHistory {
  private readonly snapshots = new Map<
    string,
    PressureSnapshot[]
  >();

  private readonly maxAgeMs = 25 * MINUTE_MS;

  private key(
    matchKey: string,
    source: string
  ): string {
    return JSON.stringify([
      matchKey,
      source,
    ]);
  }

  public record(
    snapshot: PressureSnapshot
  ): void {
    const timestamp =
      Date.parse(snapshot.observedAt);

    if (!Number.isFinite(timestamp)) {
      return;
    }

    const key = this.key(
      snapshot.matchKey,
      snapshot.statsSource
    );

    const previous =
      this.snapshots.get(key) ?? [];

    const recent = previous.filter(item => {
      const time = Date.parse(item.observedAt);

      return (
        Number.isFinite(time) &&
        time >= timestamp - this.maxAgeMs &&
        time < timestamp
      );
    });

    recent.push(snapshot);

    this.snapshots.set(
      key,
      recent.slice(-40)
    );

    /*
     * Evitar crecimiento ilimitado
     * del historial de partidos.
     */
    if (this.snapshots.size > 1000) {
      for (const [id, items] of this.snapshots) {
        const latest = items.at(-1);
        const time = latest
          ? Date.parse(latest.observedAt)
          : 0;

        if (
          !Number.isFinite(time) ||
          time < timestamp - this.maxAgeMs
        ) {
          this.snapshots.delete(id);
        }
      }
    }
  }

  public evaluate(
    matchKey: string,
    statsSource: string,
    supportedSide: SupportedSide,
    now = new Date()
  ): PressureDetection {
    const history =
      this.snapshots.get(
        this.key(matchKey, statsSource)
      ) ?? [];

    const current = history.at(-1);

    if (!current) {
      return {
        triggered: false,
        reason: "No statistics history",
      };
    }

    const currentTime =
      Date.parse(current.observedAt);

    if (
      !Number.isFinite(currentTime) ||
      currentTime > now.getTime() + MINUTE_MS ||
      now.getTime() - currentTime > 3 * MINUTE_MS
    ) {
      return {
        triggered: false,
        reason: "Latest statistics are stale",
      };
    }

    const candidates = history
      .slice(0, -1)
      .filter(previous => {
        const previousTime =
          Date.parse(previous.observedAt);

        const elapsed =
          currentTime - previousTime;

        const matchMinutes =
          current.minute - previous.minute;

        return (
          elapsed >= 7 * MINUTE_MS &&
          elapsed <= 17 * MINUTE_MS &&
          matchMinutes >= 8 &&
          matchMinutes <= 15
        );
      })
      .sort(
        (a, b) =>
          Math.abs(
            current.minute - a.minute - 10
          ) -
          Math.abs(
            current.minute - b.minute - 10
          )
      );

    let lastResult: PressureDetection = {
      triggered: false,
      reason: "Not enough comparable observations",
    };

    for (const previous of candidates) {
      const result = detectLeadUnderPressure(
        previous,
        current,
        supportedSide,
        now
      );

      if (result.triggered) {
        return result;
      }

      lastResult = result;
    }

    return lastResult;
  }
}

