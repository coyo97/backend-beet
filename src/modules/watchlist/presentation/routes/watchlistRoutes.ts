
import mongoose from "mongoose";

import {
  Router,
} from "express";

import type {
  WatchlistController,
} from "../controllers/WatchlistController";

import {
  createActiveBetWatchRouter,
} from "../../../active-bets/presentation/routes/activeBetWatchRoutes";

import {
  WatchlistItemModel,
} from "../../infrastructure/database/models/WatchlistItemModel";

import {
  parseFollowPreferences,
  type FollowReminderScope,
  type FollowReminderPreferences,
} from "../../domain/entities/FollowReminderPreferences";

export function createWatchlistRouter(
  controller:
    WatchlistController
): Router {

  const router =
    Router();


  /*
 * Seguimiento de apuestas activas.
 *
 * Colección propia.
 * No crea WatchlistItem.
 * No altera reglas RED_CARD_PRESSURE.
 */
router.use(
  "/active-bets",
  createActiveBetWatchRouter()
);
  /*
   * ========================================
   * OBTENER WATCHLIST
   * ========================================
   */

  router.get(
    "/",
    controller.list
  );

  /*
   * ========================================
   * CREAR SEGUIMIENTO
   * ========================================
   */

  router.post(
    "/",
    controller.create
  );

  /*
   * ========================================
   * ACTIVAR / DESACTIVAR SEGUIMIENTO
   * ========================================
   */

  router.patch(
    "/:id/enabled",
    controller.setEnabled
  );

  /*
   * ========================================
   * CONFIGURAR RECORDATORIOS
   * ========================================
   *
   * PATCH /watchlist/:id/reminders
   *
   * Solo admite:
   * - team
   * - competition
   *
   * El usuario se obtiene del JWT
   * verificado por el middleware.
   *
   * Nunca aceptamos ownerId
   * proporcionado por el cliente.
   */

  router.patch(
    "/:id/reminders",

    async (
      req,
      res
    ): Promise<void> => {

      try {

        /*
         * 1. IDENTIFICAR USUARIO
         */

        const ownerId =
          res.locals.authUserId;

        if (
          typeof ownerId !== "string" ||
          !mongoose.isValidObjectId(ownerId)
        ) {
          res.status(401).json({
            message:
              "Sesión requerida",
          });

          return;
        }

        /*
         * 2. VALIDAR SEGUIMIENTO
         */

        const id =
          req.params.id;

        if (
          typeof id !== "string" ||
          !mongoose.isValidObjectId(id)
        ) {
          res.status(400).json({
            message:
              "Invalid watchlist id",
          });

          return;
        }

        /*
         * 3. VALIDAR CUERPO
         *
         * reminders: null
         *   Desactiva los recordatorios.
         *
         * reminders: {...}
         *   Guarda la configuración.
         */

        if (
          !req.body ||
          !Object.prototype.hasOwnProperty.call(
            req.body,
            "reminders"
          ) ||
          req.body.reminders === undefined
        ) {
          res.status(400).json({
            message:
              "reminders is required",
          });

          return;
        }

        /*
         * 4. BUSCAR SEGUIMIENTO
         *
         * Solo puede consultar
         * elementos de su propietario.
         *
         * No permite configurar
         * recordatorios sobre:
         * - match
         * - country
         * - radar-rule
         */

        const existing =
          await WatchlistItemModel
            .findOne({
              _id: id,

              ownerId,

              type: {
                $in: [
                  "team",
                  "competition",
                ],
              },
            })
            .select({
              type: 1,
            })
            .lean()
            .exec();

        if (!existing) {
          res.status(404).json({
            message:
              "Team or competition follow not found",
          });

          return;
        }

        /*
         * 5. VALIDAR PREFERENCIAS
         */

        const scope =
          existing.type as
            FollowReminderScope;

        let reminders:
          FollowReminderPreferences | null;

        try {

          reminders =
            req.body.reminders === null
              ? null
              : parseFollowPreferences(
                  req.body.reminders,
                  scope
                );

        } catch (error) {

          res.status(400).json({
            message:
              error instanceof Error
                ? error.message
                : "Invalid reminder preferences",
          });

          return;
        }

        /*
         * 6. GUARDAR EN MONGODB
         *
         * Revalidamos ownerId
         * para proteger la actualización.
         */

        const updated =
          await WatchlistItemModel
            .findOneAndUpdate(
              {
                _id: id,

                ownerId,

                type: scope,
              },
              {
                $set: {
                  reminders,
                },
              },
              {
                new: true,

                runValidators: true,
              }
            )
            .exec();

        if (!updated) {
          res.status(404).json({
            message:
              "Follow not found",
          });

          return;
        }

        /*
         * 7. RESPUESTA
         */

        res.status(200).json({
          id:
            String(updated._id),

          enabled:
            updated.enabled,

          type:
            updated.type,

          label:
            updated.label,

          reminders:
            updated.reminders ?? null,
        });

      } catch (error) {

        console.error(
          "[Watchlist.reminders]",
          error
        );

        res.status(500).json({
          message:
            "Could not update reminders",
        });
      }
    }
  );

  /*
   * ========================================
   * ELIMINAR SEGUIMIENTO
   * ========================================
   */

  router.delete(
    "/:id",
    controller.remove
  );

  return router;
}
