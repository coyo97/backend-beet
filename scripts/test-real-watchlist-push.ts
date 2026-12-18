
import "dotenv/config";
import "../src/bootstrap/polyfills";

import mongoose from "mongoose";

import {
  connectDatabase,
  disconnectDatabase,
} from "../src/shared/infrastructure/database/mongoose";

import {
  WatchlistItemModel,
} from "../src/modules/watchlist/infrastructure/database/models/WatchlistItemModel";

import {
  pushDeviceRepository,
  pushPreferencesRepository,
  pushNotificationSender,
} from "../src/modules/notifications/notificationModule";

type FollowType =
  | "team"
  | "competition"
  | "country"
  | "match";

function isFollowType(
  value: string
): value is FollowType {
  return (
    value === "team" ||
    value === "competition" ||
    value === "country" ||
    value === "match"
  );
}

async function main(): Promise<void> {
  await connectDatabase();

  try {
    const follows =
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
          type: 1,
          label: 1,
          reminders: 1,
        })
        .lean()
        .exec();

    const owners = [
      ...new Set(
        follows
          .map(item =>
            String(item.ownerId ?? "")
          )
          .filter(id =>
            mongoose.isValidObjectId(id)
          )
      ),
    ];

    if (owners.length !== 1) {
      throw new Error(
        "La prueba requiere exactamente un " +
        "propietario con seguimientos. " +
        "Propietarios encontrados: " +
        owners.length +
        ". No se enviaron mensajes."
      );
    }

    const ownerId = owners[0];

    const preferences =
      await pushPreferencesRepository.get(
        ownerId
      );

    if (!preferences.enabled) {
      throw new Error(
        "Las notificaciones están desactivadas"
      );
    }

    const selectedFollow =
      follows.find(item => {
        const type = item.type;

        return (
          String(item.ownerId) === ownerId &&
          isFollowType(type) &&
          preferences.watchlistTypes[type] &&
          Array.isArray(
            item.reminders?.minutesBefore
          ) &&
          item.reminders.minutesBefore.length > 0
        );
      });

    if (!selectedFollow) {
      throw new Error(
        "No hay seguimientos autorizados"
      );
    }

    const devices =
      await pushDeviceRepository.findActiveByOwner(
        ownerId
      );

    const tokens = [
      ...new Set(
        devices
          .filter(device =>
            device.active &&
            device.ownerId === ownerId
          )
          .map(device =>
            device.expoPushToken.trim()
          )
          .filter(Boolean)
      ),
    ];

    if (tokens.length === 0) {
      throw new Error(
        "No hay dispositivos activos registrados"
      );
    }

    const followLabel =
      String(selectedFollow.label)
        .slice(0, 100);

    console.log(
      "\nPRUEBA REAL DE WATCHLIST"
    );

    console.log({
      follow: followLabel,
      activeDevices: tokens.length,
      pushEnabled: true,
    });

    const results =
      await pushNotificationSender.send(
        tokens.map(to => ({
          to,

          title:
            "Football Radar · Watchlist",

          body:
            `Prueba de notificación: ` +
            `estás siguiendo ${followLabel}.`,

          sound: "default" as const,

          channelId: "radar-alerts",

          data: {
            type: "OPEN_ALERTS",
            source: "watchlist-reminder-test",
            test: true,
          },
        }))
      );

    const accepted =
      results.filter(item =>
        item.status === "ok"
      ).length;

    const rejected =
      results.filter(item =>
        item.status === "error"
      ).length;

    const tickets =
      results.filter(item =>
        Boolean(item.receiptId)
      ).length;

    console.log({
      messagesRequested: tokens.length,
      expoAccepted: accepted,
      expoRejected: rejected,
      receiptTickets: tickets,
    });

    console.log(
      "Prueba completada. " +
      "Comprueba las notificaciones " +
      "en el celular."
    );
  } finally {
    await disconnectDatabase();
  }
}

void main().catch(error => {
  console.error(
    "[WatchlistRealPushTest]",
    error
  );

  process.exitCode = 1;
});

