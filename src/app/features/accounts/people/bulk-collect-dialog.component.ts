import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    signal,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { RouterLink } from "@angular/router";
import { ApiError, describeApiError, translateValidationMessage } from "@app/core/api";
import { isUuid } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    centsToInput,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    ModalFrameComponent,
    modalLink,
    ModalOutcome,
    MoneyFieldComponent,
    parseMoney,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { BulkCollectPreviewComponent, type PreviewRow } from "./bulk-collect-preview.component";
import { BulkCollectScopeComponent, type ScopeOption } from "./bulk-collect-scope.component";
import {
    allocate,
    maxAmountWithin,
    sameAllocation,
    scopeOf,
    suggestedAmount,
    type Allocation,
    type Scope,
} from "./bulk-collection-model";
import { PeopleApi } from "./people-api.service";
import {
    collectionAccounts,
    preferredCollectionAccount,
    type CollectContactBody,
    type ContactCollectionResult,
    type ContactReceivable,
} from "./people-model";
import { PeopleMutations, type PeopleFailure } from "./people-mutations.service";
import { PEOPLE_LIMITS, PEOPLE_MESSAGES, PEOPLE_TEXTS } from "./people-texts";

type DialogState = "missing" | "load-error" | "loading" | "empty" | "no-account" | "form";

interface ServerErrors {
    amount?: string;
    account?: string;
    note?: string;
}

const CHIP =
    "min-h-11 rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-bulk-collect-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        BulkCollectPreviewComponent,
        BulkCollectScopeComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        ModalFrameComponent,
        MoneyFieldComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [compactLabels]="true" [session]="session" [title]="title()">
            <div class="flex flex-col gap-gutter-md">
                <div class="grid empty:hidden" data-testid="collect-notice" aria-live="polite">
                    @if (notice(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="warning" icon="info">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @switch (state()) {
                    @case ("missing") {
                        <zx-error-state
                            icon="search_off"
                            [title]="texts.notFoundTitle"
                            [message]="texts.notFoundMessage"
                            [retryable]="false"
                        >
                            <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                                {{ closeLabel }}
                            </button>
                        </zx-error-state>
                    }
                    @case ("load-error") {
                        <zx-error-state [error]="loadError()" (retry)="load()" />
                    }
                    @case ("loading") {
                        <zx-skeleton kind="card" [rows]="3" />
                    }
                    @case ("empty") {
                        <zx-empty-state icon="task_alt" [title]="texts.emptyTitle" [message]="texts.emptyMessage">
                            <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                                {{ closeLabel }}
                            </button>
                        </zx-empty-state>
                    }
                    @case ("no-account") {
                        <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="no-eligible">
                            <zx-alert variant="warning" icon="account_balance_wallet">{{ texts.noAccount }}</zx-alert>
                            <a
                                [class]="secondaryClasses"
                                [routerLink]="newAccountLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                [replaceUrl]="true"
                                data-testid="add-account"
                                >{{ texts.addAccount }}</a
                            >
                        </div>
                    }
                    @default {
                        <form
                            [id]="formId"
                            class="zx-content-in flex flex-col gap-gutter-md"
                            novalidate
                            (submit)="onSubmit($event)"
                        >
                            @if (scopeOptions().length > 2) {
                                <zx-bulk-collect-scope
                                    [label]="texts.scopeLabel"
                                    [options]="scopeOptions()"
                                    [value]="scopeId()"
                                    (valueChange)="changeScope($event)"
                                />
                            }
                            <zx-money-field
                                [label]="texts.amountLabel"
                                [value]="amount()"
                                [hint]="advance() ? texts.advance : undefined"
                                [invalid]="amountIssue() !== null"
                                [touched]="amountIssue() !== null"
                                [errors]="errorsOf(amountIssue())"
                                (valueChange)="typeAmount($event)"
                            />
                            <div class="flex flex-wrap gap-gutter-sm">
                                @if (dueShortcut(); as due) {
                                    <button
                                        type="button"
                                        [class]="chip"
                                        data-testid="shortcut-due"
                                        (click)="useAmount(due)"
                                    >
                                        {{ texts.dueShortcut(money(due)) }}
                                    </button>
                                }
                                <button
                                    type="button"
                                    [class]="chip"
                                    data-testid="shortcut-all"
                                    (click)="useAmount(scope()?.remainingInCents ?? 0)"
                                >
                                    {{ texts.allShortcut(money(scope()?.remainingInCents ?? 0)) }}
                                </button>
                            </div>
                            <zx-account-picker
                                [label]="texts.accountLabel"
                                [accounts]="eligible()"
                                [value]="accountId()"
                                [invalid]="accountIssue() !== null"
                                [touched]="accountIssue() !== null"
                                [errors]="errorsOf(accountIssue())"
                                (valueChange)="chooseAccount($event)"
                            />
                            <zx-text-field
                                [label]="texts.noteLabel"
                                [hint]="texts.noteHint"
                                autocomplete="off"
                                [value]="note()"
                                [invalid]="noteIssue() !== null"
                                [touched]="noteIssue() !== null"
                                [errors]="errorsOf(noteIssue())"
                                (valueChange)="typeNote($event)"
                            />
                            @if (tooMany()) {
                                <div class="zx-content-in flex flex-col gap-gutter-sm" data-testid="too-many">
                                    <zx-alert variant="warning">{{ texts.tooMany(maxDebts()) }}</zx-alert>
                                    <button
                                        type="button"
                                        [class]="chip + ' w-fit'"
                                        data-testid="shortcut-fit"
                                        (click)="useAmount(fitting())"
                                    >
                                        {{ texts.fitShortcut(money(fitting()), maxDebts()) }}
                                    </button>
                                </div>
                            }
                            @if (rows().length > 0) {
                                <zx-bulk-collect-preview [rows]="rows()" [scope]="scopeId()" />
                            }
                        </form>
                    }
                }
            </div>
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        data-testid="cancel"
                        [class]="secondaryClasses"
                        (click)="session.requestClose()"
                    >
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="sending()"
                        [loadingLabel]="texts.submitting"
                        [blocked]="tooMany()"
                    >
                        {{ submitLabel() }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class BulkCollectDialogComponent {
    private readonly api = inject(PeopleApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly mutations = inject(PeopleMutations);
    private readonly toasts = inject(ToastService);
    private readonly outcome = inject(ModalOutcome);
    private readonly moneyField = viewChild(MoneyFieldComponent);
    private readonly picker = viewChild(AccountPickerComponent);
    private readonly noteField = viewChild(TextFieldComponent);

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly contactId = this.session.params.get("id") ?? "";
    protected readonly texts = PEOPLE_TEXTS.bulk;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly chip = CHIP;
    protected readonly formId = "zx-bulk-collect-form";

    private readonly view = signal<ContactReceivable | null>(null);
    private readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    private readonly notFound = signal(!isUuid(this.contactId));
    protected readonly notice = signal<string | null>(null);
    protected readonly sending = signal(false);
    protected readonly scopeId = signal("");
    private initialScope = "";
    // Nulo mientras manda el monto propuesto o la cuenta preseleccionada: así ningún relleno automático cuenta como cambio.
    private readonly chosenAmount = signal<string | null>(null);
    private readonly chosenAccount = signal<string | null>(null);
    private amountTyped = false;
    protected readonly note = signal("");
    private readonly attempted = signal(false);
    private readonly serverErrors = signal<ServerErrors>({});
    private readonly limitOverride = signal<number | null>(null);
    private pendingRetry: string | null = null;
    private finished = false;
    private destroyed = false;
    private attempt = 0;

    protected readonly title = computed(() => {
        const view = this.view();
        return view === null ? this.texts.titleFallback : this.texts.title(view.contactName);
    });
    protected readonly eligible = computed(() => collectionAccounts(this.accounts() ?? []));
    protected readonly state = computed<DialogState>(() => {
        if (this.notFound()) {
            return "missing";
        }
        if (this.loadError() !== null) {
            return "load-error";
        }
        const view = this.view();
        if (view === null || this.accounts() === null) {
            return "loading";
        }
        if (view.count === 0) {
            return "empty";
        }
        return this.eligible().length === 0 ? "no-account" : "form";
    });
    protected readonly scope = computed<Scope | null>(() => {
        const view = this.view();
        return view === null ? null : scopeOf(view, this.scopeId());
    });
    protected readonly scopeOptions = computed<ScopeOption[]>(() => {
        const view = this.view();
        if (view === null) {
            return [];
        }
        return [
            { value: "", label: this.texts.allAccounts, amountInCents: view.remainingInCents },
            ...view.byAccount.map((account) => ({
                value: account.accountId,
                label: account.accountName,
                amountInCents: account.remainingInCents,
            })),
        ];
    });
    private readonly proposed = computed(() => {
        const scope = this.scope();
        return scope === null ? "" : centsToInput(suggestedAmount(scope));
    });
    protected readonly amount = computed(() => this.chosenAmount() ?? this.proposed());
    private readonly preselected = computed(
        () => preferredCollectionAccount(this.accounts() ?? [], this.scopeId()) ?? "",
    );
    protected readonly accountId = computed(() => {
        const chosen = this.chosenAccount();
        return chosen !== null && this.eligible().some((account) => account.id === chosen)
            ? chosen
            : this.preselected();
    });
    private readonly cents = computed(() => parseMoney(this.amount()));
    private readonly validCents = computed(() => {
        const cents = this.cents();
        const scope = this.scope();
        return cents !== null && scope !== null && cents <= scope.remainingInCents ? cents : null;
    });
    private readonly allocation = computed<Allocation[]>(() => {
        const cents = this.validCents();
        const scope = this.scope();
        return cents === null || scope === null ? [] : allocate(scope.debts, cents);
    });
    protected readonly rows = computed<PreviewRow[]>(() => {
        const view = this.view();
        if (view === null) {
            return [];
        }
        const debts = new Map(view.debts.map((debt) => [debt.debtId, debt]));
        const names = new Map(view.byAccount.map((account) => [account.accountId, account.accountName]));
        const showAccount = this.scopeId() === "" && view.byAccount.length > 1;
        return this.allocation().flatMap(({ debtId, amountInCents }) => {
            const debt = debts.get(debtId);
            return debt === undefined
                ? []
                : [
                      {
                          debtId,
                          concept: debt.concept,
                          accountName: showAccount ? (names.get(debt.accountId) ?? null) : null,
                          overdue: debt.overdue,
                          amountInCents,
                          balanceInCents: debt.remainingInCents,
                      },
                  ];
        });
    });
    protected readonly maxDebts = computed(() => this.limitOverride() ?? this.view()?.maxDebtsPerCollection ?? 0);
    protected readonly tooMany = computed(() => this.allocation().length > this.maxDebts());
    protected readonly fitting = computed(() => maxAmountWithin(this.scope()?.debts ?? [], this.maxDebts()));
    protected readonly advance = computed(() => this.scope()?.dueNowInCents === 0);
    protected readonly dueShortcut = computed(() => {
        const scope = this.scope();
        return scope !== null && scope.dueNowInCents > 0 && scope.dueNowInCents < scope.remainingInCents
            ? scope.dueNowInCents
            : null;
    });
    protected readonly submitLabel = computed(() => {
        const cents = this.validCents();
        return cents === null ? this.texts.submit : this.texts.submitAmount(formatMoney(cents));
    });
    protected readonly amountIssue = computed(() => {
        const server = this.serverErrors().amount;
        if (server !== undefined) {
            return server;
        }
        const cents = this.cents();
        const scope = this.scope();
        if (cents === null) {
            return this.attempted() ? PEOPLE_TEXTS.form.amountInvalid : null;
        }
        return scope !== null && cents > scope.remainingInCents
            ? this.texts.overBalance(formatMoney(scope.remainingInCents))
            : null;
    });
    protected readonly accountIssue = computed(
        () =>
            this.serverErrors().account ??
            (this.attempted() && this.accountId() === "" ? this.texts.accountRequired : null),
    );
    protected readonly noteIssue = computed(
        () =>
            this.serverErrors().note ??
            (this.note().trim().length > PEOPLE_LIMITS.note ? PEOPLE_TEXTS.collect.noteTooLong : null),
    );

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.destroyed = true;
        });
        if (!this.notFound()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        if (this.finished || this.view() === null) {
            return false;
        }
        const account = this.chosenAccount();
        return (
            this.note() !== "" ||
            this.scopeId() !== this.initialScope ||
            (this.amountTyped && this.amount() !== this.proposed()) ||
            (account !== null && account !== this.preselected())
        );
    }

    protected load(): void {
        const attempt = ++this.attempt;
        this.loadError.set(null);
        void (async () => {
            try {
                const [view, accounts] = await Promise.all([
                    firstValueFrom(this.api.receivable(this.contactId)),
                    firstValueFrom(this.accountsApi.list()),
                ]);
                if (attempt !== this.attempt) {
                    return;
                }
                const wanted = this.session.params.get("cuenta");
                const known = view.byAccount.length > 1 && view.byAccount.some((item) => item.accountId === wanted);
                this.initialScope = known && wanted !== null ? wanted : "";
                this.scopeId.set(this.initialScope);
                this.accounts.set(accounts);
                this.view.set(view);
            } catch (error) {
                if (attempt !== this.attempt) {
                    return;
                }
                if (error instanceof ApiError && error.status === 404) {
                    this.notFound.set(true);
                } else {
                    this.loadError.set(error);
                }
            }
        })();
    }

    protected errorsOf(message: string | null) {
        return message === null ? [] : [{ kind: "server", message }];
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected changeScope(value: string): void {
        if (value === this.scopeId()) {
            return;
        }
        this.scopeId.set(value);
        this.chosenAmount.set(null);
        this.amountTyped = false;
        this.clearErrors("amount");
    }

    protected typeAmount(value: string): void {
        this.chosenAmount.set(value);
        this.amountTyped = true;
        this.clearErrors("amount");
    }

    protected useAmount(cents: number): void {
        this.typeAmount(centsToInput(cents));
    }

    protected chooseAccount(value: string): void {
        this.chosenAccount.set(value);
        this.clearErrors("account");
    }

    protected typeNote(value: string): void {
        this.note.set(value);
        this.clearErrors("note");
    }

    private clearErrors(field: keyof ServerErrors): void {
        this.serverErrors.update((errors) => ({ ...errors, [field]: undefined }));
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        const scope = this.scope();
        if (this.sending() || this.finished || scope === null) {
            return;
        }
        this.attempted.set(true);
        this.serverErrors.set({});
        const cents = this.validCents();
        const accountId = this.accountId();
        if (cents === null) {
            this.moneyField()?.focus();
            return;
        }
        if (accountId === "") {
            this.picker()?.focus();
            return;
        }
        if (this.noteIssue() !== null) {
            this.noteField()?.focus();
            return;
        }
        if (this.tooMany()) {
            return;
        }
        const body = this.bodyOf(scope, cents, accountId);
        const signature = JSON.stringify(body);
        const planned = this.allocation();
        this.notice.set(null);
        this.sending.set(true);
        try {
            const dependsOnOrder = cents !== scope.dueNowInCents && cents !== scope.remainingInCents;
            if (dependsOnOrder && signature !== this.pendingRetry) {
                const unchanged = await this.stillSplits(scope, cents, planned);
                // El cobro no se deshace: si mientras tanto se pidió salir, no se envía.
                if ((await this.left()) || !unchanged) {
                    return;
                }
                if (this.currentSignature() !== signature) {
                    this.notice.set(this.texts.splitChanged);
                    return;
                }
            }
            const result = await this.mutations.collectContact(this.contactId, body);
            if (result.kind === "done") {
                this.pendingRetry = null;
                await this.succeed(result.result, planned);
                return;
            }
            this.pendingRetry = result.kind === "unknown" ? signature : null;
            if (await this.left()) {
                this.reportClosed(result);
                return;
            }
            await this.fail(result, scope, cents);
        } finally {
            this.sending.set(false);
        }
    }

    private bodyOf(scope: Scope, cents: number, accountId: string): CollectContactBody {
        const note = this.note().trim();
        return {
            accountId,
            amountInCents: cents,
            snapshot: scope.snapshot,
            ...(scope.creditorAccountId === undefined ? {} : { creditorAccountId: scope.creditorAccountId }),
            ...(note === "" ? {} : { note }),
        };
    }

    private currentSignature(): string | null {
        const scope = this.scope();
        const cents = this.validCents();
        return scope === null || cents === null ? null : JSON.stringify(this.bodyOf(scope, cents, this.accountId()));
    }

    private async left(): Promise<boolean> {
        const discarded = await this.session.leaveDecision;
        return discarded === true || this.destroyed || this.session.closing();
    }

    private reportClosed(failure: PeopleFailure): void {
        this.toasts.show({
            variant: failure.kind === "unknown" ? "warning" : "error",
            message: this.closedMessage(failure),
        });
        this.outcome.emit({ type: "contact-collection-failed", id: this.contactId });
    }

    private closedMessage(failure: PeopleFailure): string {
        switch (failure.kind) {
            case "conflict":
                return failure.error.details.at(0)?.reason === "nothing_to_collect"
                    ? this.texts.nothingToCollect
                    : this.texts.conflict;
            case "limited":
                return failure.error.code === "limit_reached"
                    ? this.texts.collectionsLimit
                    : describeApiError(failure.error);
            case "throttled":
                return describeApiError(failure.error);
            case "invalid":
                return this.texts.reviewData;
            case "forbidden":
                return PEOPLE_TEXTS.forbidden;
            case "gone":
                return this.texts.gone;
            case "unprocessable":
                return this.texts.unprocessable;
            default:
                return this.texts.closedUnknown;
        }
    }

    // El vencimiento y el día no entran en el `snapshot`: un monto parcial se comprueba contra la lectura de ahora.
    private async stillSplits(scope: Scope, cents: number, planned: readonly Allocation[]): Promise<boolean> {
        let view: ContactReceivable;
        try {
            view = await firstValueFrom(this.api.receivable(this.contactId));
        } catch (error) {
            this.notice.set(describeApiError(error));
            return false;
        }
        const now = scopeOf(view, this.scopeId());
        if (now.snapshot === scope.snapshot && sameAllocation(allocate(now.debts, cents), planned)) {
            return true;
        }
        this.apply(view);
        this.notice.set(this.texts.splitChanged);
        return false;
    }

    private apply(view: ContactReceivable): void {
        if (this.scopeId() !== "" && !view.byAccount.some((account) => account.accountId === this.scopeId())) {
            this.initialScope = "";
            this.scopeId.set("");
        }
        this.view.set(view);
    }

    private async reload(): Promise<void> {
        try {
            this.apply(await firstValueFrom(this.api.receivable(this.contactId)));
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                this.notFound.set(true);
            } else {
                this.notice.set(describeApiError(error));
            }
        }
    }

    private async reloadAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch (error) {
            this.notice.set(describeApiError(error));
        }
    }

    private async succeed(result: ContactCollectionResult, planned: readonly Allocation[]): Promise<void> {
        this.finished = true;
        const event = { type: "contact-debts-collected", id: this.contactId } as const;
        // Con la salida ya decidida `complete` no emite: el aviso a la vista de origen va directo.
        if (await this.left()) {
            this.outcome.emit(event);
        } else {
            await this.session.complete(event);
        }
        const parts = [this.texts.done(formatMoney(result.amountInCents), result.collections.length)];
        const after = await firstValueFrom(this.api.receivable(this.contactId)).catch(() => null);
        if (after !== null) {
            parts.push(
                after.remainingInCents > 0
                    ? this.texts.doneRemaining(formatMoney(after.remainingInCents))
                    : this.texts.doneSettled,
            );
        }
        if (!sameAllocation(result.collections, planned)) {
            parts.push(this.texts.doneChanged);
        }
        this.toasts.show({ variant: "success", message: parts.join(" ") });
    }

    private async fail(failure: PeopleFailure, sent: Scope, cents: number): Promise<void> {
        switch (failure.kind) {
            case "conflict":
                await this.conflict(failure.error, sent, cents);
                return;
            case "limited":
                this.notice.set(
                    failure.error.code === "limit_reached"
                        ? this.texts.collectionsLimit
                        : describeApiError(failure.error),
                );
                return;
            case "throttled":
                this.notice.set(describeApiError(failure.error));
                return;
            case "invalid":
                this.bind(failure.error);
                return;
            case "forbidden":
                this.notice.set(PEOPLE_TEXTS.forbidden);
                return;
            case "gone":
                this.notice.set(this.texts.gone);
                await Promise.all([this.reload(), this.reloadAccounts()]);
                return;
            case "unprocessable":
                this.notice.set(this.texts.unprocessable);
                await this.reloadAccounts();
                return;
            default:
                this.notice.set(PEOPLE_TEXTS.form.unknownResult);
        }
    }

    private async conflict(error: ApiError, sent: Scope, cents: number): Promise<void> {
        const detail = error.details.at(0);
        switch (detail?.reason) {
            case "debts_changed": {
                const wasProposed = cents === sent.dueNowInCents || cents === sent.remainingInCents;
                this.chosenAmount.set(wasProposed ? null : this.amount());
                this.amountTyped &&= !wasProposed;
                this.notice.set(this.texts.debtsChanged);
                await this.reload();
                return;
            }
            case "nothing_to_collect":
                this.initialScope = "";
                this.scopeId.set("");
                this.chosenAmount.set(null);
                this.amountTyped = false;
                this.notice.set(this.texts.nothingToCollect);
                await this.reload();
                return;
            case "amount_exceeds_balance":
                this.chosenAmount.set(this.amount());
                await this.reload();
                return;
            case "too_many_debts":
                this.limitOverride.set(detail.limit ?? null);
                if (!this.tooMany()) {
                    this.notice.set(this.texts.tooMany(this.maxDebts()));
                }
                return;
            default:
                this.notice.set(this.texts.conflict);
                await this.reload();
        }
    }

    private bind(error: ApiError): void {
        const errors: ServerErrors = {};
        const slots: Record<string, keyof ServerErrors> = {
            amountInCents: "amount",
            accountId: "account",
            note: "note",
        };
        for (const { field, message } of error.details) {
            if (Object.hasOwn(slots, field)) {
                errors[slots[field]] = translateValidationMessage(field, message, PEOPLE_MESSAGES);
            } else {
                this.notice.set(this.texts.reviewData);
            }
        }
        this.serverErrors.set(errors);
    }
}
