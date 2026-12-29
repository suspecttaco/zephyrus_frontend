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
    AvatarComponent,
    Block,
    buttonClasses,
    ConfirmDialogService,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    HeaderContext,
    leavePane,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
} from "@app/shared";
import { map, firstValueFrom } from "rxjs";
import { personOf, plainName } from "./people";
import { SettlementActionsComponent, type ActionRequest } from "./settlement-actions.component";
import { SettlementHistoryComponent } from "./settlement-history.component";
import { SettlementMutations, type RemoveOutcome, type TransitionOutcome } from "./settlement-mutations.service";
import { SettlementProgressComponent, type ProgressStep } from "./settlement-progress.component";
import { SettlementStatusComponent } from "./settlement-status-badge.component";
import { contextFor } from "./settlements-context";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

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
    selector: "zx-settlement-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        ErrorStateComponent,
        MoneyPipe,
        RouterLink,
        SettlementActionsComponent,
        SettlementHistoryComponent,
        SettlementProgressComponent,
        SettlementsSkeletonComponent,
        SettlementStatusComponent,
        ValueFlashDirective,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo (`max-w-4xl`) que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[53rem] flex-col gap-gutter-lg">
            <div class="max-md:hidden">
                <a [class]="backClasses" routerLink="/liquidaciones" data-testid="back-to-settlements">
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
                    <a [class]="secondaryClasses" routerLink="/liquidaciones">{{ texts.goToList }}</a>
                </zx-error-state>
            } @else if (settlementBlock.state().status === "error") {
                <zx-error-state [error]="settlementBlock.state().error" (retry)="loadAll()" />
            } @else if (settlement(); as data) {
                <section
                    [class]="
                        card +
                        ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl'
                    "
                    data-testid="settlement-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="settlement-kicker"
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
                            >
                                {{ texts.pair(debtor(), creditor()) }}
                            </h1>
                        </div>
                    </div>
                    <zx-settlement-status class="self-start sm:self-center" variant="detail" [status]="data.status" />
                </section>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg'"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.summaryLabel"
                >
                    <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                        <div class="flex flex-col gap-1">
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.amountToSettle
                            }}</span>
                            <span
                                class="font-mono text-headline-md font-medium tabular-nums text-on-surface"
                                data-testid="detail-amount"
                                [zxValueFlash]="data.amountInCents"
                                >{{ data.amountInCents | zxMoney }}</span
                            >
                        </div>
                        <div class="flex flex-col gap-1 sm:items-end">
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.creationDate
                            }}</span>
                            <span
                                class="font-mono text-body-md font-normal tabular-nums text-on-surface"
                                data-testid="created-on"
                                >{{ texts.createdOn(dateOf(data.createdAt)) }}</span
                            >
                        </div>
                    </div>
                    @for (line of noteLines(); track line.id) {
                        <p
                            class="m-0 min-w-0 font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                            [attr.data-testid]="line.id"
                        >
                            {{ line.text }}
                        </p>
                    }
                </section>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg'"
                    style="--zx-index: 2"
                    [attr.aria-label]="texts.stepperLabel"
                >
                    <h2 class="font-headline text-title-lg text-on-surface">
                        {{ texts.stepperLabel }}
                    </h2>
                    <zx-settlement-progress [label]="texts.stepperLabel" [steps]="steps()" />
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
                    <zx-alert
                        [variant]="hint.warn ? 'warning' : 'info'"
                        icon="account_balance"
                        data-testid="verify-hint"
                        >{{ hint.text }}</zx-alert
                    >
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
                <zx-settlements-skeleton kind="detail" />
            }
        </div>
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
    private readonly headerContext = inject(HeaderContext);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly settlementId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly card = CARD;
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
    protected readonly kicker = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? this.texts.kickerFallback : this.texts.kicker(name);
    });
    protected readonly debtorAvatar = computed(() => plainName(this.settlement()?.fromUserId ?? "", this.directory));
    protected readonly creditorAvatar = computed(() => plainName(this.settlement()?.toUserId ?? "", this.directory));
    protected readonly reached = computed(() => {
        const current = this.settlement();
        return reachedSteps(current?.status ?? "CALCULATED_PENDING", this.historyBlock.state().data);
    });
    protected readonly noteLines = computed(() => {
        const current = this.settlement();
        if (current === null) {
            return [];
        }
        const lines: { id: string; text: string }[] = [];
        if (current.notes) {
            lines.push({ id: "notes", text: this.texts.noteLine(current.notes) });
        }
        const rejected = this.reached().rejected?.note;
        if (rejected) {
            lines.push({ id: "rejected-note", text: this.texts.rejectedLine(rejected) });
        }
        const last = this.historyBlock.state().data?.at(-1);
        if (current.status === "CANCELLED" && last?.toStatus === "CANCELLED" && last.notes) {
            lines.push({ id: "cancelled-note", text: this.texts.cancelledLine(last.notes) });
        }
        return lines;
    });
    protected readonly steps = computed<ProgressStep[]>(() => {
        const progress = this.reached();
        const me = this.me();
        return STEPS.map((status) => {
            const mark = progress.marks.get(status);
            const state =
                status === progress.current ? "current" : progress.reached.has(status) ? "reached" : "pending";
            let meta: string = status === "CANCELLED" ? this.texts.stepNone : this.texts.stepPending;
            if (progress.unreached.has(status)) {
                meta = this.texts.stepNone;
            } else if (state !== "pending") {
                const actor = mark === undefined ? null : personOf(mark.actorUserId, me, this.directory);
                meta =
                    mark === undefined || actor === null
                        ? this.texts.stepNone
                        : this.texts.stepMeta(this.shortDate(mark.at), actor.name);
            }
            return {
                id: status,
                label: STATUS_META[status].label,
                meta,
                state: progress.unreached.has(status) ? "unreached" : state,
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
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: SETTLEMENT_TEXTS.detailTitle,
                    backLabel: SETTLEMENT_TEXTS.backToList,
                    backLink: "/liquidaciones",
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
            case "limited":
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
