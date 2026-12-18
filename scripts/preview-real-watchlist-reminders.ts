
import "dotenv/config";
import "../src/bootstrap/polyfills";

import mongoose from "mongoose";

import {
  sofascoreSessionClient,
} from "../src/modules/football/footballModule";

import {
  SofascoreUpcomingMatchesProvider,
} from "../src/modules/football/infrastructure/providers/sofascore-browser/SofascoreUpcomingMatchesProvider";

import {
  connectDatabase,
  disconnectDatabase,
} from "../src/shared/infrastructure/database/mongoose";

import {
  GetUpcomingMatches,
} from "../src/modules/football/application/use-cases/GetUpcomingMatches";

import {
  FlashscoreMultiDayUpcomingProvider,
} from "../src/modules/football/infrastructure/providers/flashscore/FlashscoreMultiDayUpcomingProvider";

import {
  WatchlistItemModel,
} from "../src/modules/watchlist/infrastructure/database/models/WatchlistItemModel";

import {
  buildFollowFixtureCatalog,
} from "../src/modules/notifications/application/services/BuildFollowFixtureCatalog";

import {
  matchFollowFixtures,
  type ReminderFollow,
} from "../src/modules/notifications/application/services/MatchFollowFixtures";

import {
  loadDueWatchlistReminders,
} from "../src/modules/notifications/application/services/LoadDueWatchlistReminders";

async function main(): Promise<void> {
  console.log("WATCHLIST REMINDERS - PREVIEW REAL");
  console.log("Push: DESACTIVADO");
  console.log("Fecha del servidor:", new Date().toISOString());

  await connectDatabase();

  try {
    /*
     * 1. Obtener encuentros reales.
     *
     * Una sola consulta al catálogo.
     */
const upcoming =
  new GetUpcomingMatches(
    new SofascoreUpcomingMatchesProvider(
      sofascoreSessionClient
    )
  );

    const matches = await upcoming.execute({
      hours: 48,
      limit: 5000,
    });

    const now = new Date();

    /*
     * 2. Convertir al formato
     * de recordatorios personales.
     */
    const fixtures =
      buildFollowFixtureCatalog(
        matches,
        now
      );

    /*
     * 3. Leer los seguimientos
     * que tienen recordatorios
     * individuales configurados.
     */
    const documents =
      await WatchlistItemModel.find({
        enabled: true,

        ownerId: {
          $type: "objectId",
        },

        type: {
          $in: [
            "team",
            "competition",
            "country",
            "match",
          ],
        },

        "reminders.mode": "per-match",
      })
        .select({
          ownerId: 1,
          enabled: 1,
          type: 1,
          target: 1,
          reminders: 1,
        })
        .lean()
        .exec();

    const follows: ReminderFollow[] =
      documents
        .filter(item =>
          mongoose.isValidObjectId(
            item.ownerId
          )
        )
        .map(item => ({
          id: String(item._id),
          ownerId: String(item.ownerId),
          enabled: item.enabled,
          type: item.type,
          target: item.target,
          reminders: item.reminders ?? null,
        }));

    /*
     * 4. Relacionar los partidos
     * con los usuarios que los siguen.
     */
    const matched =
      matchFollowFixtures(
        follows,
        fixtures
      );

    /*
     * 5. Consultar las notificaciones
     * que corresponderían ahora.
     *
     * No crea reservas.
     * No envía mensajes.
     */
    const due =
      await loadDueWatchlistReminders(
        fixtures,
        now
      );

    const uniqueMatches =
      new Set(
        matched.map(item => item.matchKey)
      );

    const uniqueOwners =
      new Set(
        matched.map(item => item.ownerId)
      );

    console.log("\nRESULTADOS");

    console.log({
      upcomingMatches: matches.length,
      validFixtures: fixtures.length,
      configuredFollows: follows.length,
      matchedFollows: matched.length,
      matchedMatches: uniqueMatches.size,
      matchingOwners: uniqueOwners.size,
      dueReminders: due.length,
    });

    /*
     * 6. Mostrar ejemplos de partidos
     * relacionados con seguimientos.
     *
     * No mostramos IDs de usuarios
     * ni tokens Expo.
     */
    const examples = [
      ...new Map(
        matched.map(item => [
          item.matchKey,
          {
            matchKey: item.matchKey,
            teams:
              `${item.homeName} vs ${item.awayName}`,
            kickoffAt:
              item.kickoffAt.toISOString(),
            reminderMinutes:
              item.reminderMinutes,
          },
        ])
      ).values(),
    ].slice(0, 10);

    console.log(
      "\nPRÓXIMOS PARTIDOS EMPAREJADOS"
    );

    console.log(
      JSON.stringify(
        examples,
        null,
        2
      )
    );

    console.log(
      "\nRECORDATORIOS QUE TOCAN AHORA"
    );

    console.log(
      JSON.stringify(
        due.map(item => ({
          matchKey: item.matchKey,
          windowMinutes: item.windowMinutes,
          title: item.title,
          kickoffAt:
            item.kickoffAt.toISOString(),
        })),
        null,
        2
      )
    );

    console.log("\nPREVIEW COMPLETADO");
    console.log("Mensajes Push enviados: 0");
  } finally {
    await disconnectDatabase();
  }
}

void main().catch(error => {
  console.error(
    "[WatchlistReminderPreview] Error:",
    error
  );

  process.exitCode = 1;
});

