import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    modalLink,
    onModalOutcome,
    PageHeaderComponent,
    PaginationComponent,
    SelectFieldComponent,
    SkeletonComponent,
    type ChipOption,
    type SelectOption,
    NOW,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, sortByName, type Account, type AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { CardSummaryComponent } from "./card-summary.component";
import { InstallmentCardComponent } from "./installment-card.component";
import {
    clampPage,
    parseListParams,
    serializeListParams,
    toListQuery,
    type ListParams,
    type StatusFilter,
} from "./installment-filters";
import {
    cycleChargeConflict,
    type CycleConflict,
    type InstallmentPurchase,
    type InstallmentPurchasePage,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const MAX_STAGGER = 6;

const STATUS_OPTIONS: ChipOption[] = [
    { value: "activas", label: INSTALLMENT_TEXTS.statusActive },
    { value: "terminadas", label: INSTALLMENT_TEXTS.statusFinished },
    { value: "todas", label: INSTALLMENT_TEXTS.statusAll },
];

@Component({
    selector: "zx-installments-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardSummaryComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        InstallmentCardComponent,
        PageHeaderComponent,
        PaginationComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
    ],
    host: { class: "flex w-full flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="subtitle()">
            @if (canWrite() && card(); as current) {
                <ng-container ngProjectAs="[zxPageActions]">
                    <a
                        [class]="primaryClasses"
                        [routerLink]="generalPurchaseLink"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        data-testid="new-purchase"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                        {{ texts.newPurchase }}
                    </a>
                </ng-container>
            }
        </zx-page-header>

        @if (accountsError() !== null) {
            <zx-error-state [error]="accountsError()" (retry)="loadAccounts()" />
        } @else if (accounts() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (cards().length === 0) {
            <zx-empty-state icon="credit_card" [title]="texts.noCardsTitle" [message]="noCardsMessage()">
                @if (canWrite()) {
                    <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
                }
            </zx-empty-state>
        } @else {
            @if (cards().length > 1) {
                <div class="max-w-sm">
                    <zx-select-field
                        [label]="texts.cardLabel"
                        [options]="cardOptions()"
                        [value]="card()?.id ?? ''"
                        (valueChange)="selectCard($event)"
                    />
                </div>
            }

            <zx-card-summary [summary]="summary()" [error]="summaryError() !== null" (retry)="reloadSummary()" />

            <section class="flex flex-col gap-gutter-md" aria-labelledby="installments-title">
                <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <h2
                            #heading
                            id="installments-title"
                            tabindex="-1"
                            class="font-headline text-title-lg text-on-surface break-words focus:outline-none"
                        >
                            {{ texts.sectionTitle }}
                        </h2>
                        <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                            {{ counter() }}
                        </p>
                    </div>
                    <zx-chip-group
                        [label]="texts.statusLabel"
                        [options]="statusOptions"
                        [value]="params().status"
                        (valueChange)="setStatus($event)"
                    />
                </div>

                <div role="region" aria-labelledby="installments-title" [attr.aria-busy]="loading() ? 'true' : null">
                    @if (listError() !== null) {
                        @if (listNotFound()) {
                            <zx-error-state [error]="listError()" [retryable]="false">
                                <a [class]="secondaryClasses" routerLink="/cuentas">{{ texts.backToAccounts }}</a>
                            </zx-error-state>
                        } @else {
                            <zx-error-state [error]="listError()" (retry)="retryList()" />
                        }
                    } @else if (list(); as data) {
                        @if (data.data.length === 0) {
                            <zx-empty-state icon="credit_card" [title]="emptyTitle()" [message]="emptyMessage()">
                                @if (canWrite() && params().status === "activas") {
                                    <a
                                        [class]="primaryClasses"
                                        [routerLink]="newPurchaseLink()"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                    >
                                        {{ texts.newPurchase }}
                                    </a>
                                }
                            </zx-empty-state>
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
                                                [cardName]="card()?.name ?? ''"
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
                        <zx-skeleton kind="list" [rows]="3" />
                    }
                </div>

                @if (list(); as data) {
                    @if (data.totalPages > 1 && listError() === null) {
                        <zx-pagination
                            [page]="data.page"
                            [totalPages]="data.totalPages"
                            [busy]="loading()"
                            [label]="texts.paginationLabel"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            </section>
        }
    `,
})
export class InstallmentsPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(InstallmentsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private listAttempt = 0;
    private summaryAttempt = 0;
    private focusOnArrival = false;
    private shownCard = "";

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly accountsError = signal<unknown>(null);
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly summaryError = signal<unknown>(null);
    protected readonly list = signal<InstallmentPurchasePage | null>(null);
    protected readonly listError = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    private readonly reloads = signal(0);
    private readonly summaryReloads = signal(0);

    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly generalPurchaseLink = modalLink("compras", "nueva");
    protected readonly newPurchaseLink = computed(() => {
        const id = this.card()?.id;
        return id === undefined ? modalLink("compras", "nueva") : modalLink("tarjeta", id, "nueva-compra");
    });
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly cards = computed(() => sortByName((this.accounts() ?? []).filter((a) => isCredit(a.type))));
    protected readonly card = computed(
        () => this.cards().find((account) => account.id === this.params().accountId) ?? this.cards().at(0) ?? null,
    );
    protected readonly cardOptions = computed<SelectOption[]>(() =>
        this.cards().map((account) => ({ value: account.id, label: account.name })),
    );
    protected readonly subtitle = computed(() => {
        const cards = this.cards();
        if (cards.length === 1) {
            return INSTALLMENT_TEXTS.subtitleOne(cards[0].name);
        }
        return cards.length > 1 ? INSTALLMENT_TEXTS.subtitleMany : undefined;
    });
    protected readonly noCardsMessage = computed(() =>
        this.canWrite() ? INSTALLMENT_TEXTS.noCardsMessage : INSTALLMENT_TEXTS.noCardsReaderMessage,
    );
    protected readonly counter = computed(() => {
        const data = this.list();
        return data === null ? "" : INSTALLMENT_TEXTS.purchaseCount(data.total);
    });
    protected readonly listNotFound = computed(() => {
        const error = this.listError();
        return error instanceof ApiError && error.status === 404;
    });
    protected readonly emptyTitle = computed(() => {
        const status = this.params().status;
        return status === "activas"
            ? INSTALLMENT_TEXTS.emptyActiveTitle
            : status === "terminadas"
              ? INSTALLMENT_TEXTS.emptyFinishedTitle
              : INSTALLMENT_TEXTS.emptyAllTitle;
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
            const id = this.card()?.id;
            this.summaryReloads();
            if (id !== undefined) {
                untracked(() => void this.loadSummary(id, false));
            }
        });
        effect(() => {
            const params = this.params();
            const id = this.card()?.id;
            this.reloads();
            if (id !== undefined) {
                untracked(() => void this.loadList(id, params));
            }
        });
        void this.loadAccounts();
        onModalOutcome(["card-paid"], () => {
            this.refreshSummary();
        });
        onModalOutcome(["purchase-created"], () => {
            const id = this.card()?.id;
            if (id !== undefined) {
                this.refreshSummary();
                void this.loadList(id, this.params(), true);
            }
        });
        liveRefresh({
            kinds: ["installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                const id = this.card()?.id;
                if (id !== undefined && this.list() !== null) {
                    this.refreshSummary();
                    void this.loadList(id, this.params(), true);
                }
            },
        });
    }

    protected async loadAccounts(): Promise<void> {
        this.accountsError.set(null);
        this.accounts.set(null);
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch (error) {
            this.accountsError.set(error);
        }
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected conflictOf(purchase: InstallmentPurchase): CycleConflict | null {
        return cycleChargeConflict(purchase, {
            cutOffDay: this.summary()?.cutOffDay,
            today: todayCivil(this.now(), this.timeZone),
        });
    }

    protected selectCard(id: string): void {
        void this.navigate({ ...this.params(), accountId: id, page: 1 });
    }

    protected setStatus(value: string): void {
        void this.navigate({ ...this.params(), status: value as StatusFilter, page: 1 });
    }

    protected goToPage(target: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page: target });
    }

    protected retryList(): void {
        this.listError.set(null);
        this.list.set(null);
        this.reloads.update((value) => value + 1);
    }

    protected reloadSummary(): void {
        this.summaryError.set(null);
        this.summary.set(null);
        this.summaryReloads.update((value) => value + 1);
    }

    protected onChanged(updated: InstallmentPurchase): void {
        const data = this.list();
        if (data !== null) {
            const leaves = this.params().status === "activas" && !updated.active;
            const rows = leaves
                ? data.data.filter((item) => item.id !== updated.id)
                : data.data.map((item) => (item.id === updated.id ? updated : item));
            this.list.set({ ...data, data: rows, total: leaves ? Math.max(0, data.total - 1) : data.total });
            if (leaves && rows.length === 0 && data.totalPages > 1) {
                this.reloads.update((value) => value + 1);
            }
        }
        this.refreshSummary();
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
        this.refreshSummary();
    }

    private navigate(params: ListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private refreshSummary(): void {
        const id = this.card()?.id;
        if (id !== undefined) {
            void this.loadSummary(id, true);
        }
    }

    private async loadSummary(id: string, quiet: boolean): Promise<void> {
        const current = ++this.summaryAttempt;
        if (!quiet) {
            this.summary.set(null);
            this.summaryError.set(null);
        }
        try {
            const data = await firstValueFrom(this.accountsApi.summary(id));
            if (current === this.summaryAttempt) {
                this.summary.set(data);
                this.summaryError.set(null);
            }
        } catch (error) {
            if (current === this.summaryAttempt && !quiet) {
                this.summaryError.set(error);
            }
        }
    }

    // `quiet` es la recarga en vivo: sin marcar «cargando», sin error visible y conservando la lista si falla.
    private async loadList(id: string, params: ListParams, quiet = false): Promise<void> {
        const current = ++this.listAttempt;
        if (id !== this.shownCard) {
            this.list.set(null);
            this.shownCard = id;
        }
        if (!quiet) {
            this.loading.set(true);
            this.listError.set(null);
        }
        try {
            const data = await firstValueFrom(this.api.list(toListQuery(params, id)));
            if (current !== this.listAttempt) {
                return;
            }
            const target = clampPage(params.page, data.totalPages);
            if (target !== params.page) {
                await this.navigate({ ...params, page: target }, true);
                return;
            }
            this.list.set(data);
            this.shownKey.set(JSON.stringify([id, params.status, params.page]));
            this.loading.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading()?.nativeElement.focus();
            }
        } catch (error) {
            if (current === this.listAttempt && !quiet) {
                this.list.set(null);
                this.listError.set(error);
                this.loading.set(false);
                this.focusOnArrival = false;
            }
        }
    }
}
