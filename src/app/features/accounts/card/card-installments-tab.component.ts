import type { AnimationCallbackEvent } from "@angular/core";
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
    type ElementRef,
    viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    leaveItem,
    modalLink,
    NOW,
    onModalOutcome,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { AccountSummary } from "../account-model";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import type { CycleParams } from "../cutoffs/cutoff-params";
import { clampPage, STATUS_FILTERS, toListQuery, type StatusFilter } from "../installments/installment-filters";
import {
    cycleChargeConflict,
    type CycleConflict,
    type InstallmentPurchase,
    type InstallmentPurchasePage,
} from "../installments/installment-model";
import { InstallmentsApi } from "../installments/installments-api.service";
import { INSTALLMENT_TEXTS } from "../installments/installments-texts";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import { CardInstallmentItemComponent } from "./card-installment-item.component";
import { CardListSkeletonComponent } from "./card-list-skeleton.component";
import { CARD_TEXTS } from "./card-texts";

const MAX_STAGGER = 6;
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CHIP = `min-h-11 rounded-full px-gutter-md font-label text-label-lg transition-colors duration-state-change ${FOCUS}`;
const CHIP_ACTIVE = "bg-primary text-on-primary";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container";

const FILTER_LABELS: Record<StatusFilter, string> = {
    activas: INSTALLMENT_TEXTS.statusActive,
    terminadas: INSTALLMENT_TEXTS.statusFinished,
    todas: INSTALLMENT_TEXTS.statusAll,
};

@Component({
    selector: "zx-card-installments-tab",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardInstallmentItemComponent,
        CardListSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md md:gap-gutter-lg md:rounded-lg md:border md:border-outline-variant md:bg-surface md:p-gutter-xl"
            aria-labelledby="installments-title"
        >
            <div class="flex-col justify-between gap-gutter-md max-md:hidden md:flex md:flex-row md:items-center">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="installments-title"
                        tabindex="-1"
                        class="font-headline text-headline-md text-on-surface [overflow-wrap:anywhere] focus:outline-none"
                    >
                        {{ cardTexts.installmentsTitle(summary().name) }}
                    </h2>
                    <span
                        class="font-label text-label-md text-on-surface-variant tabular-nums"
                        data-testid="installments-summary"
                        >{{ summaryLine() }}</span
                    >
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <a
                        class="inline-flex min-h-11 items-center gap-gutter-xs px-gutter-sm font-label text-label-md text-primary underline-offset-2 hover:underline"
                        [class]="focus"
                        routerLink="/tarjetas"
                        [queryParams]="{ cuenta: summary().accountId }"
                        data-testid="all-cards-link"
                    >
                        <span>{{ cardTexts.viewAllCards }}</span>
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                    </a>
                    @if (canWrite()) {
                        <a
                            class="inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95"
                            [class]="focus"
                            [routerLink]="newPurchaseLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="new-purchase"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.newPurchase }}</span>
                        </a>
                    }
                </div>
            </div>

            @if (canWrite()) {
                <a
                    class="inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 md:hidden"
                    [class]="focus"
                    [routerLink]="newPurchaseLink()"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
                    data-testid="new-purchase-compact"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                    <span>{{ texts.newPurchase }}</span>
                </a>
            }
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div
                    class="flex items-center gap-gutter-xs"
                    role="group"
                    [attr.aria-label]="cardTexts.filterPurchases(summary().name)"
                >
                    @for (option of filters; track option) {
                        <button
                            type="button"
                            [class]="chipClasses(option)"
                            [attr.aria-pressed]="params().status === option ? 'true' : 'false'"
                            [attr.data-testid]="'filter-' + option"
                            (click)="setStatus(option)"
                        >
                            {{ filterLabels[option] }}
                        </button>
                    }
                </div>
                <span class="font-label text-label-md text-on-surface-variant tabular-nums" aria-live="polite">{{
                    counter()
                }}</span>
            </div>

            <div role="region" aria-labelledby="installments-title" [attr.aria-busy]="loading() ? 'true' : null">
                @if (error() !== null) {
                    @if (notFound()) {
                        <zx-error-state [error]="error()" [retryable]="false">
                            <a [class]="secondaryClasses" routerLink="/cuentas">{{ accountTexts.backToList }}</a>
                        </zx-error-state>
                    } @else {
                        <zx-error-state [error]="error()" (retry)="retry()" />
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
                                        <zx-card-installment-item
                                            [purchase]="purchase"
                                            [cardName]="summary().name"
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
                    <zx-card-list-skeleton />
                }
            </div>

            @if (list(); as data) {
                @if (data.totalPages > 1 && error() === null) {
                    <div
                        class="flex items-center justify-center gap-gutter-sm md:justify-end"
                        data-testid="installments-footer"
                    >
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
export class CardInstallmentsTabComponent {
    private readonly api = inject(InstallmentsApi);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private attempt = 0;
    private focusOnArrival = false;

    readonly summary = input.required<AccountSummary>();
    readonly canWrite = input(false);
    readonly params = input.required<CycleParams>();
    readonly reloadToken = input(0);
    readonly paramsChange = output<CycleParams>();
    readonly paramsReplace = output<CycleParams>();
    readonly changed = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly accountTexts = ACCOUNT_TEXTS;
    protected readonly focus = FOCUS;
    protected readonly filters = STATUS_FILTERS;
    protected readonly filterLabels = FILTER_LABELS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly list = signal<InstallmentPurchasePage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    private readonly reloads = signal(0);
    private readonly accountId = computed(() => this.summary().accountId);
    protected readonly newPurchaseLink = computed(() => modalLink("tarjeta", this.accountId(), "nueva-compra"));

    protected readonly summaryLine = computed(() => {
        const data = this.summary();
        return CARD_TEXTS.installmentsSummary(
            INSTALLMENT_TEXTS.activePlans(data.pendingInstallments.length),
            formatMoney(data.installmentDebtInCents),
            formatMoney(data.nextInstallmentsTotalInCents),
        );
    });
    protected readonly counter = computed(() => {
        const data = this.list();
        return data === null ? "" : INSTALLMENT_TEXTS.purchaseCount(data.total);
    });
    protected readonly notFound = computed(() => {
        const error = this.error();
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
            const id = this.accountId();
            const { status, page } = this.params();
            this.reloads();
            this.reloadToken();
            untracked(() => void this.load(id, status, page, false));
        });
        onModalOutcome(["purchase-created"], () => {
            this.reloads.update((value) => value + 1);
            this.changed.emit();
        });
        liveRefresh({
            kinds: ["installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                if (this.list() !== null) {
                    this.changed.emit();
                    void this.load(this.accountId(), this.params().status, this.params().page, true);
                }
            },
        });
    }

    protected chipClasses(option: StatusFilter): string {
        return `${CHIP} ${this.params().status === option ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected conflictOf(purchase: InstallmentPurchase): CycleConflict | null {
        return cycleChargeConflict(purchase, {
            cutOffDay: this.summary().cutOffDay,
            today: todayCivil(this.now(), this.timeZone),
        });
    }

    protected setStatus(status: StatusFilter): void {
        if (status !== this.params().status) {
            this.paramsChange.emit({ ...this.params(), status, page: 1 });
        }
    }

    protected goToPage(page: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = true;
        this.paramsChange.emit({ ...this.params(), page });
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
                : data.data.map((item) => (item.id === updated.id ? updated : item));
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

    // `quiet` es la recarga en vivo: sin marcar «cargando», sin error visible y conservando la lista si falla.
    private async load(id: string, status: StatusFilter, page: number, quiet: boolean): Promise<void> {
        const current = ++this.attempt;
        if (!quiet) {
            this.loading.set(true);
            this.error.set(null);
        }
        try {
            const data = await firstValueFrom(this.api.list(toListQuery({ accountId: id, status, page }, id)));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                this.paramsReplace.emit({ ...this.params(), page: target });
                return;
            }
            this.list.set(data);
            this.shownKey.set(JSON.stringify([id, status, page]));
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
