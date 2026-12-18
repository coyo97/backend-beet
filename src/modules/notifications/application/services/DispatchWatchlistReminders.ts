
import mongoose from "mongoose";

import {
  WatchlistItemModel,
} from "../../../watchlist/infrastructure/database/models/WatchlistItemModel";

import type {
  PushPreferencesRepository,
} from "../../domain/repositories/PushPreferencesRepository";

import type {
  ReserveWatchlistDailyNotification,
} from "./ReserveWatchlistDailyNotification";

import type {
  PushDeviceRepository,
} from "../../domain/repositories/PushDeviceRepository";

import type {
  PushNotificationSender,
} from "../ports/PushNotificationSender";

import {
  ClaimWatchlistReminderDelivery,
} from "./ClaimWatchlistReminderDelivery";

import {
  matchFollowFixtures,
  type FollowFixture,
  type ReminderFollow,
} from "./MatchFollowFixtures";

import {
  findDueWatchlistReminders,
} from "./FindDueWatchlistReminders";

export interface WatchlistDispatchReport {
  fixtures: number;
  configuredFollows: number;
  authorizedFollows: number;
  matched: number;
  due: number;
  deliveryEnabled: boolean;
  claimed: number;
  duplicates: number;
  accepted: number;
  rejected: number;
  unknown: number;
}

function maximumLateness(minutes: number): number {
  if (minutes === 1440) return 15 * 60_000;
  if (minutes === 60) return 5 * 60_000;
  return 2 * 60_000;
}

export class DispatchWatchlistReminders {
  constructor(
    private readonly preferences:
      Pick<PushPreferencesRepository, "get">,

    private readonly devices:
      Pick<PushDeviceRepository, "findActiveByOwner">,

    private readonly sender:
      Pick<PushNotificationSender, "send">,

private readonly claims:
  ClaimWatchlistReminderDelivery,

private readonly dailyLimit:
  Pick<
    ReserveWatchlistDailyNotification,
    "tryReserve"
  >,

private readonly allowRealSending = false

  ) {}

  public async execute(
    fixtures: readonly FollowFixture[],
   options: {
  send?: boolean;
  now?: Date;
} = {}
  ): Promise<WatchlistDispatchReport> {

    if (options.send && options.now) {
      throw new Error(
        "Real sending cannot use simulated time"
      );
    }

    const now = options.now ?? new Date();

    

    /*
     * Inicialmente solo permitimos
     * entregas reales a una cuenta
     * de prueba identificada.
     */
    const deliveryEnabled =
  options.send === true &&
  this.allowRealSending;

    const report: WatchlistDispatchReport = {
      fixtures: fixtures.length,
      configuredFollows: 0,
      authorizedFollows: 0,
      matched: 0,
      due: 0,
      deliveryEnabled,
      claimed: 0,
      duplicates: 0,
      accepted: 0,
      rejected: 0,
      unknown: 0,
    };

    if (fixtures.length === 0) {
      return report;
    }

    /*
     * Cargar únicamente seguimientos
     * activos, personales y con avisos
     * configurados por partido.
     */
    const query = WatchlistItemModel.find({
      enabled: true,
      ownerId: { $type: "objectId" },
      type: {
        $in: [
          "team",
          "competition",
          "country",
          "match",
        ],
      },
      "reminders.mode": "per-match",
    });


    const documents = await query
      .select({
        ownerId: 1,
        type: 1,
        enabled: 1,
        target: 1,
        reminders: 1,
      })
      .limit(10000)
      .lean()
      .exec();

    report.configuredFollows =
      documents.length;

    /*
     * Verificar las preferencias de
     * cada usuario ANTES de deduplicar.
     *
     * Si sigue un equipo y una liga,
     * solamente conservamos las vías
     * de aviso que tenga autorizadas.
     */
    const preferencesByOwner =
      new Map<
        string,
        Awaited<ReturnType<
          PushPreferencesRepository["get"]
        >>
      >();

    const authorized: ReminderFollow[] = [];

    for (const item of documents) {
      const ownerId = String(item.ownerId ?? "");
      const reminders = item.reminders;

      if (
        !mongoose.isValidObjectId(ownerId) ||
        !reminders ||
        reminders.mode !== "per-match" ||
        reminders.minutesBefore.length === 0
      ) {
        continue;
      }

      const type = item.type;

      if (
        type !== "team" &&
        type !== "competition" &&
        type !== "country" &&
        type !== "match"
      ) {
        continue;
      }

      let preferences =
        preferencesByOwner.get(ownerId);

      if (!preferences) {
        preferences =
          await this.preferences.get(ownerId);

        preferencesByOwner.set(
          ownerId,
          preferences
        );
      }

      if (
        !preferences.enabled ||
        !preferences.watchlistTypes[type]
      ) {
        continue;
      }

      authorized.push({
        id: String(item._id),
        ownerId,
        enabled: true,
        type,
        target: item.target,
        reminders,
      });
    }

    report.authorizedFollows =
      authorized.length;

    const matched =
      matchFollowFixtures(
        authorized,
        fixtures
      );

    report.matched = matched.length;

    const due =
      findDueWatchlistReminders(
        matched,
        now
      );

    report.due = due.length;

    /*
     * PREVIEW:
     * ningún token se consulta
     * y nunca se llama a Expo.
     */
    if (!deliveryEnabled) {
      return report;
    }

   let attempts = 0;
const MAX_DELIVERIES_PER_SCAN = 50;

    for (const reminder of due) {
      if (attempts >= MAX_DELIVERIES_PER_SCAN) {
        break;
      }


      const currentMs = Date.now();

      if (
        currentMs < reminder.dueAt.getTime() ||
        currentMs >
          reminder.dueAt.getTime() +
          maximumLateness(reminder.windowMinutes)
      ) {
        continue;
      }

      if (
        reminder.windowMinutes > 0 &&
        currentMs >= reminder.kickoffAt.getTime()
      ) {
        continue;
      }

      /*
       * Verificar que no se haya
       * eliminado ni desactivado
       * el seguimiento después
       * del cálculo inicial.
       */
      const currentFollow =
        await WatchlistItemModel.findOne({
          _id: reminder.watchlistId,
          ownerId: new mongoose.Types.ObjectId(
            reminder.ownerId
          ),
          enabled: true,
          "reminders.mode": "per-match",
          "reminders.minutesBefore":
            reminder.windowMinutes,
        })
          .select({ type: 1 })
          .lean()
          .exec();

      if (!currentFollow) {
        continue;
      }

      const type = currentFollow.type;

      if (
        type !== "team" &&
        type !== "competition" &&
        type !== "country" &&
        type !== "match"
      ) {
        continue;
      }

      const currentPreferences =
        await this.preferences.get(
          reminder.ownerId
        );

      if (
        !currentPreferences.enabled ||
        !currentPreferences.watchlistTypes[type]
      ) {
        continue;
      }

      const ownedDevices =
        await this.devices.findActiveByOwner(
          reminder.ownerId
        );

      const tokens = [
        ...new Set(
          ownedDevices
            .filter(device =>
              device.active &&
              device.ownerId === reminder.ownerId
            )
            .map(device =>
              device.expoPushToken.trim()
            )
            .filter(Boolean)
        ),
      ];

      for (const token of tokens) {
        if (attempts >= MAX_DELIVERIES_PER_SCAN) {
          break;
        }

        /*
         * Reserva atómica en MongoDB,
         * antes de contactar a Expo.
         */
        const claimId =
          await this.claims.claim({
            ownerId: reminder.ownerId,
            matchKey: reminder.matchKey,
            kickoffAt: reminder.kickoffAt,
            windowMinutes:
              reminder.windowMinutes,
            expoPushToken: token,
          });

        if (!claimId) {
          report.duplicates++;
          continue;
        }


/*
 * Límite diario por propietario.
 *
 * Se comprueba después de adquirir
 * la reserva de deduplicación.
 */
let withinDailyLimit: boolean;

try {
  withinDailyLimit =
    await this.dailyLimit.tryReserve(
      reminder.ownerId
    );
} catch (error) {
  await this.claims.cancel(claimId);
  throw error;
}

if (!withinDailyLimit) {
  await this.claims.cancel(claimId);
  continue;
}


        report.claimed++;
        attempts++;

        let status:
          "accepted" | "rejected" | "unknown" =
            "unknown";

        try {
			/*
 * El catálogo construye claves como:
 * flashscore:n11Hl9KD
 * sofascore:16788026
 *
 * Las convertimos en parámetros
 * de navegación de la APK.
 */
const matchRoute =
  /^(flashscore|sofascore):([^:]+)$/
    .exec(reminder.matchKey);

          const results =
            await this.sender.send([
              {
                to: token,
                title: reminder.title,
                body: reminder.body,
                sound: "default",
                channelId: "radar-alerts",

data: {
  type: "WATCHLIST_REMINDER",
  source: "watchlist-reminder",

  provider:
    matchRoute?.[1] ?? "",

  externalId:
    matchRoute?.[2] ?? "",

  matchKey:
    reminder.matchKey,

  windowMinutes:
    reminder.windowMinutes,

  reminderTitle:
    reminder.title,

  reminderBody:
    reminder.body,
},

              },
            ]);

          const result = results[0];

          if (
            result?.status === "ok" &&
            result.receiptId
          ) {
            status = "accepted";
          } else if (
            result?.status === "error"
          ) {
            status = "rejected";
          }
        } catch (error) {
          console.error(
            "[WatchlistDispatch] transport error",
            error instanceof Error
              ? error.message
              : "Unknown error"
          );
        }

        try {
          await this.claims.complete(
            claimId,
            status
          );
        } catch (error) {
          console.error(
            "[WatchlistDispatch] claim completion failed",
            error
          );
        }

        report[status]++;
      }
    }

    return report;
  }
}

