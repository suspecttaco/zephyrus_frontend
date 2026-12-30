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
} from "@angular/core";
import {
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
    NOW,
    onModalOutcome,
    TIME_ZONE,
    todayCivil,
    MovementsPagerComponent,
} from "@app/shared";
import { RouterLink } from "@angular/router";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import { RecurringSkeletonComponent } from "./recurring-skeleton.component";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { monthLabel } from "../dashboard/dashboard-model";
import { OccurrenceListComponent } from "./occurrence-list.component";
import { injectPersonalCategories } from "@app/core/categories";
import { RecurringApi } from "./recurring-api.service";
import {
    applyStatusFilter,
    currentMonth,
    monthWindow,
    nameOfAccount,
    OCCURRENCES_LIMIT,
    PAGE_SIZE,
    shiftMonth,
    type Occurrence,
    type OccurrencePage,
    type RecurringPayment,
    type StatusFilter,
} from "./recurring-model";
import { clampPage } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";
import { chipClasses, dueChip } from "./recurring-view";

const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
    { value: "todos", label: RECURRING_TEXTS.statusAll },
    { value: "pendientes", label: RECURRING_TEXTS.statusPending },
    { value: "confirmados", label: RECURRING_TEXTS.statusDone },
];

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const NAV_BUTTON = `inline-flex h-11 w-11 items-center justify-center rounded-md border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container active:scale-[0.98] motion-reduce:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100 ${FOCUS}`;
const TODAY_BUTTON = `inline-flex min-h-11 items-center rounded-md border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const ROW = "flex items-center justify-between gap-3 rounded-md border p-3";

@Component({
    selector: "zx-recurring-calendar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        OccurrenceListComponent,
        RecurringSkeletonComponent,
        RouterLink,
    ],
    host: { class: "flex flex-col gap-5 md:gap-gutter-lg" },
    template: `
        <section class="flex flex-col gap-gutter-md max-md:contents">
            <ng-content />
            @if (!phone()) {
                <div class="zx-item-in flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm"
                        role="group"
                        [attr.aria-label]="texts.monthNav"
                    >
                        <button
                            type="button"
                            [class]="navClass"
                            [attr.aria-label]="texts.previousMonth"
                            [attr.aria-disabled]="previous() === null ? 'true' : null"
                            (click)="go(previous())"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
                        </button>
                        @for (key of [month()]; track key) {
                            <h2
                                class="zx-content-in px-gutter-xs font-headline text-headline-md text-on-surface first-letter:uppercase"
                                aria-live="polite"
                                data-testid="month-title"
                            >
                                {{ title() }}
                            </h2>
                        }
                        <button
                            type="button"
                            [class]="navClass"
                            [attr.aria-label]="texts.nextMonth"
                            [attr.aria-disabled]="next() === null ? 'true' : null"
                            (click)="go(next())"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
                        </button>
                        <button type="button" [class]="todayClass" (click)="today()">{{ texts.thisMonth }}</button>
                    </div>
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm"
                        role="group"
                        [attr.aria-label]="texts.statusLabel"
                    >
                        @for (option of statusOptions; track option.value) {
                            <button
                                type="button"
                                [class]="chip(option.value === status())"
                                [attr.aria-pressed]="option.value === status() ? 'true' : 'false'"
                                [attr.data-testid]="'status-' + option.value"
                                (click)="statusChange.emit(option.value)"
                            >
                                {{ option.label }}
                            </button>
                        }
                    </div>
                </div>
                @if (data(); as page) {
                    @if (page.data.length > 0) {
                        <span
                            class="zx-item-in font-label text-label-md text-on-surface-variant tabular-nums"
                            [style.--zx-index]="1"
                            aria-live="polite"
                            data-testid="month-count"
                            >{{ texts.monthCount(page.total) }}</span
                        >
                    }
                }
            }
        </section>

        @if (error() !== null) {
            <zx-error-state [error]="error()" (retry)="reload()" />
        } @else if (data(); as page) {
            @if (page.data.length === 0) {
                <zx-empty-state
                    icon="event_available"
                    [title]="texts.calendarEmptyTitle"
                    [message]="texts.calendarEmptyMessage"
                />
            } @else if (phone()) {
                <section
                    class="zx-content-in flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4"
                    data-testid="month-block"
                >
                    <div class="flex items-center justify-between">
                        <h2 class="m-0 font-headline text-title-lg text-on-surface">{{ phoneTitle() }}</h2>
                        <span class="text-label-md text-primary" data-testid="month-total">{{
                            texts.monthTotal(total() | zxMoney)
                        }}</span>
                    </div>
                    <ul role="list" class="m-0 flex list-none flex-col gap-2.5 p-0">
                        @for (item of page.data; track item.paymentId + item.date; let i = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(i)" data-testid="occurrence-row">
                                <a [routerLink]="['/pagos-recurrentes', item.paymentId]" [class]="rowClass(item)">
                                    <span class="min-w-0">
                                        <span
                                            class="m-0 block text-label-md"
                                            [class]="
                                                highlighted(item)
                                                    ? 'text-on-secondary-container'
                                                    : 'text-on-surface-variant'
                                            "
                                            >{{ item.date | zxDate: "day" }} · {{ whenText(item) }}</span
                                        >
                                        <span class="m-0 block text-body-md font-semibold text-on-surface"
                                            >{{ item.name }} · {{ accountOf(item) }}</span
                                        >
                                    </span>
                                    <span
                                        class="whitespace-nowrap font-mono text-title-md tabular-nums text-on-surface"
                                        >{{ item.amountInCents | zxMoney }}</span
                                    >
                                </a>
                            </li>
                        }
                    </ul>
                </section>
            } @else {
                @for (key of [shownKey()]; track key) {
                    @if (visible().length === 0) {
                        <p
                            class="zx-content-in rounded bg-surface-container-low p-gutter-md text-body-md text-on-surface-variant"
                        >
                            {{ texts.calendarFilteredEmpty }}
                        </p>
                    } @else {
                        <zx-occurrence-list
                            class="zx-content-in"
                            [items]="visible()"
                            [payments]="payments()"
                            [accounts]="accounts()"
                            [canWrite]="canWrite()"
                        />
                    }
                }
            }
            @if (page.totalPages > 1 && !phone()) {
                <div class="flex justify-end">
                    <zx-movements-pager
                        [page]="page.page"
                        [totalPages]="page.totalPages"
                        [busy]="loading()"
                        (pageChange)="pageChange.emit($event)"
                    />
                </div>
            }
        } @else {
            <zx-recurring-skeleton kind="calendar" />
        }
    `,
})
export class RecurringCalendarComponent {
    private readonly api = inject(RecurringApi);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private attempt = 0;
    private paymentsAttempt = 0;
    private paymentsLoaded = false;

    readonly monthParam = input("");
    readonly status = input<StatusFilter>("todos");
    readonly page = input(1);
    readonly accounts = input<ReadonlyMap<string, Account> | null>(null);
    readonly canWrite = input(false);
    readonly monthChange = output<string>();
    readonly statusChange = output<StatusFilter>();
    readonly pageChange = output<number>();

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly navClass = NAV_BUTTON;
    protected readonly todayClass = TODAY_BUTTON;
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly data = signal<OccurrencePage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly payments = signal<ReadonlyMap<string, RecurringPayment> | null>(null);
    private readonly reloads = signal(0);

    protected readonly todayDate = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly month = computed(() =>
        this.phone() ? currentMonth(this.todayDate()) : this.monthParam() || currentMonth(this.todayDate()),
    );
    protected readonly phoneTitle = computed(() => {
        const [year, month] = this.month().split("-");
        return `${RECURRING_TEXTS.months[Number(month) - 1]} ${year}`;
    });
    protected readonly total = computed(() =>
        (this.data()?.data ?? []).reduce((sum, item) => sum + item.amountInCents, 0),
    );
    protected readonly title = computed(() => monthLabel(this.month()));
    protected readonly previous = computed(() => shiftMonth(this.month(), -1, this.todayDate()));
    protected readonly next = computed(() => shiftMonth(this.month(), 1, this.todayDate()));
    protected readonly visible = computed(() => applyStatusFilter(this.data()?.data ?? [], this.status()));
    protected readonly shownKey = computed(() => `${this.month()}|${this.status()}|${String(this.data()?.page ?? 0)}`);

    constructor() {
        injectPersonalCategories("open");
        effect(() => {
            const month = this.month();
            const page = this.phone() ? 1 : this.page();
            const limit = this.phone() ? OCCURRENCES_LIMIT : PAGE_SIZE;
            this.reloads();
            untracked(() => void this.load(month, page, limit));
        });
        effect(() => {
            this.reloads();
            if (!this.phone() && !this.paymentsLoaded) {
                this.paymentsLoaded = true;
                untracked(() => void this.loadPayments());
            }
        });
        onModalOutcome(["recurring-saved", "recurring-confirmed", "recurring-removed", "movement-removed"], () => {
            this.paymentsLoaded = false;
            this.reloads.update((value) => value + 1);
        });
    }

    protected chip(selected: boolean): string {
        return chipClasses(selected, false);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    protected accountOf(item: Occurrence): string {
        return nameOfAccount(this.accounts(), item.accountId);
    }
    protected highlighted(item: Occurrence): boolean {
        return item.status !== "CONFIRMED" && item.date <= this.todayDate();
    }

    protected whenText(item: Occurrence): string {
        if (item.status === "CONFIRMED") {
            return RECURRING_TEXTS.statusConfirmed;
        }
        return dueChip(item.date, this.todayDate(), true)?.text ?? "";
    }

    protected rowClass(item: Occurrence): string {
        return `${ROW} ${
            this.highlighted(item)
                ? "border-secondary/30 bg-secondary-container/40"
                : "border-outline-variant bg-surface-container-low"
        }`;
    }

    protected go(target: string | null): void {
        if (target !== null) {
            this.monthChange.emit(target === currentMonth(this.todayDate()) ? "" : target);
        }
    }

    protected today(): void {
        this.monthChange.emit("");
    }

    protected reload(): void {
        this.error.set(null);
        this.data.set(null);
        this.paymentsLoaded = false;
        this.reloads.update((value) => value + 1);
    }

    private async load(month: string, page: number, limit: number): Promise<void> {
        const current = ++this.attempt;
        const { from, to } = monthWindow(month);
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(this.api.occurrences({ from, to, page, limit }));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                this.pageChange.emit(target);
                return;
            }
            this.data.set(data);
            this.loading.set(false);
        } catch (error) {
            if (current === this.attempt) {
                this.data.set(null);
                this.error.set(error);
                this.loading.set(false);
            }
        }
    }

    private async loadPayments(): Promise<void> {
        const current = ++this.paymentsAttempt;
        try {
            const page = await firstValueFrom(this.api.list({ page: 1, limit: OCCURRENCES_LIMIT }));
            if (current === this.paymentsAttempt) {
                this.payments.set(new Map(page.data.map((payment) => [payment.id, payment])));
            }
        } catch {
            this.paymentsLoaded = false;
        }
    }
}
