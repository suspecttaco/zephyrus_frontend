import { Injectable, inject } from "@angular/core";
import { catchError, map, of, switchMap, type Observable } from "rxjs";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import type { CycleOwed } from "./card-own-share";

@Injectable({ providedIn: "root" })
export class CardOwnShare {
    private readonly api = inject(CutoffsApi);

    load(accountId: string): Observable<CycleOwed | null> {
        const page = { page: 1, limit: 1 };
        return this.api.cycle(accountId, page).pipe(
            switchMap(({ previous, totals }) =>
                previous === null
                    ? of(null)
                    : this.api.cycle(accountId, { ...page, cutOffDate: previous.cutOffDate }).pipe(
                          map((closed): CycleOwed => ({
                              currentOwedInCents: totals.owedFromChargesInCents,
                              closedOwedInCents: closed.totals.owedFromChargesInCents,
                              closedPayableInCents: closed.totals.payableInCents,
                          })),
                      ),
            ),
            catchError(() => of(null)),
        );
    }
}
