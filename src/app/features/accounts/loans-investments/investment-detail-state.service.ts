import { Injectable, effect, inject, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { Block } from "@app/shared";
import { from, map, mergeMap, of, switchMap, toArray, type Observable } from "rxjs";
import { InvestmentsApi } from "./investments-api.service";
import { AGGREGATE_PAGE_SIZE } from "./loans-api.service";
import type { Contribution, ContributionPage, Investment, ReturnPage } from "./loans-investments-model";

export const AGGREGATE_MAX_PAGES = 10;
const IN_FLIGHT = 3;

// Vive con /inversiones/:id. El servidor no da totales por miembro (G8): se suman las páginas de aportes.
@Injectable()
export class InvestmentDetailState {
    private readonly api = inject(InvestmentsApi);
    private readonly auth = inject(AuthService);
    private scope = this.auth.user()?.id ?? "";
    private id: string | null = null;
    private contributionsPage = 1;
    private returnsPage = 1;

    readonly investment = new Block<Investment>();
    readonly contributions = new Block<ContributionPage>();
    readonly returns = new Block<ReturnPage>();
    readonly aggregate = new Block<Contribution[]>();

    constructor() {
        effect(() => {
            const key = this.auth.user()?.id ?? "";
            untracked(() => {
                if (key !== this.scope) {
                    this.scope = key;
                    this.investment.reset();
                    this.contributions.reset();
                    this.returns.reset();
                    this.aggregate.reset();
                }
            });
        });
    }

    open(id: string): void {
        this.id = id;
        this.reloadInvestment();
        this.reloadAggregate();
    }

    reloadInvestment(): void {
        if (this.id !== null) {
            this.investment.load(this.api.get(this.id));
        }
    }

    reloadContributions(page = this.contributionsPage): void {
        if (this.id !== null) {
            this.contributionsPage = page;
            this.contributions.load(this.api.contributions(this.id, { page }));
        }
    }

    reloadReturns(page = this.returnsPage): void {
        if (this.id !== null) {
            this.returnsPage = page;
            this.returns.load(this.api.returns(this.id, { page }));
        }
    }

    reloadAggregate(): void {
        if (this.id !== null) {
            this.aggregate.load(this.allContributions(this.id));
        }
    }

    busy(): boolean {
        return (
            this.investment.loading() ||
            this.contributions.loading() ||
            this.returns.loading() ||
            this.aggregate.loading()
        );
    }

    private allContributions(id: string): Observable<Contribution[]> {
        const page = (number: number) => this.api.contributions(id, { page: number, limit: AGGREGATE_PAGE_SIZE });
        return page(1).pipe(
            switchMap((first) => {
                const last = Math.min(first.totalPages, AGGREGATE_MAX_PAGES);
                if (last <= 1) {
                    return of(first.data);
                }
                return from(Array.from({ length: last - 1 }, (_, index) => index + 2)).pipe(
                    mergeMap((number) => page(number), IN_FLIGHT),
                    toArray(),
                    map((rest) => [...first.data, ...rest.flatMap((item) => item.data)]),
                );
            }),
        );
    }
}
