
import type {
  MatchSource,
} from "../../domain/entities/LiveMatch";

import type {
  MatchStatistics,
} from "../../domain/entities/MatchStatistics";

import type {
  MatchStatisticsProvider,
} from "../../domain/providers/MatchStatisticsProvider";

/*
 * Selecciona el proveedor adecuado
 * para cada identificador externo.
 *
 * No convierte IDs entre proveedores.
 *
 * Flashscore ID -> Flashscore
 * Sofascore ID  -> Sofascore
 */
export class RoutedMatchStatisticsProvider
  implements MatchStatisticsProvider {

  constructor(
    private readonly providers:
      readonly MatchStatisticsProvider[]
  ) {}

  public supports(
    source: MatchSource
  ): boolean {
    return this.providers.some(
      provider => provider.supports(source)
    );
  }

  public async getStatistics(
    source: MatchSource
  ): Promise<MatchStatistics[]> {

    const provider =
      this.providers.find(
        item => item.supports(source)
      );

    if (!provider) {
      return [];
    }

    return provider.getStatistics(source);
  }
}

