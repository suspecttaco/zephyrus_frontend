import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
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
    SkeletonComponent,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
    onModalOutcome,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { CollectPanelComponent, type CollectRequest } from "./collect-panel.component";
import { DebtCollectionsComponent } from "./debt-collections.component";
import { DebtStatusComponent } from "./debt-status.component";
import { InstallmentsPlanComponent } from "./installments-plan.component";
import { PeopleApi } from "./people-api.service";
import { PeopleDebtsSkeletonComponent } from "./people-debts-skeleton.component";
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
    "inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TEXT_LINK =
    "font-label text-label-lg text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CANCEL_BUTTON =
    "inline-flex min-h-11 w-fit items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-error-container px-gutter-md font-label text-label-lg text-on-error-container transition duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60 active:scale-[0.98] motion-reduce:active:scale-100";
const CARD = "rounded-lg border border-outline-variant bg-surface";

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
        CollectPanelComponent,
        DebtCollectionsComponent,
        DebtDueDateComponent,
        DebtStatusComponent,
        ErrorStateComponent,
        InstallmentsPlanComponent,
        MoneyPipe,
        PeopleDebtsSkeletonComponent,
        ProgressBarComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo (`max-w-6xl`) que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div class="max-md:hidden">
                <a [class]="backClasses" routerLink="/contactos/deudas" data-testid="back-to-debts">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.back }}</span>
                </a>
            </div>

            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/contactos/deudas">{{ texts.goToDebts }}</a>
                </zx-error-state>
            } @else if (debtError() !== null) {
                <zx-error-state [error]="debtError()" [message]="texts.failed" (retry)="loadAll()" />
            } @else if (debt(); as data) {
                <h1
                    class="zx-item-in m-0 font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                    data-testid="debt-title"
                >
                    {{ data.concept }}
                </h1>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg sm:p-gutter-xl'"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.summaryRegion"
                >
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                        <span class="flex min-w-0 items-center gap-gutter-sm">
                            <zx-avatar size="mid" tone="container" [name]="data.contact.name" />
                            <a
                                class="font-label text-title-md [overflow-wrap:anywhere]"
                                [class]="textLink"
                                [routerLink]="['/contactos', data.contact.id]"
                                data-testid="detail-person"
                                >{{ data.contact.name }}</a
                            >
                        </span>
                        <span
                            class="shrink-0 rounded-sm font-mono text-headline-md font-medium tabular-nums text-on-surface"
                            data-testid="detail-amount"
                            [zxValueFlash]="data.amountInCents"
                            >{{ data.amountInCents | zxMoney }}</span
                        >
                    </div>
                    <zx-personal-debt-status [status]="data.status" />
                    <div class="flex flex-col gap-1">
                        <zx-progress-bar [label]="texts.progressLabel" [value]="progress().fraction * 100" />
                        <span
                            class="flex flex-wrap items-center justify-between gap-gutter-md font-label text-label-md tabular-nums text-on-surface-variant"
                        >
                            <span data-testid="detail-collected">{{ collectedText() }}</span>
                            @if (data.status === "ACTIVE") {
                                <span
                                    class="rounded-sm"
                                    data-testid="detail-pending"
                                    [zxValueFlash]="data.remainingInCents"
                                    >{{ texts.pending(money(data.remainingInCents)) }}</span
                                >
                            } @else if (data.status === "SETTLED") {
                                <span data-testid="detail-settled">{{ texts.settled }}</span>
                            }
                        </span>
                        @if (data.status === "ACTIVE" && data.dueNowInCents !== data.remainingInCents) {
                            <span
                                class="w-fit rounded-sm font-label text-label-md text-on-surface"
                                data-testid="detail-due-now"
                                [zxValueFlash]="data.dueNowInCents"
                                >{{ texts.dueNow(money(data.dueNowInCents)) }}</span
                            >
                        }
                    </div>
                    <div
                        class="flex flex-col gap-1 border-t border-outline-variant pt-gutter-sm font-body text-body-md text-on-surface-variant"
                    >
                        <span class="[overflow-wrap:anywhere]" data-testid="detail-origin">{{ origin() }}</span>
                        <span data-testid="detail-date">{{ texts.date(dateText(data.date)) }}</span>
                        <span data-testid="detail-created">{{ texts.createdOn(dateText(data.createdAt)) }}</span>
                    </div>
                    <zx-debt-due-date
                        [dueDate]="data.dueDate"
                        [open]="data.status === 'ACTIVE'"
                        [editable]="canWrite()"
                        [busy]="savingDate()"
                        [error]="dateError()"
                        (save)="onDueDate($event)"
                    />
                    @if (note(); as cancelled) {
                        <zx-alert variant="warning" icon="block" data-testid="cancel-note">{{ cancelled }}</zx-alert>
                    }
                    <div>
                        <a
                            [class]="textLink"
                            [routerLink]="['/cuentas', data.account.id]"
                            data-testid="detail-account"
                            >{{ texts.viewAccount }}</a
                        >
                    </div>
                </section>

                @if (data.installments; as plan) {
                    @if (plan.length > 0) {
                        <zx-debt-installments class="zx-item-in" style="--zx-index: 2" [installments]="plan" />
                    }
                }

                <section
                    class="flex items-start gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
                    [attr.aria-label]="texts.protectionRegion"
                    data-testid="linked-note"
                >
                    <span
                        class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-on-surface-variant"
                        aria-hidden="true"
                        >lock</span
                    >
                    <p class="m-0 font-body text-body-md text-pretty text-on-surface-variant">
                        {{ texts.linkedNote }}
                    </p>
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

                @if (showActions()) {
                    <section
                        [class]="card + ' zx-item-in flex flex-col gap-gutter-sm p-gutter-lg'"
                        [attr.aria-label]="texts.actionsTitle"
                    >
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
                        @if (cancellation().allowed) {
                            <button
                                type="button"
                                [class]="cancelClasses"
                                data-testid="cancel-debt"
                                [attr.aria-disabled]="busy() !== null ? 'true' : null"
                                [attr.aria-busy]="busy() === 'cancel' ? 'true' : null"
                                (click)="busy() === null && onCancel()"
                            >
                                {{ busy() === "cancel" ? workingLabel : texts.cancel }}
                            </button>
                        }
                        @if (cancelBlock(); as explanation) {
                            <span
                                class="font-label text-label-sm text-on-surface-variant"
                                data-testid="cancel-explanation"
                                >{{ explanation }}</span
                            >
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
                <zx-people-debts-skeleton kind="detail" />
            }
        </div>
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
    private readonly headerContext = inject(HeaderContext);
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
    protected readonly cancelClasses = CANCEL_BUTTON;
    protected readonly card = CARD;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly collectionsBlock = new Block<DebtCollectionPage>();
    protected readonly accountsBlock = new Block<Account[]>();
    protected readonly debt = signal<PersonalDebt | null>(null);
    protected readonly debtError = signal<unknown>(null);
    protected readonly busy = signal<"collect" | "cancel" | null>(null);
    protected readonly savingDate = signal(false);
    protected readonly dateError = signal<string | null>(null);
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
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: PEOPLE_TEXTS.debt.title,
                    backLabel: PEOPLE_TEXTS.debt.back,
                    backLink: "/contactos/deudas",
                }),
            );
        });
        if (!this.invalidId) {
            this.loadAll();
            liveRefresh({
                kinds: ["installment"],
                scope: () => LIVE_ANY,
                reload: () => {
                    this.refreshSilently();
                },
            });
            onModalOutcome(["contact-saved", "personal-debt-saved"], () => {
                this.refreshSilently();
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
            this.afterDueDate(await this.mutations.setDueDate(before.id, dueDate), dueDate);
        } finally {
            this.savingDate.set(false);
            this.acting = false;
        }
    }

    private afterDueDate(outcome: DebtOutcome, dueDate: string | null): void {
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
                this.notice.set({ variant: "error", text: PEOPLE_TEXTS.forbidden });
                void this.fetchDebt();
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                void this.router.navigate(["/contactos/deudas"]);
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
                void this.router.navigate(["/contactos/deudas"]);
                return;
            case "conflict":
                await this.explain("collect", before, request.amountInCents);
                return;
            case "limited":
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
                void this.router.navigate(["/contactos/deudas"]);
                return;
            case "conflict":
                await this.explain("cancel", before);
                return;
            case "limited":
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
