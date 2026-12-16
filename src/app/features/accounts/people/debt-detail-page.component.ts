import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { isUuid } from "@app/core/groups";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    AlertComponent,
    AvatarComponent,
    Block,
    ButtonComponent,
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
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { CollectPanelComponent, type CollectRequest } from "./collect-panel.component";
import { DebtCollectionsComponent } from "./debt-collections.component";
import { DebtStatusComponent } from "./debt-status.component";
import { InstallmentsPlanComponent } from "./installments-plan.component";
import { PeopleApi } from "./people-api.service";
import {
    cancelAvailability,
    cancelNote,
    canWritePeople,
    collectAvailability,
    explainDebtConflict,
    originSentence,
    personalStatusMeta,
    progressOf,
    snapshotOf,
    type DebtCollectionPage,
    type PersonalDebt,
} from "./people-model";
import { PeopleMutations, type CollectOutcome, type DebtOutcome } from "./people-mutations.service";
import { PEOPLE_TEXTS } from "./people-texts";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TEXT_LINK =
    "inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-primary underline " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

interface Notice {
    variant: "error" | "warning";
    text: string;
}

@Component({
    selector: "zx-personal-debt-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        ButtonComponent,
        CardDirective,
        CollectPanelComponent,
        DebtCollectionsComponent,
        DebtStatusComponent,
        ErrorStateComponent,
        InstallmentsPlanComponent,
        MoneyPipe,
        PageHeaderComponent,
        ProgressBarComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/personas/deudas">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.back }}
        </a>

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/personas/deudas">{{ texts.goToDebts }}</a>
            </zx-error-state>
        } @else if (debtError() !== null) {
            <zx-error-state [error]="debtError()" [message]="texts.failed" (retry)="loadAll()" />
        } @else if (debt(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-xs">
                <zx-page-header [title]="data.concept" />
            </div>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 1"
                [attr.aria-label]="data.concept"
            >
                <div class="flex flex-wrap items-start justify-between gap-gutter-md">
                    <span class="flex min-w-0 flex-col gap-gutter-sm">
                        <a [class]="textLink" [routerLink]="['/personas', data.contact.id]" data-testid="detail-person">
                            <zx-avatar size="sm" tone="neutral" [name]="data.contact.name" />
                            <span class="[overflow-wrap:anywhere]">{{ data.contact.name }}</span>
                        </a>
                        <zx-personal-debt-status [status]="data.status" />
                    </span>
                    <span
                        class="rounded-sm font-mono text-headline-md tabular-nums text-on-surface"
                        data-testid="detail-amount"
                        [zxValueFlash]="data.amountInCents"
                        >{{ data.amountInCents | zxMoney }}</span
                    >
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <zx-progress-bar [label]="texts.progressLabel" [value]="progress().fraction * 100" />
                    <span class="flex flex-wrap items-center justify-between gap-gutter-sm font-label text-label-lg">
                        <span class="text-on-surface-variant" data-testid="detail-collected">{{
                            collectedText()
                        }}</span>
                        @if (data.status === "ACTIVE") {
                            <span
                                class="rounded-sm font-mono tabular-nums text-on-surface"
                                data-testid="detail-pending"
                                [zxValueFlash]="data.remainingInCents"
                                >{{ texts.pending(money(data.remainingInCents)) }}</span
                            >
                        } @else if (data.status === "SETTLED") {
                            <span class="text-on-surface" data-testid="detail-settled">{{ texts.settled }}</span>
                        }
                    </span>
                    @if (data.status === "ACTIVE" && data.dueNowInCents !== data.remainingInCents) {
                        <span
                            class="w-fit rounded-sm font-label text-label-lg text-on-surface"
                            data-testid="detail-due-now"
                            [zxValueFlash]="data.dueNowInCents"
                            >{{ texts.dueNow(money(data.dueNowInCents)) }}</span
                        >
                    }
                </div>
                <div class="flex flex-col gap-gutter-xs font-label text-label-lg text-on-surface-variant">
                    <p class="m-0 [overflow-wrap:anywhere]" data-testid="detail-origin">{{ origin() }}</p>
                    <p class="m-0" data-testid="detail-date">{{ texts.date(dateText(data.date)) }}</p>
                    <p class="m-0" data-testid="detail-created">{{ texts.createdOn(dateText(data.createdAt)) }}</p>
                </div>
                @if (note(); as cancelled) {
                    <zx-alert variant="warning" icon="block" data-testid="cancel-note">{{ cancelled }}</zx-alert>
                }
                <a [class]="textLink" [routerLink]="['/cuentas', data.account.id]" data-testid="detail-account">{{
                    texts.viewAccount
                }}</a>
            </section>

            @if (data.installments; as plan) {
                @if (plan.length > 0) {
                    <zx-debt-installments class="zx-item-in" style="--zx-index: 2" [installments]="plan" />
                }
            }

            <zx-alert variant="info" icon="lock" data-testid="linked-note">{{ texts.linkedNote }}</zx-alert>

            <div class="grid empty:hidden" aria-live="polite">
                @if (notice(); as current) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert [variant]="current.variant" data-testid="notice">{{ current.text }}</zx-alert>
                        </div>
                    </div>
                }
            </div>

            @if (showActions()) {
                <section zxCard class="zx-item-in flex flex-col gap-gutter-md" aria-labelledby="debt-actions-heading">
                    <h2 id="debt-actions-heading" class="font-headline text-title-lg text-on-surface">
                        {{ texts.actionsTitle }}
                    </h2>
                    @if (canCollect()) {
                        @if (accountsBlock.state().status === "error") {
                            <zx-error-state
                                [compact]="true"
                                [error]="accountsBlock.state().error"
                                (retry)="loadAccounts()"
                            />
                        } @else if (accountList(); as list) {
                            <zx-collect-panel
                                [debt]="data"
                                [accounts]="list"
                                [busy]="busy() === 'collect'"
                                [closeToken]="closeToken()"
                                (collect)="onCollect($event)"
                            />
                        } @else {
                            <zx-skeleton kind="card" [rows]="1" />
                        }
                    }
                    @if (cancelBlock(); as explanation) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="cancel-explanation">
                            {{ explanation }}
                        </p>
                    }
                    @if (cancellation().allowed) {
                        <button
                            zxButton
                            type="button"
                            variant="destructive"
                            class="w-fit"
                            data-testid="cancel-debt"
                            [loading]="busy() === 'cancel'"
                            [loadingLabel]="workingLabel"
                            [blocked]="busy() === 'collect'"
                            (click)="onCancel()"
                        >
                            {{ texts.cancel }}
                        </button>
                    }
                </section>
            }

            <zx-debt-collections
                [state]="collectionsBlock.state()"
                [accountNames]="accountNames()"
                (retry)="loadCollections()"
                (pageChange)="goToCollectionsPage($event)"
            />
        } @else {
            <zx-skeleton kind="card" [rows]="4" />
        }
    `,
})
export class DebtDetailPageComponent {
    private readonly api = inject(PeopleApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly mutations = inject(PeopleMutations);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly debtId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private debtAttempt = 0;
    private collectionsPage = 1;
    private acting = false;

    protected readonly texts = PEOPLE_TEXTS.debt;
    protected readonly workingLabel = PEOPLE_TEXTS.working;
    protected readonly backClasses = BACK_LINK;
    protected readonly textLink = TEXT_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly collectionsBlock = new Block<DebtCollectionPage>();
    protected readonly accountsBlock = new Block<Account[]>();
    protected readonly debt = signal<PersonalDebt | null>(null);
    protected readonly debtError = signal<unknown>(null);
    protected readonly busy = signal<"collect" | "cancel" | null>(null);
    protected readonly notice = signal<Notice | null>(null);
    protected readonly closeToken = signal(0);
    protected readonly invalidId = !isUuid(this.debtId);

    protected readonly missing = computed(() => {
        const error = this.debtError();
        return this.invalidId || (error instanceof ApiError && error.status === 404);
    });
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly accountList = computed(() => this.accountsBlock.state().data);
    protected readonly accountNames = computed<ReadonlyMap<string, string>>(
        () => new Map((this.accountsBlock.state().data ?? []).map((account) => [account.id, account.name])),
    );
    protected readonly progress = computed(() => {
        const current = this.debt();
        return current === null ? { collected: 0, total: 0, pending: null, fraction: 0 } : progressOf(current);
    });
    protected readonly collectedText = computed(() =>
        PEOPLE_TEXTS.debt.collectedOf(formatMoney(this.progress().collected), formatMoney(this.progress().total)),
    );
    protected readonly origin = computed(() => {
        const current = this.debt();
        return current === null ? "" : originSentence(current);
    });
    protected readonly note = computed(() => {
        const current = this.debt();
        return current === null ? null : cancelNote(current);
    });
    protected readonly canCollect = computed(() => {
        const current = this.debt();
        return current !== null && collectAvailability(current, this.canWrite());
    });
    protected readonly cancellation = computed(() => {
        const current = this.debt();
        return current === null
            ? { allowed: false as const, reason: "status" as const }
            : cancelAvailability(current, this.canWrite());
    });
    protected readonly cancelBlock = computed(() => {
        const result = this.cancellation();
        if (result.allowed) {
            return null;
        }
        switch (result.reason) {
            case "collected":
                return PEOPLE_TEXTS.debt.cancelBlockedCollected;
            case "cash_loan":
                return PEOPLE_TEXTS.debt.cancelBlockedLoan;
            default:
                return null;
        }
    });
    protected readonly showActions = computed(
        () => this.canCollect() || this.cancellation().allowed || this.cancelBlock() !== null,
    );

    constructor() {
        if (!this.invalidId) {
            this.loadAll();
            liveRefresh({
                kinds: ["installment"],
                scope: () => LIVE_ANY,
                reload: () => {
                    this.refreshSilently();
                },
            });
        }
    }

    protected loadAll(): void {
        this.notice.set(null);
        void this.fetchDebt();
        this.loadCollections();
        this.loadAccounts();
    }

    protected loadCollections(): void {
        this.collectionsBlock.load(this.api.collections(this.debtId, this.collectionsPage));
    }

    protected loadAccounts(): void {
        this.accountsBlock.load(this.accountsApi.list());
    }

    protected goToCollectionsPage(page: number): void {
        this.collectionsPage = page;
        this.loadCollections();
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected dateText(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected async onCollect(request: CollectRequest): Promise<void> {
        const before = this.debt();
        if (before === null || this.acting) {
            return;
        }
        this.acting = true;
        this.busy.set("collect");
        this.notice.set(null);
        try {
            await this.afterCollect(await this.mutations.collect(before.id, request), request, before);
        } finally {
            this.busy.set(null);
            this.acting = false;
        }
    }

    protected async onCancel(): Promise<void> {
        const before = this.debt();
        if (before === null || this.acting) {
            return;
        }
        this.acting = true;
        try {
            const ok = await this.confirm.confirm({
                title: this.texts.cancelTitle(before.contact.name),
                message: this.texts.cancelMessage,
                confirmLabel: this.texts.cancelConfirm,
                cancelLabel: this.texts.cancelBack,
                destructive: true,
            });
            if (!ok) {
                return;
            }
            this.notice.set(null);
            this.busy.set("cancel");
            await this.afterCancel(await this.mutations.cancel(before.id), before);
        } finally {
            this.busy.set(null);
            this.acting = false;
        }
    }

    private async afterCollect(outcome: CollectOutcome, request: CollectRequest, before: PersonalDebt): Promise<void> {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({
                    variant: "success",
                    message:
                        outcome.debt.status === "SETTLED"
                            ? PEOPLE_TEXTS.collect.settled
                            : PEOPLE_TEXTS.collect.done(formatMoney(outcome.debt.remainingInCents)),
                });
                this.debt.set(outcome.debt);
                this.closeToken.update((value) => value + 1);
                this.loadCollections();
                return;
            case "forbidden":
                this.notice.set({ variant: "error", text: PEOPLE_TEXTS.forbidden });
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: PEOPLE_TEXTS.collect.gone });
                void this.router.navigate(["/personas/deudas"]);
                return;
            case "conflict":
                await this.explain("collect", before, request.amountInCents);
                return;
            case "invalid":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
                return;
            case "unprocessable":
                this.notice.set({ variant: "error", text: PEOPLE_TEXTS.collect.unprocessable });
                this.loadAccounts();
                return;
            case "unknown":
                this.notice.set({ variant: "warning", text: PEOPLE_TEXTS.collect.unknownResult });
                return;
            default:
                this.notice.set({ variant: "error", text: PEOPLE_TEXTS.collect.generic });
        }
    }

    private async afterCancel(outcome: DebtOutcome, before: PersonalDebt): Promise<void> {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.texts.cancelled });
                this.debt.set(outcome.debt);
                return;
            case "forbidden":
                this.notice.set({ variant: "error", text: PEOPLE_TEXTS.forbidden });
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                void this.router.navigate(["/personas/deudas"]);
                return;
            case "conflict":
                await this.explain("cancel", before);
                return;
            case "invalid":
            case "throttled":
                this.notice.set({ variant: "error", text: describeApiError(outcome.error) });
                return;
            case "unknown":
                this.notice.set({ variant: "warning", text: this.texts.unknownAction });
                void this.fetchDebt();
                this.loadCollections();
                return;
            default:
                this.notice.set({ variant: "error", text: this.texts.cancelGeneric });
        }
    }

    // El 409 no trae causa: se recarga la deuda y se deduce comparando con lo que se veía.
    private async explain(action: "collect" | "cancel", before: PersonalDebt, attempted?: number): Promise<void> {
        const after = await firstValueFrom(this.api.debt(before.id)).catch(() => null);
        const conflict = explainDebtConflict(snapshotOf(before), after, action, attempted);
        let text: string;
        switch (conflict.kind) {
            case "changed": {
                const label = personalStatusMeta(conflict.status).label;
                text = action === "collect" ? PEOPLE_TEXTS.collect.changed(label) : this.texts.cancelChanged(label);
                break;
            }
            case "balance":
                text = PEOPLE_TEXTS.collect.balance(formatMoney(conflict.remaining));
                break;
            case "collected":
                text = this.texts.cancelCollected;
                break;
            case "generic":
                text = action === "collect" ? PEOPLE_TEXTS.collect.generic : this.texts.cancelGeneric;
                break;
        }
        this.notice.set({ variant: "error", text });
        if (after !== null) {
            this.debt.set(after);
        }
        this.loadCollections();
    }

    private refreshSilently(): void {
        if (this.debt() === null) {
            return;
        }
        const attempt = ++this.debtAttempt;
        void firstValueFrom(this.api.debt(this.debtId)).then(
            (loaded) => {
                if (attempt === this.debtAttempt) {
                    this.debt.set(loaded);
                }
            },
            () => undefined,
        );
        if (this.collectionsBlock.state().status === "ready") {
            this.collectionsBlock.refresh(this.api.collections(this.debtId, this.collectionsPage));
        }
    }

    private async fetchDebt(): Promise<void> {
        const attempt = ++this.debtAttempt;
        this.debtError.set(null);
        try {
            const loaded = await firstValueFrom(this.api.debt(this.debtId));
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
