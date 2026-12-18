
import "dotenv/config";
import "../src/bootstrap/polyfills";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  connectDatabase,
  disconnectDatabase,
} from "../src/shared/infrastructure/database/mongoose";

import {
  ReserveWatchlistDailyNotification,
} from "../src/modules/notifications/application/services/ReserveWatchlistDailyNotification";

import {
  WatchlistDailyPushModel,
} from "../src/modules/notifications/infrastructure/database/models/WatchlistDailyPushModel";

async function main(): Promise<void> {
  await connectDatabase();

  const ownerA =
    new mongoose.Types.ObjectId().toString();

  const ownerB =
    new mongoose.Types.ObjectId().toString();

  const service =
    new ReserveWatchlistDailyNotification();

  try {
    /*
     * Simular 30 entregas simultáneas
     * para cada propietario.
     *
     * No son cuentas reales.
     */
    const [resultsA, resultsB] =
      await Promise.all([
        Promise.all(
          Array.from(
            { length: 30 },
            () => service.tryReserve(ownerA)
          )
        ),

        Promise.all(
          Array.from(
            { length: 30 },
            () => service.tryReserve(ownerB)
          )
        ),
      ]);

    const acceptedA =
      resultsA.filter(Boolean).length;

    const acceptedB =
      resultsB.filter(Boolean).length;

    assert.equal(acceptedA, 12);
    assert.equal(acceptedB, 12);

    /*
     * Tras alcanzar el límite,
     * nuevas reservas deben fallar.
     */
    assert.equal(
      await service.tryReserve(ownerA),
      false
    );

    assert.equal(
      await service.tryReserve(ownerB),
      false
    );

    console.log(
      "PASS: límite diario independiente por usuario"
    );

    console.log({
      simulatedOwners: 2,
      attemptsPerOwner: 30,
      acceptedA,
      acceptedB,
      rejectedA: 30 - acceptedA,
      rejectedB: 30 - acceptedB,
      pushSent: 0,
    });
  } finally {
    /*
     * Eliminar exclusivamente las
     * reservas de usuarios temporales.
     */
    await WatchlistDailyPushModel.deleteMany({
      _id: {
        $regex: `^(${ownerA}|${ownerB}):`,
      },
    });

    await disconnectDatabase();
  }
}

void main().catch(error => {
  console.error(
    "[WatchlistDailyLimitTest]",
    error
  );

  process.exitCode = 1;
});

