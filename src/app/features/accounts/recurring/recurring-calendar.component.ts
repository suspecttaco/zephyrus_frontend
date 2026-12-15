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
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    NOW,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
    todayCivil,
    type ChipOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { monthLabel } from "../dashboard/dashboard-model";
import { OccurrenceListComponent } from "./occurrence-list.component";
import { RecurringApi } from "./recurring-api.service";
import {
    applyStatusFilter,
    currentMonth,
    monthWindow,
    OCCURRENCES_LIMIT,
    PAGE_SIZE,
    shiftMonth,
    type OccurrencePage,
    type RecurringPayment,
    type StatusFilter,
} from "./recurring-model";
import { clampPage } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

const STATUS_OPTIONS: ChipOption[] = [
    { value: "todos", label: RECURRING_TEXTS.statusAll },
    { value: "pendientes", label: RECURRING_TEXTS.statusPending },
    { value: "confirmados", label: RECURRING_TEXTS.statusDone },
];

const NAV_BUTTON =
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-gutter-xs rounded border border-outline-variant bg-surface px-gutter-sm font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant aria-disabled:active:scale-100";

@Component({
    selector: "zx-recurring-calendar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        OccurrenceListComponent,
        PaginationComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
            <div class="flex items-center gap-gutter-sm" role="group" [attr.aria-label]="texts.monthNav">
                <button
                    type="button"
                    [class]="navClass"
                    [attr.aria-label]="texts.previousMonth"
                    [attr.aria-disabled]="previous() === null ? 'true' : null"
                    (click)="go(previous())"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_left</span>
                </button>
                @for (key of [month()]; track key) {
                    <h2
                        class="zx-content-in min-w-0 flex-1 text-center font-headline text-title-lg first-letter:uppercase text-on-surface sm:min-w-44"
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
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_right</span>
                </button>
                <button type="button" [class]="navClass" (click)="today()">{{ texts.thisMonth }}</button>
            </div>
            <zx-chip-group
                [label]="texts.statusLabel"
                [options]="statusOptions"
                [value]="status()"
                (valueChange)="statusChange.emit(toStatus($event))"
            />
        </div>
        @if (previous() === null || next() === null) {
            <p class="font-label text-label-md text-on-surface-variant" data-testid="month-limit">
                {{ previous() === null ? texts.monthLimitPast : texts.monthLimitFuture }}
            </p>
        }

        @if (error() !== null) {
            <zx-error-state [error]="error()" (retry)="reload()" />
        } @else if (data(); as page) {
            @if (page.data.length === 0) {
                <zx-empty-state
                    icon="event_available"
                    [title]="texts.calendarEmptyTitle"
                    [message]="texts.calendarEmptyMessage"
                />
            } @else {
                <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                    {{ texts.monthCount(page.total) }}
                    @if (visible().length < page.data.length) {
                        · {{ texts.showingOf(visible().length, page.data.length) }}
                    }
                </p>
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
                            origin="calendario"
                            (refresh)="reload()"
                        />
                    }
                }
                @if (page.totalPages > 1) {
                    <zx-pagination
                        [page]="page.page"
                        [totalPages]="page.totalPages"
                        [busy]="loading()"
                        [label]="texts.paginationLabel"
                        (pageChange)="pageChange.emit($event)"
                    />
                }
            }
        } @else {
            <zx-skeleton kind="list" [rows]="3" />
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

    readonly active = input(false);
    readonly monthParam = input("");
    readonly status = input<StatusFilter>("todos");
    readonly page = input(1);
    readonly accounts = input<ReadonlyMap<string, Account> | null>(null);
    readonly canWrite = input(false);
    readonly monthChange = output<string>();
    readonly statusChange = output<StatusFilter>();
    readonly pageChange = output<number>();

    protected readonly texts = RECURRING_TEXTS;
    protected readonly navClass = NAV_BUTTON;
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly data = signal<OccurrencePage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly payments = signal<ReadonlyMap<string, RecurringPayment> | null>(null);
    private readonly reloads = signal(0);

    protected readonly todayDate = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly month = computed(() => this.monthParam() || currentMonth(this.todayDate()));
    protected readonly title = computed(() => monthLabel(this.month()));
    protected readonly previous = computed(() => shiftMonth(this.month(), -1, this.todayDate()));
    protected readonly next = computed(() => shiftMonth(this.month(), 1, this.todayDate()));
    protected readonly visible = computed(() => applyStatusFilter(this.data()?.data ?? [], this.status()));
    protected readonly shownKey = computed(() => `${this.month()}|${this.status()}|${String(this.data()?.page ?? 0)}`);

    constructor() {
        effect(() => {
            const active = this.active();
            const month = this.month();
            const page = this.page();
            this.reloads();
            if (active) {
                untracked(() => void this.load(month, page));
            }
        });
        effect(() => {
            this.reloads();
            if (this.active() && !this.paymentsLoaded) {
                this.paymentsLoaded = true;
                untracked(() => void this.loadPayments());
            }
        });
    }

    protected toStatus(value: string): StatusFilter {
        return value === "pendientes" || value === "confirmados" ? value : "todos";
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

    private async load(month: string, page: number): Promise<void> {
        const current = ++this.attempt;
        const { from, to } = monthWindow(month);
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(this.api.occurrences({ from, to, page, limit: PAGE_SIZE }));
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
