
export type SupportedSide = "home" | "away";

export interface PressureCounters {
  shots: number | null;
  shotsOnTarget: number | null;
  corners: number | null;
}

export interface PressureTeam {
  name: string;
  goals: number;
  stats: PressureCounters;
}

export interface PressureSnapshot {
  matchKey: string;
  statsSource: string;
  observedAt: string;
  minute: number;
  status: "LIVE" | "OTHER";
  home: PressureTeam;
  away: PressureTeam;
}

export interface PressureEvidence {
  minutes: number;
  rivalShots: number;
  rivalShotsOnTarget: number;
  rivalCorners: number;
  supportedTeamShots: number;
  score: string;
}

export type PressureDetection =
  | {
      triggered: false;
      reason: string;
    }
  | {
      triggered: true;
      severity: "clear" | "strong";
      title: string;
      body: string;
      evidence: PressureEvidence;
    };

function difference(
  previous: number | null,
  current: number | null
): number | null {
  if (
    previous === null ||
    current === null ||
    !Number.isFinite(previous) ||
    !Number.isFinite(current) ||
    previous < 0 ||
    current < previous
  ) {
    return null;
  }

  return current - previous;
}

function noSignal(reason: string): PressureDetection {
  return {
    triggered: false,
    reason,
  };
}

export function detectLeadUnderPressure(
  previous: PressureSnapshot,
  current: PressureSnapshot,
  supportedSide: SupportedSide,
  now: Date = new Date()
): PressureDetection {
  if (
    previous.matchKey !== current.matchKey ||
    previous.statsSource !== current.statsSource
  ) {
    return noSignal("Different match or statistics source");
  }

  if (
    previous.status !== "LIVE" ||
    current.status !== "LIVE"
  ) {
    return noSignal("Match is not live");
  }

  const previousTime = Date.parse(previous.observedAt);
  const currentTime = Date.parse(current.observedAt);

  if (
    !Number.isFinite(previousTime) ||
    !Number.isFinite(currentTime) ||
    currentTime <= previousTime ||
    currentTime > now.getTime() + 60_000 ||
    now.getTime() - currentTime > 180_000
  ) {
    return noSignal("Invalid or stale statistics");
  }

  const minutes = current.minute - previous.minute;

  if (
    !Number.isFinite(minutes) ||
    minutes < 8 ||
    minutes > 15
  ) {
    return noSignal("Insufficient observation window");
  }

  /*
   * Evitar interpretar como una sola
   * tendencia un intervalo con goles.
   */
  if (
    previous.home.goals !== current.home.goals ||
    previous.away.goals !== current.away.goals
  ) {
    return noSignal("Score changed during observation");
  }

  const supported =
    supportedSide === "home"
      ? current.home
      : current.away;

  const rival =
    supportedSide === "home"
      ? current.away
      : current.home;

  const previousSupported =
    supportedSide === "home"
      ? previous.home
      : previous.away;

  const previousRival =
    supportedSide === "home"
      ? previous.away
      : previous.home;

  const lead = supported.goals - rival.goals;

  if (lead < 1 || lead > 2) {
    return noSignal("Supported team is not narrowly leading");
  }

  const rivalShots = difference(
    previousRival.stats.shots,
    rival.stats.shots
  );

  const rivalShotsOnTarget = difference(
    previousRival.stats.shotsOnTarget,
    rival.stats.shotsOnTarget
  );

  const rivalCorners = difference(
    previousRival.stats.corners,
    rival.stats.corners
  );

  const supportedShots = difference(
    previousSupported.stats.shots,
    supported.stats.shots
  );

  if (
    rivalShots === null ||
    rivalShotsOnTarget === null ||
    rivalCorners === null ||
    supportedShots === null
  ) {
    return noSignal("Missing comparable statistics");
  }

  /*
   * Umbrales iniciales de prueba.
   * No representan una probabilidad
   * calibrada de recibir un gol.
   */
  const clearPressure =
    rivalShots >= 5 &&
    rivalShots - supportedShots >= 3 &&
    (
      rivalShotsOnTarget >= 2 ||
      rivalCorners >= 3
    );

  if (!clearPressure) {
    return noSignal("Pressure threshold not reached");
  }

  const strongPressure =
    rivalShots >= 7 &&
    rivalShotsOnTarget >= 3 &&
    rivalShots - supportedShots >= 5;

  const severity =
    strongPressure ? "strong" : "clear";

  const score =
    `${current.home.goals}-${current.away.goals}`;

  return {
    triggered: true,
    severity,
    title:
      "⚠️ Tu equipo gana, pero recibe presión",

    body:
      `${supported.name} gana ${score}. ` +
      `En los últimos ${minutes} minutos, ` +
      `${rival.name} registró ` +
      `${rivalShots} tiros, ` +
      `${rivalShotsOnTarget} a puerta y ` +
      `${rivalCorners} córners. ` +
      `Revisa la evolución del partido.`,

    evidence: {
      minutes,
      rivalShots,
      rivalShotsOnTarget,
      rivalCorners,
      supportedTeamShots: supportedShots,
      score,
    },
  };
}

