
import mongoose from "mongoose";
import { Router } from "express";

import {
  ActiveBetWatchModel,
  type ActiveBetSource,
} from "../../infrastructure/database/models/ActiveBetWatchModel";

const MAX_ACTIVE_WATCHES = 20;
const WATCH_TTL_MS = 8 * 60 * 60 * 1000;

function parseSources(raw: unknown): ActiveBetSource[] | null {
  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    raw.length > 20
  ) {
    return null;
  }

  const sources: ActiveBetSource[] = [];
  const providers = new Map<string, string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const source = item as Record<string, unknown>;

    if (
      source.provider !== "flashscore" &&
      source.provider !== "sofascore"
    ) {
      // Otras fuentes Live no tienen todavía
      // estadísticas conectadas a este detector.
      continue;
    }

    if (typeof source.externalId !== "string") {
      return null;
    }

    const externalId = source.externalId.trim();

    if (
      !externalId ||
      externalId.length > 128 ||
      !/^[a-zA-Z0-9_-]+$/.test(externalId)
    ) {
      return null;
    }

    if (source.provider === "sofascore") {
      const numeric = Number(externalId);

      if (
        !/^[1-9]\d*$/.test(externalId) ||
        !Number.isSafeInteger(numeric)
      ) {
        return null;
      }
    }

    const previous =
      providers.get(source.provider);

    if (previous) {
      if (previous !== externalId) {
        return null;
      }

      continue;
    }

    providers.set(source.provider, externalId);

    sources.push({
      provider: source.provider,
      externalId,
    });
  }

  /*
   * Fuente principal estable:
   * Flashscore si existe;
   * de lo contrario, Sofascore.
   */
  sources.sort(
    (a, b) =>
      Number(a.provider !== "flashscore") -
      Number(b.provider !== "flashscore")
  );

  return sources.length > 0 ? sources : null;
}

function validName(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 160
  );
}

function serialize(item: {
  _id: unknown;
  matchKey: string;
  sources: ActiveBetSource[];
  supportedSide: "home" | "away";
  homeName: string;
  awayName: string;
  status: "active" | "closed";
  expiresAt: Date;
}) {
  return {
    id: String(item._id),
    matchKey: item.matchKey,
    sources: item.sources,
    supportedSide: item.supportedSide,
    homeName: item.homeName,
    awayName: item.awayName,
    status: item.status,
    expiresAt: item.expiresAt,
  };
}

export function createActiveBetWatchRouter(): Router {
  const router = Router();

  /*
   * Autenticación:
   * se obtiene exclusivamente del middleware.
   */
  router.use((req, res, next) => {
    const ownerId = res.locals.authUserId;

    if (
      typeof ownerId !== "string" ||
      !mongoose.isValidObjectId(ownerId)
    ) {
      res.status(401).json({
        message: "Sesión requerida",
      });
      return;
    }

    next();
  });

  /*
   * GET /
   *
   * Devolver solo los registros activos
   * y no caducados del propietario.
   */
  router.get("/", async (_req, res) => {
    try {
      const ownerId =
        res.locals.authUserId as string;

      const items = await ActiveBetWatchModel
        .find({
          ownerId,
          status: "active",
          expiresAt: { $gt: new Date() },
        })
        .sort({ updatedAt: -1 })
        .limit(MAX_ACTIVE_WATCHES)
        .lean()
        .exec();

      res.status(200).json({
        items: items.map(serialize),
      });
    } catch (error) {
      console.error("[ActiveBets.list]", error);

      res.status(500).json({
        message: "Could not load active watches",
      });
    }
  });

  /*
   * POST /
   *
   * Registrar una apuesta vigilada.
   * No guarda dinero ni ejecuta apuestas.
   */
  router.post("/", async (req, res) => {
    try {
      const ownerId =
        res.locals.authUserId as string;

      const body = req.body;

      if (!body || typeof body !== "object") {
        res.status(400).json({
          message: "Invalid request body",
        });
        return;
      }

      const {
        supportedSide,
        homeName,
        awayName,
      } = body;

      if (
        supportedSide !== "home" &&
        supportedSide !== "away"
      ) {
        res.status(400).json({
          message: "supportedSide must be home or away",
        });
        return;
      }

      if (
        !validName(homeName) ||
        !validName(awayName)
      ) {
        res.status(400).json({
          message: "Valid team names are required",
        });
        return;
      }

      const sources = parseSources(body.sources);

      if (!sources) {
        res.status(400).json({
          message: "Valid match sources are required",
        });
        return;
      }

      const primary = sources[0];

      const matchKey =
        `${primary.provider}:${primary.externalId}`;

      /*
       * Límite inicial de seguimientos
       * para controlar las futuras
       * consultas estadísticas.
       */
      const existing = await ActiveBetWatchModel
        .findOne({ ownerId, matchKey })
        .select("_id")
        .lean()
        .exec();

      if (!existing) {
        const activeCount =
          await ActiveBetWatchModel.countDocuments({
            ownerId,
            status: "active",
            expiresAt: { $gt: new Date() },
          });

        if (activeCount >= MAX_ACTIVE_WATCHES) {
          res.status(409).json({
            message:
              "Maximum active watch limit reached",
          });
          return;
        }
      }

      const expiresAt = new Date(
        Date.now() + WATCH_TTL_MS
      );

      /*
       * Idempotente para la misma
       * clave principal por usuario.
       *
       * Permite cambiar home/away
       * y reactivar un registro cerrado.
       */
      const item =
        await ActiveBetWatchModel.findOneAndUpdate(
          {
            ownerId,
            matchKey,
          },
          {
            $set: {
              sources,
              supportedSide,
              homeName: homeName.trim(),
              awayName: awayName.trim(),
              status: "active",
              expiresAt,
            },
            $setOnInsert: {
              ownerId,
              matchKey,
            },
          },
          {
            upsert: true,
            new: true,
            runValidators: true,
            setDefaultsOnInsert: true,
          }
        ).exec();

      if (!item) {
        res.status(500).json({
          message: "Could not save active watch",
        });
        return;
      }

      res.status(200).json({
        item: serialize(item),
      });
    } catch (error) {
      console.error("[ActiveBets.create]", error);

      const code =
        (error as { code?: number })?.code;

      res.status(code === 11000 ? 409 : 500).json({
        message:
          code === 11000
            ? "Concurrent duplicate registration"
            : "Could not save active watch",
      });
    }
  });

  /*
   * PATCH /:id/close
   *
   * Desactivar sin borrar el historial.
   */
  router.patch("/:id/close", async (req, res) => {
    try {
      const ownerId =
        res.locals.authUserId as string;

      const id = req.params.id;

      if (
        typeof id !== "string" ||
        !mongoose.isValidObjectId(id)
      ) {
        res.status(400).json({
          message: "Invalid watch id",
        });
        return;
      }

      const item =
        await ActiveBetWatchModel.findOneAndUpdate(
          {
            _id: id,
            ownerId,
          },
          {
            $set: {
              status: "closed",
              expiresAt: new Date(),
            },
          },
          {
            new: true,
            runValidators: true,
          }
        ).exec();

      if (!item) {
        res.status(404).json({
          message: "Active watch not found",
        });
        return;
      }

      res.status(200).json({
        item: serialize(item),
      });
    } catch (error) {
      console.error("[ActiveBets.close]", error);

      res.status(500).json({
        message: "Could not close active watch",
      });
    }
  });

  return router;
}

