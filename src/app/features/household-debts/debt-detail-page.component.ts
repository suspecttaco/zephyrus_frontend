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
    AvatarComponent,
    Block,
    buttonClasses,
    ConfirmDialogService,
    DebtDueDateComponent,
    DUE_DATE_TEXTS,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    HeaderContext,
    leavePane,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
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
import { DebtsSkeletonComponent } from "./debts-skeleton.component";
import { DEBT_TEXTS } from "./debts-texts";
import { personOf, plainName } from "./people";

const BACK_LINK =
    "inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CARD = "rounded-lg border border-outline-variant bg-surface";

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
        AvatarComponent,
        DebtActionsComponent,
        DebtCollectionsComponent,
        DebtDueDateComponent,
        DebtsSkeletonComponent,
        DebtStatusComponent,
        ErrorStateComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo (`max-w-4xl`) que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[53rem] flex-col gap-gutter-lg">
            <div class="max-md:hidden">
                <a [class]="backClasses" routerLink="/deudas" data-testid="back-to-debts">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.backToList }}</span>
                </a>
            </div>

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
                <section
                    [class]="
                        card +
                        ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl'
                    "
                    data-testid="debt-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="debt-kicker"
                            >{{ kicker() }}</span
                        >
                        <div class="flex flex-wrap items-center gap-gutter-sm">
                            <div class="flex items-center -space-x-2" aria-hidden="true">
                                <zx-avatar
                                    class="ring-2 ring-surface"
                                    size="row"
                                    [tone]="debtor().isMe ? 'primary' : 'muted'"
                                    [name]="debtorAvatar()"
                                />
                                <zx-avatar
                                    class="ring-2 ring-surface"
                                    size="row"
                                    tone="muted"
                                    [name]="creditorAvatar()"
                                />
                            </div>
                            <h1
                                class="min-w-0 font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                                data-testid="debt-title"
                            >
                                {{ texts.pair(debtor(), creditor()) }}
                            </h1>
                        </div>
                    </div>
                    <zx-debt-status class="self-start sm:self-center" size="detail" [status]="data.status" />
                </section>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg'"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.detailRegion"
                >
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                        <div class="flex min-w-0 flex-col gap-1">
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.conceptCaption
                            }}</span>
                            <h2
                                class="font-headline text-title-lg text-on-surface [overflow-wrap:anywhere]"
                                data-testid="detail-concept"
                            >
                                {{ data.concept }}
                            </h2>
                        </div>
                        <span
                            class="shrink-0 font-mono text-headline-md font-medium tabular-nums"
                            [class]="amountTone()"
                            data-testid="detail-amount"
                            [zxValueFlash]="data.amountInCents"
                            >{{ data.amountInCents | zxMoney }}</span
                        >
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <zx-progress-bar [label]="texts.progressLabel" [value]="percent()" />
                        <span class="flex flex-wrap items-center justify-between gap-gutter-sm">
                            <span
                                class="font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                                data-testid="detail-collected"
                                >{{ collectedText() }}</span
                            >
                            <span
                                class="font-mono text-label-md font-normal tabular-nums text-on-surface"
                                data-testid="detail-pending"
                                [zxValueFlash]="data.remainingInCents"
                                >{{ texts.pending(pendingText()) }}</span
                            >
                        </span>
                    </div>
                    @if (data.notes; as notes) {
                        <div class="flex flex-col gap-1">
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.noteLabel }}</span>
                            <p
                                class="m-0 min-w-0 font-body text-body-md text-on-surface [overflow-wrap:anywhere]"
                                data-testid="notes"
                            >
                                {{ notes }}
                            </p>
                        </div>
                    }
                    <zx-debt-due-date
                        [dueDate]="data.dueDate"
                        [open]="data.status === 'ACTIVE' || data.status === 'DISPUTED'"
                        [editable]="ctx().canWrite && data.role !== 'debtor'"
                        [busy]="savingDate()"
                        [error]="dateError()"
                        (save)="onDueDate($event)"
                    />
                    <div
                        class="flex flex-wrap items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm"
                    >
                        <span
                            class="flex flex-col gap-1 font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                        >
                            <span data-testid="created-on">{{ texts.createdOn(dateOf(data.createdAt)) }}</span>
                            @if (data.settledAt; as settled) {
                                <span data-testid="settled-on">{{ texts.settledOn(dateOf(settled)) }}</span>
                            }
                            @if (data.cancelledAt; as cancelled) {
                                <span data-testid="cancelled-on">{{ texts.cancelledOn(dateOf(cancelled)) }}</span>
                            }
                        </span>
                        <a
                            class="inline-flex items-center gap-gutter-xs font-label text-label-lg text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [routerLink]="['/gastos-grupo', data.expenseId]"
                            data-testid="view-expense"
                        >
                            <span>{{ texts.viewExpense }}</span>
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">open_in_new</span>
                        </a>
                    </div>
                </section>

                <div class="grid empty:hidden">
                    @if (data.dispute; as dispute) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                @if (dispute.resolution === "OPEN") {
                                    <zx-alert variant="warning" icon="gavel" data-testid="dispute-block">
                                        <span class="block font-title text-title-md">{{
                                            texts.disputeBlockTitle
                                        }}</span>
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
                <zx-debts-skeleton kind="detail" />
            }
        </div>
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
    private readonly headerContext = inject(HeaderContext);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly debtId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private debtAttempt = 0;
    private collectionsPage = 1;

    protected readonly texts = DEBT_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly card = CARD;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly collectionsBlock = new Block<DebtCollectionPage>();
    protected readonly debt = signal<HouseholdDebt | null>(null);
    protected readonly debtError = signal<unknown>(null);
    protected readonly busy = signal<DebtAction | null>(null);
    protected readonly savingDate = signal(false);
    protected readonly dateError = signal<string | null>(null);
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
    protected readonly kicker = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? this.texts.kickerFallback : this.texts.kicker(name);
    });
    protected readonly debtorAvatar = computed(() => plainName(this.debt()?.debtorUserId ?? "", this.directory));
    protected readonly creditorAvatar = computed(() => plainName(this.debt()?.creditorUserId ?? "", this.directory));
    protected readonly amountTone = computed(() =>
        this.debtor().isMe ? "text-error" : this.creditor().isMe ? "text-success" : "text-on-surface",
    );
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
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: DEBT_TEXTS.detailTitle,
                    backLabel: DEBT_TEXTS.backToList,
                    backLink: "/deudas",
                }),
            );
        });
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

    protected async onDueDate(dueDate: string | null): Promise<void> {
        const before = this.debt();
        if (before === null || this.acting) {
            return;
        }
        this.acting = true;
        this.savingDate.set(true);
        this.dateError.set(null);
        this.notice.set(null);
        try {
            this.afterDueDate(await this.mutations.setDueDate(before.id, dueDate), dueDate, before);
        } finally {
            this.savingDate.set(false);
            this.acting = false;
        }
    }

    private afterDueDate(outcome: TransitionOutcome, dueDate: string | null, before: HouseholdDebt): void {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({
                    variant: "success",
                    message: dueDate === null ? DUE_DATE_TEXTS.removed : DUE_DATE_TEXTS.saved,
                });
                this.debt.set(outcome.debt);
                return;
            case "invalid":
                if (outcome.error.details.some((detail) => detail.field === "dueDate")) {
                    this.dateError.set(DUE_DATE_TEXTS.past);
                    return;
                }
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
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
                this.notice.set({ variant: "error", text: DUE_DATE_TEXTS.conflict });
                void this.fetchDebt();
                return;
            case "limited":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
                return;
            default:
                this.notice.set({ variant: "warning", text: DUE_DATE_TEXTS.unknown });
                void this.fetchDebt();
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
            case "limited":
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
