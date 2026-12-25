import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { chargedDebt, type AccountSummary } from "../account-model";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { parseCycleParams, serializeCycleParams, type CycleParams, type CycleView } from "../cutoffs/cutoff-params";
import { CardCycleTabComponent } from "./card-cycle-tab.component";
import { CardHeaderComponent } from "./card-header.component";
import { CardInstallmentsTabComponent } from "./card-installments-tab.component";
import { CardPaymentsTabComponent } from "./card-payments-tab.component";
import { statementView, type StatementView } from "./card-model";
import type { CycleOwed } from "./card-own-share";
import type { StatementSource } from "../statement-payable";

const VIEWS: readonly CycleView[] = ["ciclo", "plazos", "pagos"];

@Component({
    selector: "zx-card-detail",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardCycleTabComponent,
        CardHeaderComponent,
        CardInstallmentsTabComponent,
        CardPaymentsTabComponent,
        RouterLink,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <div class="hidden h-4 items-center md:flex">
            <a
                class="inline-flex items-center gap-gutter-xs rounded font-label text-label-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                routerLink="/cuentas"
            >
                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                <span>{{ texts.backToList }}</span>
            </a>
        </div>

        <zx-card-header
            class="zx-item-in"
            [data]="data()"
            [statement]="statement()"
            [cycleOwed]="cycleOwed()"
            [canWrite]="canWrite()"
            [view]="params().view"
            [installmentsCount]="data().pendingInstallments.length"
            (viewChange)="setView($event)"
            (remove)="remove.emit()"
        />

        <div
            id="card-panel-ciclo"
            role="tabpanel"
            aria-labelledby="card-tab-ciclo"
            [hidden]="params().view !== 'ciclo'"
        >
            @if (params().view === "ciclo") {
                <zx-card-cycle-tab
                    class="zx-content-in"
                    [accountId]="data().accountId"
                    [cutOffDay]="data().cutOffDay"
                    [canWrite]="canWrite()"
                    [params]="params()"
                    [reloadToken]="reloadToken()"
                    (paramsChange)="navigate($event)"
                    (paramsReplace)="navigate($event, true)"
                    (changed)="changed.emit()"
                />
            }
        </div>

        <div
            id="card-panel-plazos"
            role="tabpanel"
            aria-labelledby="card-tab-plazos"
            [hidden]="params().view !== 'plazos'"
        >
            @if (params().view === "plazos") {
                <zx-card-installments-tab
                    class="zx-content-in"
                    [summary]="data()"
                    [canWrite]="canWrite()"
                    [params]="params()"
                    [reloadToken]="reloadToken()"
                    (paramsChange)="navigate($event)"
                    (paramsReplace)="navigate($event, true)"
                    (changed)="changed.emit()"
                />
            }
        </div>

        <div
            id="card-panel-pagos"
            role="tabpanel"
            aria-labelledby="card-tab-pagos"
            [hidden]="params().view !== 'pagos'"
        >
            @if (params().view === "pagos") {
                <zx-card-payments-tab
                    class="zx-content-in"
                    [accountId]="data().accountId"
                    [canWrite]="canWrite()"
                    [hasDebt]="canPay()"
                    [params]="params()"
                    [reloadToken]="reloadToken()"
                    (paramsChange)="navigate($event)"
                    (paramsReplace)="navigate($event, true)"
                />
            }
        </div>
    `,
})
export class CardDetailComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    readonly data = input.required<AccountSummary>();
    readonly statementSource = input<Partial<StatementSource> | null>(null);
    readonly cycleOwed = input<CycleOwed | null>(null);
    readonly canWrite = input(false);
    readonly reloadToken = input(0);
    readonly remove = output();
    readonly changed = output();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly params = computed(() => parseCycleParams(this.query()));
    protected readonly canPay = computed(
        () => this.statement()?.owes === true || chargedDebt(this.data().balanceInCents) > 0,
    );
    protected readonly statement = computed<StatementView | null>(() => statementView(this.statementSource()));

    protected setView(view: string): void {
        const next = VIEWS.find((value) => value === view);
        if (next !== undefined && next !== this.params().view) {
            this.navigate({ ...this.params(), view: next, page: 1 });
        }
    }

    protected navigate(params: CycleParams, replaceUrl = false): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeCycleParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
