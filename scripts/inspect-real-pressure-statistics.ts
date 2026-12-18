
import "dotenv/config";

import mongoose from "mongoose";

import type {
  MatchStatistics,
} from "../src/modules/football/domain/entities/MatchStatistics";

/*
 * ========================================
 * INSPECCIÓN DE ESTADÍSTICAS REALES
 * ========================================
 *
 * - Conectar primero a MongoDB.
 * - Reutilizar GetMatchStatistics existente.
 * - No crear otro proveedor Flashscore.
 * - Mostrar únicamente datos normalizados.
 * - Cerrar MongoDB al terminar.
 */

async function main(): Promise<void> {

  /*
   * 1. IDENTIFICADOR DEL PARTIDO
   */
  const matchId =
    process.argv[2]?.trim();

  if (
    !matchId ||
    matchId === "ID_REAL_FLASHSCORE" ||
    matchId === "ID_VERIFICADO"
  ) {
    throw new Error(
      "Uso: npx tsx scripts/inspect-real-pressure-statistics.ts ID_FLASHSCORE_REAL"
    );
  }

  /*
   * 2. CONFIGURACIÓN DE MONGODB
   */
  const mongoUri =
    process.env.MONGODB_URI ??
    process.env.MONGO_URI ??
    process.env.MONGODB_URL ??
    process.env.MONGO_URL ??
    process.env.DATABASE_URL;

  if (!mongoUri) {
    throw new Error(
      "No se encontró la variable de conexión a MongoDB. " +
      "Revisa la configuración del backend."
    );
  }

  console.log(
    "[RealPressureStatistics] Conectando a MongoDB..."
  );

  /*
   * 3. CONECTAR A MONGODB
   *
   * footballModule utiliza la configuración
   * de proveedores persistida en MongoDB.
   */
  await mongoose.connect(
    mongoUri,
    {
      serverSelectionTimeoutMS: 8000,
    }
  );

  console.log(
    "[RealPressureStatistics] MongoDB conectado"
  );

  try {

    /*
     * 4. IMPORTAR DESPUÉS DE CONECTAR
     *
     * Evita inicializaciones anticipadas
     * que necesiten consultar MongoDB.
     */
    const {
      getMatchStatistics,
    } = await import(
      "../src/modules/football/footballModule"
    );

    /*
     * 5. CONSULTAR FLASHSCORE
     */
    console.log(
      "\n========== ESTADÍSTICAS =========="
    );

    console.log(
      "Proveedor: flashscore"
    );

    console.log(
      "Match ID:",
      matchId
    );

    const statistics: MatchStatistics[] =
      await getMatchStatistics.execute({
        provider: "flashscore",
        externalId: matchId,
      });

    console.log(
      "\nBloques recibidos:",
      statistics.length
    );

    if (statistics.length === 0) {
      console.warn(
        "El proveedor no devolvió estadísticas para este partido."
      );

      return;
    }

    /*
     * 6. MOSTRAR ESTADÍSTICAS
     */
    for (const block of statistics) {

      console.log(
        "\n--------------------------------"
      );

      console.log(
        "Periodo:",
        block.period
      );

      console.log(
        "Fuente:",
        block.source.provider,
        block.source.externalId
      );

      console.log(
        "Métricas:",
        block.metrics.length
      );

      console.table(
        block.metrics.map(metric => ({
          key: metric.key,
          label: metric.label,
          home: metric.home.numeric,
          away: metric.away.numeric,
        }))
      );

      /*
       * 7. MÉTRICAS DE PRESIÓN
       */
      const pressureKeys = new Set([
        "goal_attempts",
        "total_shots",
        "shots",
        "shots_on_target",
        "shots_on_goal",
        "shots_on_goal_attempts",
        "corners",
        "corner_kicks",
        "dangerous_attacks",
        "xg",
        "expected_goals",
      ]);

      const pressureMetrics =
        block.metrics.filter(
          metric =>
            pressureKeys.has(
              metric.key.toLowerCase()
            )
        );

      console.log(
        "\nMétricas útiles para presión:",
        pressureMetrics.length
      );

      console.table(
        pressureMetrics.map(metric => ({
          key: metric.key,
          home: metric.home.numeric,
          away: metric.away.numeric,
        }))
      );
    }

    console.log(
      "\n[RealPressureStatistics] Inspección terminada"
    );

  } finally {

    /*
     * 8. CERRAR MONGODB
     */
    await mongoose.disconnect();

    console.log(
      "[RealPressureStatistics] MongoDB desconectado"
    );
  }
}

main().catch(error => {

  console.error(
    "[RealPressureStatistics]",
    error instanceof Error
      ? error.message
      : error
  );

  process.exitCode = 1;
});

