
import {
  GetUpcomingMatches,
} from "../football/application/use-cases/GetUpcomingMatches";

import {
  FlashscoreMultiDayUpcomingProvider,
} from "../football/infrastructure/providers/flashscore/FlashscoreMultiDayUpcomingProvider";

import {
  ReserveWatchlistDailyNotification,
} from "./application/services/ReserveWatchlistDailyNotification";

import {
  pushDeviceRepository,
  pushNotificationSender,
  pushPreferencesRepository,
} from "./notificationModule";

import {
  ClaimWatchlistReminderDelivery,
} from "./application/services/ClaimWatchlistReminderDelivery";

import {
  DispatchWatchlistReminders,
} from "./application/services/DispatchWatchlistReminders";

import {
  WatchlistReminderScheduler,
} from "./infrastructure/schedulers/WatchlistReminderScheduler";

/*
 * Misma implementación de calendario
 * que utiliza la APK actualmente.
 *
 * No modifica las rutas existentes.
 */
const upcoming =
  new GetUpcomingMatches(
    new FlashscoreMultiDayUpcomingProvider()
  );


const dispatcher =
  new DispatchWatchlistReminders(
    pushPreferencesRepository,
    pushDeviceRepository,
    pushNotificationSender,
    new ClaimWatchlistReminderDelivery(),
    new ReserveWatchlistDailyNotification(),
    process.env
      .WATCHLIST_REMINDER_SEND_ENABLED === "true"
  );


export function createWatchlistReminderScheduler():
  WatchlistReminderScheduler {
  return new WatchlistReminderScheduler(
    upcoming,
    dispatcher
  );
}

