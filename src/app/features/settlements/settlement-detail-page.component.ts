import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { BalancesApi, type DirectBalance } from "@app/core/balances";
import { ActiveGroup, isUuid, MemberDirectory } from "@app/core/groups";
import {
    availableActions,
    directBalanceOf,
    explainConflict,
    reachedSteps,
    SettlementsApi,
    labelOf,
    STATUS_META,
    STEPS,
    type Settlement,
    type SettlementAction,
    type SettlementHistoryEntry,
} from "@app/core/settlements";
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
    SkeletonComponent,
    StepperComponent,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
    type StepperStep,
} from "@app/shared";
import { map, firstValueFrom } from "rxjs";
import { personOf } from "./people";
import { SettlementActionsComponent, type ActionRequest } from "./settlement-actions.component";
import { SettlementHistoryComponent } from "./settlement-history.component";
import { SettlementMutations, type RemoveOutcome, type TransitionOutcome } from "./settlement-mutations.service";
import { SettlementStatusComponent } from "./settlement-status-badge.component";
import { contextFor } from "./settlements-context";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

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
    selector: "zx-settlement-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        CardDirective,
        ErrorStateComponent,
        MoneyPipe,
        PageHeaderComponent,
        RouterLink,
        SettlementActionsComponent,
        SettlementHistoryComponent,
        SettlementStatusComponent,
        SkeletonComponent,
        StepperComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/liquidaciones">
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
                <a [class]="secondaryClasses" routerLink="/liquidaciones">{{ texts.goToList }}</a>
            </zx-error-state>
        } @else if (settlementBlock.state().status === "error") {
            <zx-error-state [error]="settlementBlock.state().error" (retry)="loadAll()" />
        } @else if (settlement(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-xs">
                <zx-page-header [title]="texts.pair(debtor(), creditor())" [subtitle]="householdLine()" />
            </div>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 1"
                [attr.aria-label]="texts.detailTitle"
            >
                <div class="flex flex-wrap items-center justify-between gap-gutter-md">
                    <zx-settlement-status [status]="data.status" />
                    <span
                        class="font-mono text-headline-md tabular-nums text-on-surface"
                        data-testid="detail-amount"
                        [zxValueFlash]="data.amountInCents"
                        >{{ data.amountInCents | zxMoney }}</span
                    >
                </div>
                <div class="flex flex-col gap-gutter-xs font-label text-label-lg text-on-surface-variant">
                    <p class="m-0" data-testid="created-on">{{ texts.createdOn(dateOf(data.createdAt)) }}</p>
                    @if (data.paidAt; as paid) {
                        <p class="m-0" data-testid="paid-on">{{ texts.paidOn(dateOf(paid)) }}</p>
                    }
                    @if (data.verifiedAt; as verified) {
                        <p class="m-0" data-testid="verified-on">{{ texts.verifiedOn(dateOf(verified)) }}</p>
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
            </section>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 2"
                aria-labelledby="stepper-heading"
            >
                <h2 id="stepper-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.stepperLabel }}
                </h2>
                <zx-stepper
                    [label]="texts.stepperLabel"
                    [steps]="steps()"
                    [current]="reached().current"
                    [reached]="reached().reached"
                    [unreached]="reached().unreached"
                />
                <div class="grid empty:hidden">
                    @if (reached().rejected; as rejected) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="warning" icon="undo" data-testid="rejected-notice">
                                    {{ texts.rejectedNotice }}
                                    @if (rejected.note; as note) {
                                        <span class="block" data-testid="rejected-note">{{
                                            texts.rejectedNote(note)
                                        }}</span>
                                    }
                                </zx-alert>
                            </div>
                        </div>
                    }
                </div>
            </section>

            <div class="grid empty:hidden" aria-live="polite">
                @if (notice(); as current) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert [variant]="current.variant" data-testid="notice">{{ current.text }}</zx-alert>
                        </div>
                    </div>
                }
            </div>

            @if (verifyHint(); as hint) {
                <zx-alert [variant]="hint.warn ? 'warning' : 'info'" icon="account_balance" data-testid="verify-hint">{{
                    hint.text
                }}</zx-alert>
            }

            <zx-settlement-actions
                [settlement]="data"
                [ctx]="ctx()"
                [debtor]="debtor()"
                [creditor]="creditor()"
                [busy]="busy()"
                (perform)="onPerform($event)"
            />

            <zx-settlement-history [state]="historyBlock.state()" [settlement]="data" (retry)="loadHistory()" />
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class SettlementDetailPageComponent {
    private readonly api = inject(SettlementsApi);
    private readonly balances = inject(BalancesApi);
    private readonly mutations = inject(SettlementMutations);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly active = inject(ActiveGroup);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly settlementId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly settlementBlock = new Block<Settlement>();
    protected readonly historyBlock = new Block<SettlementHistoryEntry[]>();
    protected readonly directBlock = new Block<DirectBalance[]>();
    protected readonly busy = signal<SettlementAction | null>(null);
    protected readonly notice = signal<Notice | null>(null);
    protected readonly invalidId = !isUuid(this.settlementId);

    protected readonly settlement = computed(() => this.settlementBlock.state().data);
    protected readonly missing = computed(() => this.invalidId || isMissing(this.settlementBlock.state().error));
    private readonly groupId = computed(() => this.settlement()?.groupId ?? null);
    private readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.groupId()));
    protected readonly debtor = computed(() =>
        personOf(this.settlement()?.fromUserId ?? "", this.me(), this.directory),
    );
    protected readonly creditor = computed(() =>
        personOf(this.settlement()?.toUserId ?? "", this.me(), this.directory),
    );
    protected readonly householdLine = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? undefined : this.texts.household(name);
    });
    protected readonly reached = computed(() => {
        const current = this.settlement();
        return reachedSteps(current?.status ?? "CALCULATED_PENDING", this.historyBlock.state().data);
    });
    protected readonly steps = computed<StepperStep[]>(() => {
        const progress = this.reached();
        const me = this.me();
        return STEPS.map((status) => {
            const mark = progress.marks.get(status);
            const shown = status === progress.current || progress.reached.has(status);
            let meta: string | null = null;
            if (mark !== undefined && shown) {
                const actor = personOf(mark.actorUserId, me, this.directory);
                meta = this.texts.stepMeta(this.shortDate(mark.at), actor.name);
                if (progress.instant && status === "VERIFIED_SETTLED") {
                    meta = `${this.texts.instantNote} · ${meta}`;
                }
            }
            const cancelled = status === "CANCELLED";
            return {
                id: status,
                label: STATUS_META[status].label,
                meta,
                ...(cancelled ? { tone: "error" as const, icon: "close" } : {}),
            };
        });
    });
    private readonly canVerify = computed(() => {
        const current = this.settlement();
        return current !== null && availableActions(current, this.ctx()).includes("verify");
    });
    protected readonly verifyHint = computed(() => {
        const current = this.settlement();
        const list = this.directBlock.state().data;
        if (current === null || list === null || !this.canVerify()) {
            return null;
        }
        const available = directBalanceOf(list, current.fromUserId, current.toUserId);
        return available < current.amountInCents
            ? { warn: true, text: this.texts.verifyBalanceWarning(formatMoney(available)) }
            : { warn: false, text: this.texts.directBalance(formatMoney(available)) };
    });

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
        effect(() => {
            const id = this.groupId();
            if (id !== null && this.canVerify() && this.directBlock.state().status === "idle") {
                untracked(() => {
                    this.loadDirect(id);
                });
            }
        });
    }

    protected loadAll(): void {
        this.notice.set(null);
        this.refresh();
    }

    private refresh(): void {
        this.settlementBlock.load(this.api.get(this.settlementId));
        this.loadHistory();
    }

    protected loadHistory(): void {
        this.historyBlock.load(this.api.history(this.settlementId).pipe(map(({ data }) => data)));
    }

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected leaveBackward(event: Parameters<typeof leavePane>[0]): void {
        leavePane(event, "backward");
    }

    protected async onPerform({ action, notes }: ActionRequest): Promise<void> {
        const current = this.settlement();
        if (current === null || this.busy() !== null) {
            return;
        }
        if (!(await this.confirmed(action, current))) {
            return;
        }
        this.notice.set(null);
        this.busy.set(action);
        try {
            const outcome =
                action === "remove"
                    ? await this.mutations.remove(current.id)
                    : await this.mutations.transition(current.id, action, notes);
            await this.handle(outcome, action, current);
        } finally {
            this.busy.set(null);
        }
    }

    private loadDirect(groupId: string): void {
        this.directBlock.load(this.balances.direct(groupId).pipe(map(({ data }) => data)));
    }

    private async confirmed(action: SettlementAction, current: Settlement): Promise<boolean> {
        if (action === "verify") {
            return this.confirm.confirm({
                title: this.texts.verifyTitle,
                message: this.texts.verifyMessage(this.debtor(), this.creditor(), formatMoney(current.amountInCents)),
                confirmLabel: this.texts.verifyConfirm,
                cancelLabel: this.texts.confirmBack,
            });
        }
        if (action === "remove") {
            return this.confirm.confirm({
                title: this.texts.removeTitle,
                message: this.texts.removeMessage,
                confirmLabel: this.texts.removeConfirm,
                cancelLabel: this.texts.confirmBack,
                destructive: true,
            });
        }
        return true;
    }

    private async handle(
        outcome: TransitionOutcome | RemoveOutcome,
        action: SettlementAction,
        before: Settlement,
    ): Promise<void> {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.texts.done[action] });
                if (action === "remove") {
                    void this.router.navigate(["/liquidaciones"]);
                    return;
                }
                this.refresh();
                if (action === "verify") {
                    this.loadDirect(before.groupId);
                }
                return;
            case "forbidden":
                this.notice.set({ variant: "error", text: this.texts.forbidden });
                this.directory.invalidateRoster(before.groupId);
                this.directory.requestRosters([before.groupId]);
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                void this.router.navigate(["/liquidaciones"]);
                return;
            case "conflict":
                await this.explain(action, before);
                return;
            case "invalid":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
                return;
            case "unprocessable":
                this.notice.set({ variant: "error", text: this.texts.unknownConflict });
                return;
            default:
                this.notice.set({ variant: "warning", text: this.texts.actionUnknown });
                this.refresh();
        }
    }

    // El 409 no trae causa: se recarga la liquidación y se infiere comparando con el estado que se veía.
    private async explain(action: SettlementAction, before: Settlement): Promise<void> {
        const after = await firstValueFrom(this.api.get(before.id)).catch(() => null);
        if (action === "remove") {
            this.notice.set({ variant: "error", text: this.texts.removeConflict });
            this.refresh();
            return;
        }
        let available: number | null = null;
        if (action === "verify") {
            const list = await firstValueFrom(this.balances.direct(before.groupId)).catch(() => null);
            available = list === null ? null : directBalanceOf(list.data, before.fromUserId, before.toUserId);
            this.loadDirect(before.groupId);
        }
        const conflict = explainConflict(before.status, after, action, available, before.amountInCents);
        let text: string = this.texts.unknownConflict;
        if (conflict.kind === "stale") {
            text = this.texts.staleConflict(labelOf(conflict.status));
        } else if (conflict.kind === "balance") {
            text = this.texts.balanceConflict(
                this.debtor(),
                this.creditor(),
                formatMoney(before.amountInCents),
                formatMoney(conflict.availableInCents),
            );
        }
        this.notice.set({ variant: "error", text });
        this.refresh();
    }

    private shortDate(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "short");
    }
}
