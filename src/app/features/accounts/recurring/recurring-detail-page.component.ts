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
    DatePipe,
    EmptyStateComponent,
    ErrorStateComponent,
    HeaderContext,
    modalLink,
    MoneyPipe,
    NOW,
    onModalOutcome,
    TIME_ZONE,
    todayCivil,
    MovementsPagerComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { injectPersonalCategories } from "@app/core/categories";
import { OccurrenceListComponent } from "./occurrence-list.component";
import { RecurringApi } from "./recurring-api.service";
import {
    accountMap,
    applyStatusFilter,
    describeSchedule,
    detailWindow,
    nameOfAccount,
    PAGE_SIZE,
    type OccurrencePage,
    type RecurringPayment,
    type StatusFilter,
} from "./recurring-model";
import { clampPage, isPaymentId, parseRecurringParams, serializeRecurringParams } from "./recurring-params";
import { RecurringPayments } from "./recurring-payments.service";
import { RecurringSkeletonComponent } from "./recurring-skeleton.component";
import { RECURRING_TEXTS } from "./recurring-texts";
import { chipClasses, confirmModalLink, dueChip } from "./recurring-view";

const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
    { value: "todos", label: RECURRING_TEXTS.statusAll },
    { value: "pendientes", label: RECURRING_TEXTS.statusPending },
    { value: "confirmados", label: RECURRING_TEXTS.statusDone },
];

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const BACK = `inline-flex min-h-11 items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant transition-colors duration-state-change hover:text-primary ${FOCUS}`;
const CONFIRM = `inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const OUTLINE = `inline-flex min-h-11 items-center justify-center rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg transition-colors duration-state-change active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const PHONE_CONFIRM = `col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const PHONE_EDIT = `inline-flex min-h-11 items-center justify-center rounded-md bg-surface-container px-3 text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-high active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const PHONE_REMOVE = `inline-flex min-h-11 items-center justify-center rounded-md bg-error-container px-3 text-label-lg text-on-error-container transition-opacity duration-state-change hover:opacity-90 active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const LABEL = "font-label text-label-md text-on-surface-variant";

@Component({
    selector: "zx-recurring-detail-page",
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
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el max-w-6xl que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-5 md:gap-gutter-lg">
            @if (notFound()) {
                <zx-empty-state icon="search_off" [title]="texts.notFoundTitle" [message]="texts.notFoundMessage">
                    <a [class]="outline + ' text-on-surface'" routerLink="/pagos-recurrentes">{{ texts.backToList }}</a>
                </zx-empty-state>
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="reload()" />
            } @else if (payment(); as current) {
                @if (!phone()) {
                    <div class="zx-item-in">
                        <a [class]="back" routerLink="/pagos-recurrentes" data-testid="back-to-list">
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                            <span>{{ texts.backToList }}</span>
                        </a>
                    </div>
                    <section
                        class="zx-item-in flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                        [style.--zx-index]="1"
                        [attr.aria-label]="texts.dataRegion"
                    >
                        <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-start sm:justify-between">
                            <div class="flex flex-col gap-gutter-xs">
                                <span
                                    class="font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                                    >{{ texts.detailKicker(category()) }}</span
                                >
                                <h1 class="font-headline text-headline-lg text-on-surface text-balance">
                                    {{ current.name }}
                                </h1>
                                <p class="m-0 font-body text-body-md text-on-surface-variant tabular-nums">
                                    {{ schedule() }}
                                </p>
                            </div>
                            @if (canWrite()) {
                                <div class="flex flex-wrap items-center gap-gutter-sm">
                                    <a
                                        [class]="confirm"
                                        [routerLink]="confirmLink()"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                        data-testid="confirm-next"
                                        >{{ texts.confirmNext }}</a
                                    >
                                    <a
                                        [class]="outline + ' text-on-surface hover:bg-surface-container'"
                                        [routerLink]="editLink()"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                        data-testid="edit-payment"
                                        >{{ texts.edit }}</a
                                    >
                                    <button
                                        type="button"
                                        [class]="outline + ' text-error hover:bg-error-container/40'"
                                        [attr.aria-busy]="removing() ? 'true' : null"
                                        data-testid="remove-payment"
                                        (click)="remove(current)"
                                    >
                                        {{ texts.remove }}
                                    </button>
                                </div>
                            }
                        </div>
                        <dl
                            class="m-0 grid grid-cols-1 gap-gutter-md border-t border-outline-variant pt-gutter-md sm:grid-cols-2 lg:grid-cols-3"
                        >
                            <div class="flex flex-col gap-gutter-xs">
                                <dt [class]="label">{{ texts.amount }}</dt>
                                <dd class="m-0 font-mono text-title-lg tabular-nums text-on-surface">
                                    {{ current.amountInCents | zxMoney }}
                                </dd>
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                <dt [class]="label">{{ texts.nextDue }}</dt>
                                <dd class="m-0 flex flex-wrap items-center gap-gutter-sm">
                                    <span class="font-mono text-body-md tabular-nums text-on-surface">{{
                                        current.nextDueDate | zxDate: "medium"
                                    }}</span>
                                    @if (due(); as when) {
                                        <span [class]="when.classes">{{ when.text }}</span>
                                    }
                                </dd>
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                <dt [class]="label">{{ texts.chargeAccount }}</dt>
                                <dd class="m-0 font-body text-body-md text-on-surface">{{ accountName() }}</dd>
                            </div>
                            @if (category(); as name) {
                                <div class="flex flex-col gap-gutter-xs">
                                    <dt [class]="label">{{ texts.category }}</dt>
                                    <dd class="m-0 font-body text-body-md text-on-surface">{{ name }}</dd>
                                </div>
                            }
                            <div class="flex flex-col gap-gutter-xs">
                                <dt [class]="label">{{ texts.startDate }}</dt>
                                <dd class="m-0 font-mono text-body-md tabular-nums text-on-surface">
                                    {{ current.startDate | zxDate: "medium" }}
                                </dd>
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                <dt [class]="label">{{ texts.processing }}</dt>
                                <dd class="m-0 font-body text-body-md tabular-nums text-on-surface">
                                    {{ processing() }}
                                </dd>
                            </div>
                        </dl>
                    </section>
                } @else {
                    <section
                        class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-5 shadow-sm"
                        [attr.aria-label]="texts.dataRegion"
                    >
                        <div class="flex items-start justify-between gap-3">
                            <div>
                                <p class="m-0 text-label-md uppercase tracking-wider text-on-surface-variant">
                                    {{ texts.detailKicker(category()) }}
                                </p>
                                <h1 class="m-0 mt-1 font-headline text-display-lg-mobile text-on-surface">
                                    {{ current.name }}
                                </h1>
                                <p class="m-0 text-body-md text-on-surface-variant">{{ schedule() }}</p>
                            </div>
                            @if (due(); as when) {
                                <span [class]="when.classes">{{ when.text }}</span>
                            }
                        </div>
                        <div class="flex items-baseline justify-between border-t border-outline-variant pt-2">
                            <span class="text-body-md text-on-surface-variant">{{ texts.amount }}</span>
                            <span
                                class="whitespace-nowrap font-mono text-display-lg-mobile tabular-nums text-on-surface"
                                >{{ current.amountInCents | zxMoney }}</span
                            >
                        </div>
                        @if (canWrite()) {
                            <div class="grid grid-cols-2 gap-2.5">
                                <a
                                    [class]="phoneConfirm"
                                    [routerLink]="confirmLink()"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="confirm-next"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                        >check_circle</span
                                    >
                                    <span>{{ texts.confirmNext }}</span>
                                </a>
                                <a
                                    [class]="phoneEdit"
                                    [routerLink]="editLink()"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="edit-payment"
                                    >{{ texts.edit }}</a
                                >
                                <button
                                    type="button"
                                    [class]="phoneRemove"
                                    [attr.aria-busy]="removing() ? 'true' : null"
                                    data-testid="remove-payment"
                                    (click)="remove(current)"
                                >
                                    {{ texts.remove }}
                                </button>
                            </div>
                        }
                    </section>
                    <section
                        class="zx-item-in flex flex-col gap-3 rounded-lg border border-outline-variant bg-surface p-4"
                        [style.--zx-index]="1"
                    >
                        <h2 class="m-0 font-headline text-title-lg text-on-surface">{{ texts.settingsTitle }}</h2>
                        <dl class="m-0 grid grid-cols-2 gap-3 text-body-md">
                            <div class="rounded-md bg-surface-container-low p-3">
                                <dt class="text-label-md text-on-surface-variant">{{ texts.nextDue }}</dt>
                                <dd class="m-0 mt-0.5 font-semibold text-on-surface">
                                    {{ current.nextDueDate | zxDate: "medium" }}
                                    @if (due(); as when) {
                                        <span class="font-normal text-secondary">({{ when.text }})</span>
                                    }
                                </dd>
                            </div>
                            <div class="rounded-md bg-surface-container-low p-3">
                                <dt class="text-label-md text-on-surface-variant">{{ texts.chargeAccount }}</dt>
                                <dd class="m-0 mt-0.5 font-semibold text-on-surface">{{ accountName() }}</dd>
                            </div>
                            @if (category(); as name) {
                                <div class="rounded-md bg-surface-container-low p-3">
                                    <dt class="text-label-md text-on-surface-variant">{{ texts.category }}</dt>
                                    <dd class="m-0 mt-0.5 font-semibold text-on-surface">{{ name }}</dd>
                                </div>
                            }
                            <div class="rounded-md bg-surface-container-low p-3">
                                <dt class="text-label-md text-on-surface-variant">{{ texts.startDate }}</dt>
                                <dd class="m-0 mt-0.5 font-semibold text-on-surface">
                                    {{ current.startDate | zxDate: "medium" }}
                                </dd>
                            </div>
                            <div class="col-span-2 rounded-md bg-surface-container-low p-3">
                                <dt class="text-label-md text-on-surface-variant">{{ texts.processing }}</dt>
                                <dd class="m-0 mt-0.5 font-semibold text-on-surface">{{ processing() }}</dd>
                            </div>
                        </dl>
                    </section>
                }

                <section
                    class="zx-item-in flex flex-col gap-3 md:gap-gutter-md"
                    [style.--zx-index]="2"
                    aria-labelledby="recurring-occurrences-title"
                >
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                        <h2
                            #heading
                            id="recurring-occurrences-title"
                            tabindex="-1"
                            class="m-0 font-headline text-title-lg text-on-surface focus:outline-none md:text-headline-md"
                        >
                            {{ texts.occurrencesTitle }}
                        </h2>
                        <div
                            class="flex flex-wrap items-center gap-gutter-sm max-md:flex-nowrap max-md:gap-2 max-md:overflow-x-auto max-md:pb-1 no-scrollbar"
                            role="group"
                            [attr.aria-label]="texts.statusLabel"
                        >
                            @for (option of statusOptions; track option.value) {
                                <button
                                    type="button"
                                    [class]="chip(option.value === params().status)"
                                    [attr.aria-pressed]="option.value === params().status ? 'true' : 'false'"
                                    [attr.data-testid]="'status-' + option.value"
                                    (click)="setStatus(option.value)"
                                >
                                    {{ option.label }}
                                </button>
                            }
                        </div>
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
                                    />
                                }
                            }
                        } @else {
                            <zx-recurring-skeleton kind="detail" />
                        }
                    </div>
                    @if (occurrences(); as page) {
                        @if (page.totalPages > 1) {
                            <div class="flex justify-end">
                                <zx-movements-pager
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    [busy]="loadingOccurrences()"
                                    (pageChange)="goToPage($event)"
                                />
                            </div>
                        }
                    }
                </section>
            } @else {
                <zx-recurring-skeleton kind="page" />
            }
        </div>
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

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly statusOptions = STATUS_OPTIONS;
    protected readonly back = BACK;
    protected readonly confirm = CONFIRM;
    protected readonly outline = OUTLINE;
    protected readonly phoneConfirm = PHONE_CONFIRM;
    protected readonly phoneEdit = PHONE_EDIT;
    protected readonly phoneRemove = PHONE_REMOVE;
    protected readonly label = LABEL;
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
    private readonly categories = injectPersonalCategories("open");
    protected readonly category = computed(() => {
        const category = this.payment()?.category ?? null;
        return category === null ? RECURRING_TEXTS.noCategory : this.categories.nameOf(category);
    });
    protected readonly processing = computed(() => {
        const days = this.payment()?.processingDays ?? 0;
        return days === 0 ? RECURRING_TEXTS.processingNone : RECURRING_TEXTS.processingDelay(days);
    });
    protected readonly due = computed(() => {
        const current = this.payment();
        return current === null ? null : dueChip(current.nextDueDate, this.today(), this.phone(), "detail");
    });
    protected readonly confirmLink = computed(() =>
        confirmModalLink(this.payment()?.id ?? "", this.payment()?.nextDueDate ?? ""),
    );
    protected readonly editLink = computed(() => modalLink("pago-recurrente", this.payment()?.id ?? "", "editar"));
    protected readonly visible = computed(() => {
        const status = this.params().status;
        const items = applyStatusFilter(this.occurrences()?.data ?? [], status);
        return status === "confirmados" ? items.reverse() : items;
    });
    protected readonly shownKey = computed(
        () => `${this.id() ?? ""}|${this.params().status}|${String(this.occurrences()?.page ?? 0)}`,
    );

    constructor() {
        const headerContext = inject(HeaderContext);
        effect((onCleanup) => {
            const current = this.payment();
            if (current !== null) {
                const canWrite = this.canWrite();
                onCleanup(
                    headerContext.connect({
                        title: current.name,
                        backLabel: RECURRING_TEXTS.backToList,
                        backLink: "/pagos-recurrentes",
                        ...(canWrite
                            ? {
                                  action: {
                                      label: RECURRING_TEXTS.confirm,
                                      link: confirmModalLink(current.id, current.nextDueDate),
                                  },
                              }
                            : {}),
                    }),
                );
            }
        });
        effect(() => {
            const id = this.id();
            this.reloads();
            if (isPaymentId(id)) {
                untracked(() => void this.load(id));
            }
        });
        onModalOutcome(["recurring-saved", "recurring-confirmed", "movement-removed"], () => {
            this.reload();
            this.occurrenceReloads.update((value) => value + 1);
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

    protected chip(selected: boolean): string {
        return chipClasses(selected, this.phone());
    }

    protected setStatus(status: StatusFilter): void {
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
