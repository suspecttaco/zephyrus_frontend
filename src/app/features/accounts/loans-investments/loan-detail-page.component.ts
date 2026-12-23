import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
    ElementRef,
} from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, isUuid, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    formatDate,
    leavePane,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
    SkeletonComponent,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
    formatMoney,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { contextFor, roleStateOf } from "./group-context";
import type { LiOutcome } from "./li-outcome";
import { LiquidateActionComponent } from "./liquidate-action.component";
import { LoanDetailState } from "./loan-detail-state.service";
import { LoanPaymentsComponent } from "./loan-payments.component";
import { LoanStatusComponent } from "./loan-status.component";
import { LoansApi } from "./loans-api.service";
import { LoanMutations } from "./loans-mutations.service";
import {
    explainAbonoConflict,
    explainLiquidateConflict,
    loanActions,
    progressOf,
    type Loan,
    type LoanPaymentResult,
} from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { PayPanelComponent } from "./pay-panel.component";
import { personOf } from "./person";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0";
const REFRESH =
    "inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs self-start whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:self-center";
const CARD = "flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg";

interface Notice {
    variant: "error" | "warning";
    text: string;
    review: boolean;
}

type Busy = "pay" | "liquidate";

@Component({
    selector: "zx-loan-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        AvatarComponent,
        ErrorStateComponent,
        LiquidateActionComponent,
        LoanPaymentsComponent,
        LoanStatusComponent,
        MoneyPipe,
        PayPanelComponent,
        ProgressBarComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <a [class]="backClasses" routerLink="/prestamos">
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                {{ shared.backToLoans }}
            </a>

            @if (invalidId) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/prestamos">{{ texts.goToList }}</a>
                </zx-error-state>
            } @else if (forbidden()) {
                <zx-error-state
                    icon="lock"
                    [title]="texts.noAccessTitle"
                    [message]="texts.noAccessMessage"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/prestamos">{{ texts.goToList }}</a>
                </zx-error-state>
            } @else if (state.loan.state().status === "error") {
                <zx-error-state [error]="state.loan.state().error" (retry)="state.reloadLoan()" />
            } @else if (loan(); as data) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        @if (kicker(); as text) {
                            <span
                                class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="loan-kicker"
                                >{{ text }}</span
                            >
                        }
                        <h1
                            class="font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                        >
                            {{ pairText() }}
                        </h1>
                        <p
                            class="m-0 font-body text-body-md text-pretty text-on-surface-variant [overflow-wrap:anywhere]"
                        >
                            {{ data.description }}
                        </p>
                    </div>
                    <button
                        type="button"
                        data-testid="refresh"
                        [class]="refreshClasses"
                        [attr.aria-busy]="state.busy() ? 'true' : null"
                        (click)="state.reloadAll()"
                    >
                        <span
                            class="material-symbols-outlined text-[18px]"
                            [class.animate-spin]="state.busy()"
                            [class.motion-reduce:animate-none]="state.busy()"
                            aria-hidden="true"
                            >refresh</span
                        >
                        <span>{{ shared.refresh }}</span>
                    </button>
                </section>

                <section
                    [class]="cardClasses + ' zx-item-in'"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.progressLabel"
                >
                    <div class="flex flex-wrap items-start justify-between gap-gutter-md">
                        <span class="flex items-center gap-gutter-md">
                            <span class="flex shrink-0 items-center -space-x-2" aria-hidden="true">
                                @for (person of people(); track $index) {
                                    <zx-avatar
                                        size="row"
                                        [class]="person.known ? '' : 'border border-outline-variant'"
                                        [name]="person.known ? person.name : null"
                                        [tone]="person.known ? 'primary' : 'muted'"
                                    />
                                }
                            </span>
                            <zx-loan-status [status]="data.status" />
                        </span>
                        <span class="flex flex-col items-start gap-gutter-xs sm:items-end">
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.remaining }}</span>
                            <span
                                class="font-mono text-headline-md tabular-nums text-on-surface [overflow-wrap:anywhere]"
                                data-testid="detail-remaining"
                                [zxValueFlash]="data.remainingInCents"
                                >{{ data.remainingInCents | zxMoney }}</span
                            >
                        </span>
                    </div>
                    <div class="flex flex-col gap-1">
                        <zx-progress-bar
                            [slim]="true"
                            [label]="texts.progressLabel"
                            [value]="progress().percent"
                            [valueText]="paidText()"
                        />
                        <span
                            class="font-label text-label-sm text-on-surface-variant tabular-nums"
                            data-testid="detail-paid"
                            >{{ paidText() }}</span
                        >
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.initial }}</span>
                        <span
                            class="font-mono text-title-md font-medium tabular-nums text-on-surface"
                            data-testid="detail-initial"
                            [zxValueFlash]="data.amountInCents"
                            >{{ data.amountInCents | zxMoney }}</span
                        >
                    </div>
                    <div class="flex flex-col gap-gutter-xs font-label text-label-md text-on-surface-variant">
                        <p class="m-0" data-testid="created-on">{{ texts.createdOn(dateOf(data.date)) }}</p>
                        @if (data.settledAt; as settled) {
                            <p class="m-0" data-testid="settled-on">{{ texts.settledOn(dateOf(settled)) }}</p>
                        }
                        @if (data.settledBy; as by) {
                            <p class="m-0" data-testid="settled-by">{{ texts.settledBy(nameOf(by)) }}</p>
                        }
                    </div>
                </section>

                @if (showActions()) {
                    <section [class]="cardClasses + ' zx-item-in'" aria-labelledby="loan-actions-heading">
                        <h2 id="loan-actions-heading" class="font-headline text-title-lg text-on-surface">
                            {{ texts.actionsTitle }}
                        </h2>
                        @if (roleState() === "failed") {
                            <zx-error-state
                                [compact]="true"
                                [title]="frame.rosterError"
                                [message]="unknown.review"
                                (retry)="retryRoster()"
                                data-testid="roster-error"
                            />
                        }
                        @if (hintText(); as hint) {
                            <p class="m-0 text-body-md text-on-surface-variant" data-testid="action-hint">{{ hint }}</p>
                        }
                        @if (actions().pay || actions().liquidate) {
                            <div
                                class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap"
                                role="group"
                                [attr.aria-label]="texts.actionsTitle"
                            >
                                @if (actions().pay) {
                                    <button
                                        #openPay
                                        zxButton
                                        type="button"
                                        data-testid="open-pay"
                                        [attr.aria-expanded]="payOpen()"
                                        [loading]="busy() === 'pay'"
                                        [loadingLabel]="shared.working"
                                        [blocked]="busy() === 'liquidate'"
                                        (click)="togglePay()"
                                    >
                                        {{ texts.registerPayment }}
                                    </button>
                                }
                                @if (actions().liquidate) {
                                    <zx-liquidate-action
                                        [loan]="data"
                                        [busy]="busy() === 'liquidate'"
                                        (confirmed)="liquidate()"
                                    />
                                }
                            </div>
                            <zx-pay-panel
                                [loan]="data"
                                [open]="payOpen()"
                                [busy]="busy() === 'pay'"
                                (pay)="pay($event)"
                                (closed)="closePay()"
                            />
                        }
                    </section>
                }

                <div class="grid empty:hidden" aria-live="polite" data-testid="notice-region">
                    @if (notice(); as current) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col gap-gutter-sm">
                                <zx-alert [variant]="current.variant" data-testid="notice">{{ current.text }}</zx-alert>
                                @if (current.review) {
                                    <button
                                        type="button"
                                        class="w-fit"
                                        [class]="secondaryClasses"
                                        data-testid="review"
                                        (click)="review()"
                                    >
                                        {{ unknown.review }}
                                    </button>
                                }
                            </div>
                        </div>
                    }
                </div>

                <zx-loan-payments
                    [state]="state.payments.state()"
                    (retry)="state.reloadPayments()"
                    (pageChange)="state.reloadPayments($event)"
                />
            } @else {
                <zx-skeleton kind="card" [rows]="4" />
            }
        </div>
    `,
})
export class LoanDetailPageComponent {
    private readonly api = inject(LoansApi);
    private readonly mutations = inject(LoanMutations);
    private readonly auth = inject(AuthService);
    private readonly active = inject(ActiveGroup);
    private readonly directory = inject(MemberDirectory);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly loanId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private readonly openButton = viewChild<unknown, ElementRef<HTMLButtonElement>>("openPay", { read: ElementRef });

    protected readonly state = inject(LoanDetailState);
    protected readonly texts = LI_TEXTS.loanDetail;
    protected readonly shared = LI_TEXTS;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly refreshClasses = REFRESH;
    protected readonly cardClasses = CARD;
    protected readonly invalidId = !isUuid(this.loanId);
    protected readonly payOpen = signal(false);
    protected readonly busy = signal<Busy | null>(null);
    protected readonly notice = signal<Notice | null>(null);

    protected readonly loan = computed(() => this.state.loan.state().data);
    protected readonly forbidden = computed(() => {
        const { status, error } = this.state.loan.state();
        return status === "error" && error instanceof ApiError && error.status === 403;
    });
    private readonly groupId = computed(() => this.loan()?.groupId ?? null);
    private readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.groupId()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.groupId()));
    protected readonly actions = computed(() => {
        const current = this.loan();
        return current === null ? { pay: false, liquidate: false, hint: null } : loanActions(current, this.ctx());
    });
    protected readonly hintText = computed(() => {
        const hint = this.actions().hint;
        if (hint === null) {
            return null;
        }
        const role = this.auth.role();
        const decided =
            hint === "paid" || this.roleState() === "ready" || role === "HOUSEHOLD_ADMIN" || role === "READER";
        return decided ? this.texts.hints[hint] : null;
    });
    protected readonly showActions = computed(
        () =>
            this.actions().pay || this.actions().liquidate || this.hintText() !== null || this.roleState() === "failed",
    );
    protected readonly progress = computed(() => {
        const current = this.loan();
        return progressOf(current ?? { amountInCents: 0, remainingInCents: 0 });
    });
    protected readonly paidText = computed(() =>
        this.texts.paidOf(formatMoney(this.progress().paid), formatMoney(this.progress().total)),
    );
    protected readonly kicker = computed(() => {
        const name = this.active.groups()?.find((group) => group.id === this.groupId())?.name;
        return name === undefined ? null : LI_TEXTS.loans.kicker(name);
    });
    protected readonly people = computed(() => {
        const current = this.loan();
        return current === null
            ? []
            : [current.lenderId, current.borrowerId].map((id) => personOf(id, this.me(), this.directory));
    });
    protected readonly pairText = computed(() => {
        const current = this.loan();
        return current === null
            ? ""
            : LI_TEXTS.loans.pair(this.nameOf(current.lenderId), this.nameOf(current.borrowerId));
    });

    constructor() {
        if (!this.invalidId) {
            this.state.open(this.loanId, 1);
        }
        effect(() => {
            const id = this.groupId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
        effect(() => {
            if (!this.actions().pay && this.payOpen()) {
                untracked(() => {
                    this.payOpen.set(false);
                });
            }
        });
    }

    protected nameOf(userId: string): string {
        return personOf(userId, this.me(), this.directory).name;
    }

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected retryRoster(): void {
        const id = this.groupId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected togglePay(): void {
        this.payOpen.update((value) => !value);
    }

    protected closePay(): void {
        this.payOpen.set(false);
        afterNextRender(
            () => {
                this.openButton()?.nativeElement.focus();
            },
            { injector: this.injector },
        );
    }

    protected review(): void {
        this.notice.set(null);
        this.state.reloadLoan();
        this.state.reloadPayments(1);
    }

    protected async pay(amountInCents: number): Promise<void> {
        const current = this.loan();
        if (current === null || this.busy() !== null) {
            return;
        }
        this.notice.set(null);
        this.busy.set("pay");
        try {
            const outcome = await this.mutations.pay(current.id, amountInCents);
            if (outcome.kind === "ok") {
                this.afterPaid(outcome.value);
                return;
            }
            await this.fail(outcome, current, amountInCents);
        } finally {
            this.busy.set(null);
        }
    }

    protected async liquidate(): Promise<void> {
        const current = this.loan();
        if (current === null || this.busy() !== null) {
            return;
        }
        this.notice.set(null);
        this.busy.set("liquidate");
        try {
            const outcome = await this.mutations.liquidate(current.id);
            if (outcome.kind === "ok") {
                this.toasts.show({ variant: "success", message: this.texts.liquidated });
                this.state.loan.update(() => outcome.value);
                this.state.reloadLoan();
                this.state.reloadPayments(1);
                return;
            }
            await this.fail(outcome, current, null);
        } finally {
            this.busy.set(null);
        }
    }

    private afterPaid(result: LoanPaymentResult): void {
        this.toasts.show({
            variant: "success",
            message: result.loanStatus === "PAID" ? this.texts.fullyPaid : this.texts.paid,
        });
        this.payOpen.set(false);
        this.state.loan.update((loan) => ({
            ...loan,
            remainingInCents: result.remainingInCents,
            status: result.loanStatus,
        }));
        this.state.reloadLoan();
        this.state.reloadPayments(1);
    }

    private async fail(
        outcome: Exclude<LiOutcome<unknown>, { kind: "ok" }>,
        before: Loan,
        sent: number | null,
    ): Promise<void> {
        switch (outcome.kind) {
            case "forbidden":
                this.notice.set({ variant: "error", text: this.texts.forbidden, review: false });
                this.directory.invalidateRoster(before.groupId);
                this.directory.requestRosters([before.groupId]);
                this.state.reloadLoan();
                return;
            case "conflict": {
                const after = await firstValueFrom(this.api.get(before.id)).catch(() => null);
                const text = sent === null ? explainLiquidateConflict(after) : explainAbonoConflict(after, sent);
                this.notice.set({ variant: "error", text, review: false });
                if (after !== null) {
                    this.state.loan.update(() => after);
                }
                this.state.reloadPayments(1);
                return;
            }
            case "validation":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error), review: false });
                return;
            case "unknown":
                this.notice.set({
                    variant: "warning",
                    text: LI_TEXTS.unknown.message(LI_TEXTS.unknown.payments),
                    review: true,
                });
                return;
            default:
                this.notice.set({
                    variant: "error",
                    text: sent === null ? this.texts.liquidation.generic : this.texts.abono.generic,
                    review: false,
                });
        }
    }
}
