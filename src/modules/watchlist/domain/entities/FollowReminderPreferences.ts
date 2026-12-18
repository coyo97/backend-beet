
export const FOLLOW_REMINDER_MINUTES = [
  1440,
  60,
  30,
  15,
  10,
  0,
] as const;

export type FollowReminderMinute =
  typeof FOLLOW_REMINDER_MINUTES[number];

export type FollowReminderMode =
  | "per-match"
  | "daily-summary";

export interface FollowReminderPreferences {
  minutesBefore: FollowReminderMinute[];

  onLineupsConfirmed: boolean;

  mode: FollowReminderMode;
}

export type FollowReminderScope =
  | "team"
  | "competition";

/*
 * Seguir un equipo:
 *
 * Recordatorios habituales para
 * cada próximo encuentro.
 */
export function defaultFollowPreferences(
  scope: FollowReminderScope
): FollowReminderPreferences {

  if (scope === "team") {
    return {
      minutesBefore: [
        1440,
        60,
        15,
        0,
      ],

      onLineupsConfirmed: false,

      mode: "per-match",
    };
  }

  /*
   * Seguir una competición:
   *
   * Evitamos inundar el celular
   * con todos los partidos.
   */
  return {
    minutesBefore: [],

    onLineupsConfirmed: false,

    mode: "daily-summary",
  };
}

/*
 * Validación de preferencias recibidas
 * desde la aplicación móvil.
 */
export function parseFollowPreferences(
  input: unknown,
  scope: FollowReminderScope
): FollowReminderPreferences {

  if (
    input === undefined ||
    input === null
  ) {
    return defaultFollowPreferences(scope);
  }

  if (
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new Error(
      "Invalid follow reminder preferences"
    );
  }

  const value = input as Record<
    string,
    unknown
  >;

  const defaults =
    defaultFollowPreferences(scope);

  const minutesBefore =
    value.minutesBefore ??
    defaults.minutesBefore;

  if (!Array.isArray(minutesBefore)) {
    throw new Error(
      "minutesBefore must be an array"
    );
  }

  const allowed =
    new Set<number>(
      FOLLOW_REMINDER_MINUTES
    );

  if (
    minutesBefore.some(
      minute =>
        typeof minute !== "number" ||
        !allowed.has(minute)
    )
  ) {
    throw new Error(
      "Invalid reminder offset"
    );
  }

  const mode =
    value.mode ??
    defaults.mode;

  if (
    mode !== "per-match" &&
    mode !== "daily-summary"
  ) {
    throw new Error(
      "Invalid reminder mode"
    );
  }

  const onLineupsConfirmed =
    value.onLineupsConfirmed ??
    defaults.onLineupsConfirmed;

  if (
    typeof onLineupsConfirmed !== "boolean"
  ) {
    throw new Error(
      "Invalid lineup preference"
    );
  }

  return {
    minutesBefore: [
      ...new Set(
        minutesBefore as FollowReminderMinute[]
      ),
    ].sort((a, b) => b - a),

    onLineupsConfirmed,

    mode,
  };
}

