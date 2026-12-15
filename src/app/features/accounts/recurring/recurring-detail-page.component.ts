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
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    BadgeComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ChipGroupComponent,
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
    NOW,
    PageHeaderComponent,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
    todayCivil,
    type BadgeTone,
    type ChipOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { CATEGORY_LABELS } from "../movements/movement-model";
import { OccurrenceListComponent } from "./occurrence-list.component";
import { RecurringApi } from "./recurring-api.service";
import {
    accountMap,
    applyStatusFilter,
    describeSchedule,
    detailWindow,
    dueView,
    nameOfAccount,
    PAGE_SIZE,
    type OccurrencePage,
    type RecurringPayment,
    type StatusFilter,
} from "./recurring-model";
import { clampPage, isPaymentId, parseRecurringParams, serializeRecurringParams } from "./recurring-params";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";

const STATUS_OPTIONS: ChipOption[] = [
    { value: "todos", label: RECURRING_TEXTS.statusAll },
    { value: "pendientes", label: RECURRING_TEXTS.statusPending },
    { value: "confirmados", label: RECURRING_TEXTS.statusDone },
];

@Component({
    selector: "zx-recurring-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        ButtonComponent,
        CardDirective,
        ChipGroupComponent,
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        OccurrenceListComponent,
        PageHeaderComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex w-full flex-col gap-gutter-lg" },
    template: `
        @if (notFound()) {
            <zx-empty-state icon="search_off" [title]="texts.notFoundTitle" [message]="texts.notFoundMessage">
                <a [class]="secondaryClasses" routerLink="/pagos-recurrentes">{{ texts.backToList }}</a>
            </zx-empty-state>
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="reload()" />
        } @else if (payment(); as current) {
            <zx-page-header [title]="current.name" [subtitle]="schedule()">
                @if (canWrite()) {
                    <ng-container ngProjectAs="[zxPageActions]">
                        <a
                            [class]="primaryClasses"
                            [routerLink]="['/pagos-recurrentes', current.id, 'confirmar']"
                            [queryParams]="{ ocurrencia: current.nextDueDate, origen: 'detalle' }"
                            >{{ texts.confirmNext }}</a
                        >
                        <a [class]="secondaryClasses" [routerLink]="['/pagos-recurrentes', current.id, 'editar']">{{
                            texts.edit
                        }}</a>
                        <button
                            zxButton
                            type="button"
                            variant="secondary"
                            [loading]="removing()"
                            [loadingLabel]="texts.removing"
                            (click)="remove(current)"
                        >
                            {{ texts.remove }}
                        </button>
                    </ng-container>
                }
            </zx-page-header>

            <section zxCard class="zx-content-in flex flex-col gap-gutter-md" [attr.aria-label]="texts.dataRegion">
                <dl class="m-0 grid gap-gutter-md sm:grid-cols-2">
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.amount }}</dt>
                        <dd class="m-0 font-mono text-mono-lg tabular-nums text-on-surface">
                            {{ current.amountInCents | zxMoney }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.nextDue }}</dt>
                        <dd class="m-0 flex flex-wrap items-center gap-gutter-xs text-body-md text-on-surface">
                            {{ current.nextDueDate | zxDate: "medium" }}
                            @if (due(); as when) {
                                <zx-badge [tone]="tones[when.tone]">{{ when.text }}</zx-badge>
                            }
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.chargeAccount }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">{{ accountName() }}</dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.category }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">{{ category() }}</dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.startDate }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">{{ current.startDate | zxDate: "medium" }}</dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.processing }}</dt>
                        <dd class="m-0 text-body-md text-on-surface">{{ processing() }}</dd>
                    </div>
                </dl>
            </section>

            <section class="flex flex-col gap-gutter-md" aria-labelledby="recurring-occurrences-title">
                <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                    <h2
                        #heading
                        id="recurring-occurrences-title"
                        tabindex="-1"
                        class="font-headline text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ texts.occurrencesTitle }}
                    </h2>
                    <zx-chip-group
                        [label]="texts.statusLabel"
                        [options]="statusOptions"
                        [value]="params().status"
                        (valueChange)="setStatus($event)"
                    />
                </div>
                <div
                    role="region"
                    aria-labelledby="recurring-occurrences-title"
                    [attr.aria-busy]="loadingOccurrences() ? 'true' : null"
                >
                    @if (occurrencesError() !== null) {
                        <zx-error-state [error]="occurrencesError()" (retry)="reloadOccurrences()" />
                    } @else if (occurrences(); as page) {
                        @if (visible().length === 0) {
                            <p
                                class="rounded bg-surface-container-low p-gutter-md text-body-md text-on-surface-variant"
                            >
                                {{ page.data.length === 0 ? texts.occurrencesEmpty : texts.calendarFilteredEmpty }}
                            </p>
                        } @else {
                            @for (key of [shownKey()]; track key) {
                                <zx-occurrence-list
                                    class="zx-content-in"
                                    [items]="visible()"
                                    [payments]="paymentMap()"
                                    [accounts]="accountLookup()"
                                    [canWrite]="canWrite()"
                                    [linked]="false"
                                    grouping="month"
                                    origin="detalle"
                                    (refresh)="reload()"
                                />
                            }
                        }
                    } @else {
                        <zx-skeleton kind="list" [rows]="3" />
                    }
                </div>
                @if (occurrences(); as page) {
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [busy]="loadingOccurrences()"
                            [label]="texts.paginationLabel"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            </section>
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class RecurringDetailPageComponent {
    private readonly api = inject(RecurringApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly payments = inject(RecurringPayments);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private attempt = 0;
    private occurrencesAttempt = 0;
    private focusOnArrival = false;

    protected readonly texts = RECURRING_TEXTS;
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tones: Record<"neutral" | "warning" | "error", BadgeTone> = {
        neutral: "neutral",
        warning: "warning",
        error: "error",
    };
    protected readonly payment = signal<RecurringPayment | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(false);
    protected readonly occurrences = signal<OccurrencePage | null>(null);
    protected readonly occurrencesError = signal<unknown>(null);
    protected readonly loadingOccurrences = signal(false);
    protected readonly removing = signal(false);
    private readonly reloads = signal(0);
    private readonly occurrenceReloads = signal(0);

    protected readonly id = computed(() => this.routeParams().get("id"));
    protected readonly notFound = computed(() => !isPaymentId(this.id()) || this.missing());
    protected readonly today = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly params = computed(() => parseRecurringParams(this.query(), this.today()));
    protected readonly page = computed(() => this.params().page);
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly accountLookup = computed(() => accountMap(this.accounts()));
    protected readonly paymentMap = computed(() => {
        const current = this.payment();
        return current === null ? null : new Map([[current.id, current]]);
    });
    protected readonly schedule = computed(() => {
        const current = this.payment();
        return current === null ? "" : describeSchedule(current);
    });
    protected readonly accountName = computed(() => {
        const current = this.payment();
        return current === null ? "" : nameOfAccount(this.accountLookup(), current.accountId);
    });
    protected readonly category = computed(() => {
        const category = this.payment()?.category ?? null;
        return category === null ? RECURRING_TEXTS.noCategory : CATEGORY_LABELS[category];
    });
    protected readonly processing = computed(() => {
        const days = this.payment()?.processingDays ?? 0;
        return days === 0 ? RECURRING_TEXTS.processingNone : RECURRING_TEXTS.processingDelay(days);
    });
    protected readonly due = computed(() => {
        const current = this.payment();
        return current === null ? null : dueView(current.nextDueDate, this.today());
    });
    protected readonly visible = computed(() => {
        const status = this.params().status;
        const items = applyStatusFilter(this.occurrences()?.data ?? [], status);
        return status === "confirmados" ? items.reverse() : items;
    });
    protected readonly shownKey = computed(
        () => `${this.id() ?? ""}|${this.params().status}|${String(this.occurrences()?.page ?? 0)}`,
    );

    constructor() {
        effect(() => {
            const id = this.id();
            this.reloads();
            if (isPaymentId(id)) {
                untracked(() => void this.load(id));
            }
        });
        effect(() => {
            const id = this.id();
            const page = this.page();
            this.occurrenceReloads();
            if (isPaymentId(id) && this.payment() !== null) {
                untracked(() => void this.loadOccurrences(id, page));
            }
        });
    }

    protected reload(): void {
        this.reloads.update((value) => value + 1);
    }

    protected reloadOccurrences(): void {
        this.occurrencesError.set(null);
        this.occurrences.set(null);
        this.occurrenceReloads.update((value) => value + 1);
    }

    protected setStatus(value: string): void {
        const status: StatusFilter = value === "pendientes" || value === "confirmados" ? value : "todos";
        void this.navigate({ ...this.params(), status });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    protected async remove(payment: RecurringPayment): Promise<void> {
        if (this.removing()) {
            return;
        }
        this.removing.set(true);
        try {
            const outcome = await this.payments.remove(payment);
            if (outcome.kind === "removed" || outcome.kind === "gone") {
                await this.router.navigate(["/pagos-recurrentes"], { replaceUrl: true });
            }
        } finally {
            this.removing.set(false);
        }
    }

    private navigate(params: ReturnType<typeof parseRecurringParams>): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeRecurringParams(params),
            queryParamsHandling: "merge",
        });
    }

    private async load(id: string): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.missing.set(false);
        const [payment, accounts] = await Promise.allSettled([
            firstValueFrom(this.api.get(id)),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (payment.status === "rejected") {
            this.payment.set(null);
            if (payment.reason instanceof ApiError && payment.reason.status === 404) {
                this.missing.set(true);
            } else {
                this.loadError.set(payment.reason);
            }
            return;
        }
        this.accounts.set(accounts.status === "fulfilled" ? accounts.value : null);
        this.payment.set(payment.value);
    }

    private async loadOccurrences(id: string, page: number): Promise<void> {
        const current = ++this.occurrencesAttempt;
        const { from, to } = detailWindow(this.today());
        this.loadingOccurrences.set(true);
        this.occurrencesError.set(null);
        try {
            const data = await firstValueFrom(
                this.api.occurrences({ from, to, paymentId: id, page, limit: PAGE_SIZE }),
            );
            if (current !== this.occurrencesAttempt) {
                return;
            }
            const target = clampPage(page, data.totalPages);
            if (target !== page) {
                await this.navigate({ ...this.params(), page: target });
                return;
            }
            this.occurrences.set(data);
            this.loadingOccurrences.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading()?.nativeElement.focus();
            }
        } catch (error) {
            if (current === this.occurrencesAttempt) {
                this.occurrences.set(null);
                this.occurrencesError.set(error);
                this.loadingOccurrences.set(false);
            }
        }
    }
}
