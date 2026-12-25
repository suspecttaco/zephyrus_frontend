import { Injectable, inject } from "@angular/core";
import { catchError, forkJoin, map, of, switchMap, type Observable } from "rxjs";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import type { CycleOwed } from "./card-own-share";

@Injectable({ providedIn: "root" })
export class CardOwnShare {
    private readonly api = inject(CutoffsApi);

    load(accountId: string): Observable<CycleOwed | null> {
        const page = { page: 1, limit: 1 };
        const cycle = (cutOffDate?: string) => this.api.cycle(accountId, { ...page, cutOffDate });
        return cycle().pipe(
            switchMap(({ previous, next, totals }) =>
                previous === null || next === null
                    ? of(null)
                    : forkJoin([cycle(previous.cutOffDate), cycle(next.cutOffDate)]).pipe(
                          // Un cargo asentado después del corte ya está en la deuda cargada aunque cuente al ciclo siguiente.
                          map(([closed, upcoming]): CycleOwed => ({
                              currentOwedInCents: totals.owedFromChargesInCents,
                              closedOwedInCents: closed.totals.owedFromChargesInCents,
                              closedPayableInCents: closed.totals.payableInCents,
                              nextOwedInCents: upcoming.totals.owedFromChargesInCents,
                          })),
                      ),
            ),
            catchError(() => of(null)),
        );
    }
}
