import type { OnDestroy } from "@angular/core";
import { Injectable, inject, signal } from "@angular/core";
import { catchError, forkJoin, map, of, type Subscription } from "rxjs";
import { CutoffsApi } from "../cutoffs/cutoffs-api.service";
import type { CutoffAmount } from "./agenda-model";

type Entry = readonly [string, CutoffAmount] | null;

// El tablero no trae el importe del estado que cierra; se pide el ciclo de cada tarjeta (pocas) después de pintar y una falla solo deja esa fila sin importe.
@Injectable()
export class AgendaCutoffs implements OnDestroy {
    private readonly api = inject(CutoffsApi);
    private subscription: Subscription | null = null;
    private generation = 0;

    readonly amounts = signal<ReadonlyMap<string, CutoffAmount>>(new Map());

    load(accountIds: readonly string[]): void {
        this.subscription?.unsubscribe();
        const current = ++this.generation;
        if (accountIds.length === 0) {
            this.amounts.set(new Map());
            return;
        }
        const requests = accountIds.map((id) =>
            this.api.cycle(id, { page: 1, limit: 1 }).pipe(
                map((view): Entry => [
                    id,
                    {
                        amountInCents: view.totals.cycleTotalInCents,
                        estimated: view.cycle.status !== "CLOSED",
                    },
                ]),
                catchError(() => of<Entry>(null)),
            ),
        );
        this.subscription = forkJoin(requests).subscribe((entries) => {
            if (current === this.generation) {
                this.amounts.set(new Map(entries.filter((entry): entry is NonNullable<Entry> => entry !== null)));
            }
        });
    }

    ngOnDestroy(): void {
        this.generation++;
        this.subscription?.unsubscribe();
    }
}
