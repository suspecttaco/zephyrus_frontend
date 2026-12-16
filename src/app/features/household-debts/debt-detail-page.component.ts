import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, isUuid, MemberDirectory } from "@app/core/groups";
import {
    explainConflict,
    HouseholdDebtsApi,
    labelOf,
    snapshotOf,
    type DebtAction,
    type DebtCollectionPage,
    type HouseholdDebt,
} from "@app/core/household-debts";
import {
    AlertComponent,
    Block,
    buttonClasses,
    CardDirective,
    ConfirmDialogService,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    leavePane,
    MoneyPipe,
    NOW,
    PageHeaderComponent,
    ProgressBarComponent,
    SkeletonComponent,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { DebtActionsComponent, type ActionRequest } from "./debt-actions.component";
import { DebtCollectionsComponent } from "./debt-collections.component";
import { DebtMutations, type CollectOutcome, type TransitionOutcome } from "./debt-mutations.service";
import { DebtStatusComponent } from "./debt-status-badge.component";
import { contextFor } from "./debts-context";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf } from "./people";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

interface Notice {
    variant: "error" | "warning";
    text: string;
}

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Component({
    selector: "zx-debt-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        CardDirective,
        DebtActionsComponent,
        DebtCollectionsComponent,
        DebtStatusComponent,
        ErrorStateComponent,
        MoneyPipe,
        PageHeaderComponent,
        ProgressBarComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/deudas">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/deudas">{{ texts.goToList }}</a>
            </zx-error-state>
        } @else if (debtError() !== null) {
            <zx-error-state [error]="debtError()" (retry)="loadAll()" />
        } @else if (debt(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-xs">
                <zx-page-header [title]="texts.pair(debtor(), creditor())" [subtitle]="householdLine()" />
            </div>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 1"
                [attr.aria-label]="data.concept"
            >
                <div class="flex flex-wrap items-start justify-between gap-gutter-md">
                    <span class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-title text-title-lg text-on-surface [overflow-wrap:anywhere]"
                            data-testid="detail-concept"
                            >{{ data.concept }}</span
                        >
                        <zx-debt-status [status]="data.status" />
                    </span>
                    <span
                        class="font-mono text-headline-md tabular-nums text-on-surface"
                        data-testid="detail-amount"
                        [zxValueFlash]="data.amountInCents"
                        >{{ data.amountInCents | zxMoney }}</span
                    >
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <zx-progress-bar [label]="texts.progressLabel" [value]="percent()" />
                    <span class="flex flex-wrap items-center justify-between gap-gutter-sm font-label text-label-lg">
                        <span class="text-on-surface-variant" data-testid="detail-collected">{{
                            collectedText()
                        }}</span>
                        <span
                            class="font-mono tabular-nums text-on-surface"
                            data-testid="detail-pending"
                            [zxValueFlash]="data.remainingInCents"
                            >{{ texts.pending(pendingText()) }}</span
                        >
                    </span>
                </div>
                <div class="flex flex-col gap-gutter-xs font-label text-label-lg text-on-surface-variant">
                    <p class="m-0" data-testid="created-on">{{ texts.createdOn(dateOf(data.createdAt)) }}</p>
                    @if (data.settledAt; as settled) {
                        <p class="m-0" data-testid="settled-on">{{ texts.settledOn(dateOf(settled)) }}</p>
                    }
                    @if (data.cancelledAt; as cancelled) {
                        <p class="m-0" data-testid="cancelled-on">{{ texts.cancelledOn(dateOf(cancelled)) }}</p>
                    }
                </div>
                @if (data.notes; as notes) {
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.noteLabel }}</span>
                        <p class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]" data-testid="notes">
                            {{ notes }}
                        </p>
                    </div>
                }
                <a
                    class="inline-flex min-h-11 w-fit items-center gap-gutter-xs font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [routerLink]="['/gastos-grupo', data.expenseId]"
                    data-testid="view-expense"
                    >{{ texts.viewExpense }}</a
                >
            </section>

            <div class="grid empty:hidden">
                @if (data.dispute; as dispute) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            @if (dispute.resolution === "OPEN") {
                                <zx-alert variant="warning" icon="gavel" data-testid="dispute-block">
                                    <span class="block font-title text-title-md">{{ texts.disputeBlockTitle }}</span>
                                    <span class="block [overflow-wrap:anywhere]" data-testid="dispute-reason">{{
                                        dispute.reason
                                    }}</span>
                                    <span class="block" data-testid="dispute-opened">{{
                                        texts.disputeOpened(debtor(), dateOf(dispute.openedAt))
                                    }}</span>
                                </zx-alert>
                            } @else {
                                <zx-alert variant="info" icon="history" data-testid="previous-dispute">
                                    <span class="block font-title text-title-md" data-testid="previous-title">{{
                                        texts.previousDispute(previousLabel(dispute.resolution))
                                    }}</span>
                                    <span class="block [overflow-wrap:anywhere]" data-testid="previous-reason">{{
                                        texts.previousReason(dispute.reason)
                                    }}</span>
                                </zx-alert>
                            }
                        </div>
                    </div>
                }
            </div>

            <div class="grid empty:hidden" aria-live="polite">
                @if (notice(); as current) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert [variant]="current.variant" data-testid="notice">{{ current.text }}</zx-alert>
                        </div>
                    </div>
                }
            </div>

            <zx-debt-actions
                [debt]="data"
                [canWrite]="ctx().canWrite"
                [debtor]="debtor()"
                [creditor]="creditor()"
                [busy]="busy()"
                [closeToken]="closeToken()"
                (perform)="onPerform($event)"
            />

            <zx-debt-collections
                [state]="collectionsBlock.state()"
                [debt]="data"
                (retry)="loadCollections()"
                (pageChange)="goToCollectionsPage($event)"
            />
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class DebtDetailPageComponent {
    private readonly api = inject(HouseholdDebtsApi);
    private readonly mutations = inject(DebtMutations);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly active = inject(ActiveGroup);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly debtId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private debtAttempt = 0;
    private collectionsPage = 1;

    protected readonly texts = DEBT_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly collectionsBlock = new Block<DebtCollectionPage>();
    protected readonly debt = signal<HouseholdDebt | null>(null);
    protected readonly debtError = signal<unknown>(null);
    protected readonly busy = signal<DebtAction | null>(null);
    protected readonly notice = signal<Notice | null>(null);
    protected readonly closeToken = signal(0);
    protected readonly invalidId = !isUuid(this.debtId);

    protected readonly missing = computed(() => this.invalidId || isMissing(this.debtError()));
    private readonly groupId = computed(() => this.debt()?.groupId ?? null);
    private readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.groupId()));
    protected readonly debtor = computed(() => personOf(this.debt()?.debtorUserId ?? "", this.me(), this.directory));
    protected readonly creditor = computed(() =>
        personOf(this.debt()?.creditorUserId ?? "", this.me(), this.directory),
    );
    protected readonly householdLine = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? undefined : this.texts.household(name);
    });
    protected readonly percent = computed(() => {
        const current = this.debt();
        return current === null || current.amountInCents === 0
            ? 0
            : (current.collectedInCents / current.amountInCents) * 100;
    });
    protected readonly collectedText = computed(() => {
        const current = this.debt();
        return current === null
            ? ""
            : this.texts.collectedOf(formatMoney(current.collectedInCents), formatMoney(current.amountInCents));
    });
    protected readonly pendingText = computed(() => formatMoney(this.debt()?.remainingInCents ?? 0));

    private acting = false;

    constructor() {
        if (!this.invalidId) {
            this.loadAll();
        }
        effect(() => {
            const id = this.groupId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
    }

    protected loadAll(): void {
        this.notice.set(null);
        void this.fetchDebt();
        this.loadCollections();
    }

    protected loadCollections(): void {
        this.collectionsBlock.load(this.api.collections(this.debtId, this.collectionsPage));
    }

    protected goToCollectionsPage(page: number): void {
        this.collectionsPage = page;
        this.loadCollections();
    }

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected previousLabel(resolution: "WITHDRAWN" | "KEPT" | "OPEN"): string {
        return resolution === "OPEN" ? "" : this.texts.previousLabels[resolution];
    }

    protected leaveBackward(event: Parameters<typeof leavePane>[0]): void {
        leavePane(event, "backward");
    }

    protected async onPerform(request: ActionRequest): Promise<void> {
        const current = this.debt();
        if (current === null || this.acting) {
            return;
        }
        this.acting = true;
        try {
            if (!(await this.confirmed(request, current))) {
                return;
            }
            this.notice.set(null);
            this.busy.set(request.action);
            await this.handle(await this.send(request, current), request, current);
        } finally {
            this.busy.set(null);
            this.acting = false;
        }
    }

    private send(request: ActionRequest, current: HouseholdDebt) {
        switch (request.action) {
            case "collect":
                return this.mutations.collect(current.id, request.amountInCents);
            case "dispute":
                return this.mutations.dispute(current.id, request.reason);
            case "withdraw":
                return this.mutations.withdraw(current.id);
            case "cancel":
                return this.mutations.cancel(current.id);
            case "resolve":
                return this.mutations.resolve(current.id, request.resolution);
        }
    }

    private async confirmed(request: ActionRequest, current: HouseholdDebt): Promise<boolean> {
        const cancelling =
            request.action === "cancel" || (request.action === "resolve" && request.resolution === "CANCEL");
        if (!cancelling) {
            return true;
        }
        return this.confirm.confirm({
            title: this.texts.cancelTitle,
            message: this.texts.cancelMessage(current.concept, formatMoney(current.amountInCents), this.debtor()),
            confirmLabel: this.texts.cancelConfirm,
            cancelLabel: this.texts.confirmBack,
            destructive: true,
        });
    }

    private success(request: ActionRequest, debt: HouseholdDebt): string {
        switch (request.action) {
            case "collect":
                return debt.status === "SETTLED"
                    ? this.texts.done.settled
                    : this.texts.done.collected(formatMoney(debt.remainingInCents));
            case "dispute":
                return this.texts.done.disputed(this.creditor());
            case "withdraw":
                return this.texts.done.withdrawn;
            case "cancel":
                return this.texts.done.cancelled;
            case "resolve":
                return request.resolution === "KEEP" ? this.texts.done.kept : this.texts.done.cancelled;
        }
    }

    private async handle(
        outcome: CollectOutcome | TransitionOutcome,
        request: ActionRequest,
        before: HouseholdDebt,
    ): Promise<void> {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.success(request, outcome.debt) });
                this.debt.set(outcome.debt);
                this.closeToken.update((value) => value + 1);
                this.loadCollections();
                return;
            case "forbidden":
                this.notice.set({ variant: "error", text: this.texts.forbidden });
                this.directory.invalidateRoster(before.groupId);
                this.directory.requestRosters([before.groupId]);
                void this.fetchDebt();
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                void this.router.navigate(["/deudas"]);
                return;
            case "conflict":
                await this.explain(request, before);
                return;
            case "invalid":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
                return;
            case "unprocessable":
                this.notice.set({ variant: "error", text: this.texts.unknownConflict });
                return;
            default:
                if (request.action === "collect") {
                    this.notice.set({ variant: "warning", text: this.texts.unknownResult });
                    return;
                }
                this.notice.set({ variant: "warning", text: this.texts.unknownAction });
                void this.fetchDebt();
                this.loadCollections();
        }
    }

    // El 409 no trae causa: se recarga la deuda y se infiere comparando con lo que se veía.
    private async explain(request: ActionRequest, before: HouseholdDebt): Promise<void> {
        const after = await firstValueFrom(this.api.get(before.id)).catch(() => null);
        const conflict = explainConflict(
            snapshotOf(before),
            after,
            request.action,
            request.action === "collect"
                ? { sentInCents: request.amountInCents }
                : { cancelling: request.action === "resolve" && request.resolution === "CANCEL" },
        );
        let text: string = this.texts.unknownConflict;
        switch (conflict.kind) {
            case "stale":
                text = this.texts.staleConflict(labelOf(conflict.status));
                break;
            case "balance":
                text = this.texts.balanceConflict(formatMoney(conflict.remainingInCents));
                break;
            case "kept":
                text = this.texts.keptConflict;
                break;
            case "collections":
                text = this.texts.collectionsConflict;
                break;
            case "unknown":
                break;
        }
        this.notice.set({ variant: "error", text });
        if (after !== null) {
            this.debt.set(after);
        }
        this.loadCollections();
    }

    private async fetchDebt(): Promise<void> {
        const attempt = ++this.debtAttempt;
        this.debtError.set(null);
        try {
            const loaded = await firstValueFrom(this.api.get(this.debtId));
            if (attempt === this.debtAttempt) {
                this.debt.set(loaded);
            }
        } catch (error) {
            if (attempt === this.debtAttempt) {
                this.debt.set(null);
                this.debtError.set(error);
            }
        }
    }
}
