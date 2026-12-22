import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    modalLink,
    NOW,
    onModalOutcome,
    SHARED_TEXTS,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import { InstallmentCardComponent } from "./installment-card.component";
import {
    clampPage,
    parseGlobalListParams,
    serializeGlobalListParams,
    STATUS_FILTERS,
    toGlobalListQuery,
    type GlobalListParams,
    type StatusFilter,
} from "./installment-filters";
import {
    cycleChargeConflict,
    type CycleConflict,
    type InstallmentPurchase,
    type InstallmentListPage,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import type { InstallmentsSummaryView } from "./installments-summary";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const MAX_STAGGER = 6;

const LABELS: Record<StatusFilter, string> = {
    activas: INSTALLMENT_TEXTS.statusActive,
    terminadas: INSTALLMENT_TEXTS.statusFinished,
    todas: INSTALLMENT_TEXTS.statusAll,
};

const CHIP =
    "min-h-11 whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-installments-global-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EmptyStateComponent, ErrorStateComponent, InstallmentCardComponent, MovementsPagerComponent, RouterLink],
    host: { class: "block" },
    template: `
        <section class="flex flex-col gap-gutter-md" aria-labelledby="installments-all-title">
            <div class="flex flex-col justify-between gap-gutter-sm sm:flex-row sm:items-center">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="installments-all-title"
                        tabindex="-1"
                        class="font-headline text-headline-md text-on-surface focus:outline-none"
                    >
                        {{ texts.allListTitle }}
                    </h2>
                    <span class="font-label text-label-md text-on-surface-variant tabular-nums" aria-live="polite">{{
                        counter()
                    }}</span>
                </div>
                <div
                    role="group"
                    class="flex flex-wrap items-center gap-gutter-xs"
                    [attr.aria-label]="texts.allFilterLabel"
                >
                    @for (status of statuses; track status) {
                        <button
                            type="button"
                            [class]="chip"
                            [class.bg-primary]="status === params().status"
                            [class.text-on-primary]="status === params().status"
                            [class.border]="status !== params().status"
                            [class.border-outline-variant]="status !== params().status"
                            [class.bg-surface]="status !== params().status"
                            [class.text-on-surface]="status !== params().status"
                            [attr.aria-pressed]="status === params().status ? 'true' : 'false'"
                            [attr.data-testid]="'plan-filter-' + status"
                            (click)="setStatus(status)"
                        >
                            {{ labels[status] }}
                        </button>
                    }
                </div>
            </div>

            <div
                class="flex flex-col gap-gutter-md"
                role="region"
                [attr.aria-busy]="loading() ? 'true' : null"
                [attr.aria-labelledby]="'installments-all-title'"
            >
                @if (error() !== null) {
                    <zx-error-state [error]="error()" (retry)="retry()" />
                } @else if (list(); as data) {
                    @if (data.data.length === 0) {
                        @if (noCards()) {
                            <zx-empty-state
                                icon="credit_card"
                                [title]="texts.allNoCardsTitle"
                                [message]="canWrite() ? texts.noCardsMessage : texts.noCardsReaderMessage"
                            >
                                @if (canWrite()) {
                                    <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
                                }
                            </zx-empty-state>
                        } @else {
                            <zx-empty-state icon="credit_card" [title]="emptyTitle()" [message]="emptyMessage()">
                                @if (canWrite() && params().status === "activas") {
                                    <a
                                        [class]="primaryClasses"
                                        [routerLink]="purchaseLink"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                    >
                                        {{ texts.newPurchase }}
                                    </a>
                                }
                            </zx-empty-state>
                        }
                    } @else {
                        @for (key of [shownKey()]; track key) {
                            <ul
                                role="list"
                                class="zx-content-in m-0 flex list-none flex-col gap-gutter-md p-0 transition-opacity duration-base"
                                [class.opacity-60]="loading()"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (purchase of data.data; track purchase.id; let i = $index) {
                                    <li
                                        class="zx-item-in"
                                        [style.--zx-index]="stagger(i)"
                                        (animate.leave)="leave($event)"
                                    >
                                        <zx-installment-card
                                            [purchase]="purchase"
                                            [cardName]="purchase.accountName"
                                            [accountName]="purchase.accountName"
                                            [cycleConflict]="conflictOf(purchase)"
                                            [canWrite]="canWrite()"
                                            (changed)="onChanged($event)"
                                            (gone)="onGone(purchase.id)"
                                        />
                                    </li>
                                }
                            </ul>
                        }
                    }
                } @else {
                    <div role="status" aria-busy="true" class="flex flex-col gap-gutter-md">
                        <span class="sr-only">{{ loadingLabel }}</span>
                        @for (row of skeletonRows; track row) {
                            <div
                                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                                aria-hidden="true"
                            >
                                <div class="flex items-start justify-between gap-gutter-md">
                                    <div class="flex flex-1 flex-col gap-gutter-xs">
                                        <div
                                            class="zx-skeleton-block h-6 w-2/5 rounded-sm bg-surface-container-high"
                                        ></div>
                                        <div class="zx-skeleton-block h-5 w-3/5 rounded-sm bg-surface-container"></div>
                                    </div>
                                    <div class="zx-skeleton-block h-7 w-20 rounded-full bg-surface-container"></div>
                                </div>
                                <div class="flex flex-col gap-gutter-xs">
                                    <div class="zx-skeleton-block h-4 w-24 rounded-sm bg-surface-container"></div>
                                    <div class="zx-skeleton-block h-7 w-48 rounded-sm bg-surface-container-high"></div>
                                    <div class="zx-skeleton-block h-2 w-full rounded-full bg-surface-container"></div>
                                    <div class="zx-skeleton-block h-[14px] w-52 rounded-sm bg-surface-container"></div>
                                </div>
                                <div
                                    class="flex items-center justify-between gap-gutter-md border-t border-outline-variant pt-gutter-md"
                                >
                                    <div class="zx-skeleton-block h-5 w-24 rounded-sm bg-surface-container"></div>
                                    <div class="zx-skeleton-block h-11 w-64 rounded-full bg-surface-container"></div>
                                </div>
                            </div>
                        }
                    </div>
                }
            </div>

            @if (list(); as data) {
                @if (data.totalPages > 1 && error() === null) {
                    <div class="flex items-center justify-center md:justify-end" data-testid="plans-pager">
                        <zx-movements-pager
                            [page]="data.page"
                            [totalPages]="data.totalPages"
                            [busy]="loading()"
                            (pageChange)="goToPage($event)"
                        />
                    </div>
                }
            }
        </section>
    `,
})
export class InstallmentsGlobalListComponent {
    private readonly api = inject(InstallmentsApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private attempt = 0;
    private focusOnArrival = false;
    private readonly reloads = signal(0);

    readonly summary = input<InstallmentsSummaryView | null>(null);
    readonly changed = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly statuses = STATUS_FILTERS;
    protected readonly labels = LABELS;
    protected readonly chip = CHIP;
    protected readonly loadingLabel = SHARED_TEXTS.loading;
    protected readonly skeletonRows = [0, 1];
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly purchaseLink = modalLink("compras", "nueva");
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly list = signal<InstallmentListPage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly params = computed(() => parseGlobalListParams(this.query()));
    protected readonly noCards = computed(() => {
        const accounts = this.accounts();
        return accounts !== null && !accounts.some((account) => isCredit(account.type));
    });
    private readonly cutOffs = computed(
        () => new Map((this.accounts() ?? []).map((account) => [account.id, Number(account.cutOffDay) || null])),
    );
    protected readonly counter = computed(() => {
        const counts = this.summary()?.counts[countKey(this.params().status)];
        if (counts !== undefined) {
            return INSTALLMENT_TEXTS.allCount(counts.purchases, counts.cards);
        }
        const data = this.list();
        return data === null ? "" : INSTALLMENT_TEXTS.purchaseCount(data.total);
    });
    protected readonly emptyTitle = computed(() => {
        const status = this.params().status;
        return status === "activas"
            ? INSTALLMENT_TEXTS.allEmptyActiveTitle
            : status === "terminadas"
              ? INSTALLMENT_TEXTS.allEmptyFinishedTitle
              : INSTALLMENT_TEXTS.allEmptyAllTitle;
    });
    protected readonly emptyMessage = computed(() => {
        if (!this.canWrite()) {
            return INSTALLMENT_TEXTS.emptyReaderMessage;
        }
        const status = this.params().status;
        return status === "activas"
            ? INSTALLMENT_TEXTS.emptyActiveMessage
            : status === "terminadas"
              ? INSTALLMENT_TEXTS.emptyFinishedMessage
              : INSTALLMENT_TEXTS.emptyAllMessage;
    });

    constructor() {
        effect(() => {
            const params = this.params();
            this.reloads();
            untracked(() => void this.load(params, false));
        });
        void this.loadAccounts();
        onModalOutcome(["card-paid", "purchase-created"], () => {
            void this.load(this.params(), true);
        });
        liveRefresh({
            kinds: ["installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                if (this.list() !== null) {
                    void this.load(this.params(), true);
                    this.changed.emit();
                }
            },
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected conflictOf(purchase: InstallmentPurchase): CycleConflict | null {
        return cycleChargeConflict(purchase, {
            cutOffDay: this.cutOffs().get(purchase.accountId),
            today: todayCivil(this.now(), this.timeZone),
        });
    }

    protected setStatus(status: StatusFilter): void {
        if (status !== this.params().status) {
            void this.navigate({ status, page: 1 });
        }
    }

    protected goToPage(target: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page: target });
    }

    protected retry(): void {
        this.error.set(null);
        this.list.set(null);
        this.reloads.update((value) => value + 1);
    }

    protected onChanged(updated: InstallmentPurchase): void {
        const data = this.list();
        if (data !== null) {
            const leaves = this.params().status === "activas" && !updated.active;
            const rows = leaves
                ? data.data.filter((item) => item.id !== updated.id)
                : data.data.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));
            this.list.set({ ...data, data: rows, total: leaves ? Math.max(0, data.total - 1) : data.total });
            if (leaves && rows.length === 0 && data.totalPages > 1) {
                this.reloads.update((value) => value + 1);
            }
        }
        this.changed.emit();
    }

    protected onGone(id: string): void {
        const data = this.list();
        if (data !== null) {
            const rows = data.data.filter((item) => item.id !== id);
            this.list.set({ ...data, data: rows, total: Math.max(0, data.total - 1) });
            if (rows.length === 0 && data.totalPages > 1) {
                this.reloads.update((value) => value + 1);
            }
        }
        this.changed.emit();
    }

    private navigate(params: GlobalListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeGlobalListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private async loadAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            this.accounts.set(null);
        }
    }

    // `quiet` es la recarga por evento: sin marcar «cargando», sin error visible y conservando la lista si falla.
    private async load(params: GlobalListParams, quiet: boolean): Promise<void> {
        const current = ++this.attempt;
        if (!quiet) {
            this.loading.set(true);
            this.error.set(null);
        }
        try {
            const data = await firstValueFrom(this.api.list(toGlobalListQuery(params)));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(params.page, data.totalPages);
            if (target !== params.page) {
                await this.navigate({ ...params, page: target }, true);
                return;
            }
            this.list.set(data);
            this.shownKey.set(JSON.stringify([params.status, params.page]));
            this.loading.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading()?.nativeElement.focus();
            }
        } catch (error) {
            if (current === this.attempt && !quiet) {
                this.list.set(null);
                this.error.set(error);
                this.loading.set(false);
                this.focusOnArrival = false;
            }
        }
    }
}

function countKey(status: StatusFilter): "active" | "finished" | "all" {
    return status === "activas" ? "active" : status === "terminadas" ? "finished" : "all";
}
