
import "dotenv/config";
import "../src/bootstrap/polyfills";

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
} from "../src/modules/notifications/notificationModule";

async function main(): Promise<void> {
  await connectDatabase();

  try {
    const follows =
      await WatchlistItemModel.find({
        ownerId: { $type: "objectId" },
        enabled: true,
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
          reminders: 1,
        })
        .lean()
        .exec();

    const owners = new Map<
      string,
      typeof follows
    >();

    for (const follow of follows) {
      const ownerId =
        String(follow.ownerId ?? "");

      if (!/^[a-f0-9]{24}$/i.test(ownerId)) {
        continue;
      }

      const items =
        owners.get(ownerId) ?? [];

      items.push(follow);
      owners.set(ownerId, items);
    }

    console.log(
      "\nWATCHLIST PUSH READINESS"
    );

    for (const [ownerId, items] of owners) {
      const preferences =
        await pushPreferencesRepository.get(
          ownerId
        );

      const devices =
        await pushDeviceRepository.findActiveByOwner(
          ownerId
        );

      const activeTokens =
        new Set(
          devices
            .filter(device =>
              device.active &&
              device.ownerId === ownerId &&
              Boolean(device.expoPushToken.trim())
            )
            .map(device =>
              device.expoPushToken.trim()
            )
        );

      const authorizedFollows =
        items.filter(item => {
          if (
            !item.reminders ||
            item.reminders.minutesBefore.length === 0 ||
            !preferences.enabled
          ) {
            return false;
          }

          switch (item.type) {
            case "team":
              return preferences.watchlistTypes.team;

            case "competition":
              return preferences.watchlistTypes.competition;

            case "country":
              return preferences.watchlistTypes.country;

            case "match":
              return preferences.watchlistTypes.match;

            default:
              return false;
          }
        });

      console.log({
        ownerId,
        configuredFollows: items.length,
        authorizedFollows:
          authorizedFollows.length,
        pushEnabled: preferences.enabled,
        activeDevices: activeTokens.size,
        readyForControlledTest:
          authorizedFollows.length > 0 &&
          activeTokens.size > 0,
      });
    }

    console.log(
      "\nMensajes Push enviados: 0"
    );
  } finally {
    await disconnectDatabase();
  }
}

void main().catch(error => {
  console.error(
    "[WatchlistPushReadiness]",
    error
  );

  process.exitCode = 1;
});

