import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { form, FormField, submit, validate, type FieldTree, type ValidationError } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    DatePipe,
    DateFieldComponent,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    MoneyPipe,
    NOW,
    PageHeaderComponent,
    parseMoney,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type HasUnsavedChanges,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import type { InstallmentPurchase } from "../installments/installment-model";
import { InstallmentsApi } from "../installments/installments-api.service";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { CATEGORY_LABELS, MOVEMENT_CATEGORIES, type Movement } from "../movements/movement-model";
import { MovementsApi } from "../movements/movements-api.service";
import { MovementSourcePickerComponent } from "./movement-source-picker.component";
import { OriginPickerComponent } from "./origin-picker.component";
import { PeopleApi } from "./people-api.service";
import {
    buildCreateBody,
    collectionAccounts,
    validateDebtForm,
    type Contact,
    type CreateDebtBody,
    type DebtDraft,
    type DraftField,
    type ExpenseCategory,
    type OriginParam,
} from "./people-model";
import { PeopleMutations, type DebtOutcome } from "./people-mutations.service";
import { parseFormParams } from "./people-params";
import { PEOPLE_MESSAGES, PEOPLE_TEXTS } from "./people-texts";
import { PurchaseSourcePickerComponent } from "./purchase-source-picker.component";

interface FormModel {
    contactId: string;
    concept: string;
    amount: string;
    accountId: string;
    spent: string;
    description: string;
    category: string;
    date: string;
}

const SOURCE_FAILURE = {
    NEW_EXPENSE: () => PEOPLE_TEXTS.form.conflictNewOrLoan,
    CASH_LOAN: () => PEOPLE_TEXTS.form.conflictNewOrLoan,
    MOVEMENT: () => PEOPLE_TEXTS.form.conflictMovement,
    INSTALLMENT_PURCHASE: () => PEOPLE_TEXTS.form.conflictPurchase,
} satisfies Record<CreateDebtBody["source"]["type"], () => string>;

const UNPROCESSABLE = {
    NEW_EXPENSE: PEOPLE_TEXTS.form.unprocessableNewExpense,
    CASH_LOAN: PEOPLE_TEXTS.form.unprocessableLoan,
    MOVEMENT: PEOPLE_TEXTS.form.unprocessableMovement,
    INSTALLMENT_PURCHASE: PEOPLE_TEXTS.form.unprocessablePurchase,
} satisfies Record<CreateDebtBody["source"]["type"], string>;

function categoryOf(value: string): "" | ExpenseCategory {
    return (MOVEMENT_CATEGORIES as readonly string[]).includes(value) ? (value as ExpenseCategory) : "";
}

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-personal-debt-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        CardDirective,
        DateFieldComponent,
        DatePipe,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        MoneyPipe,
        MovementSourcePickerComponent,
        OriginPickerComponent,
        PageHeaderComponent,
        PurchaseSourcePickerComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="texts.subtitle" />

        @if (loadError() !== null) {
            <zx-error-state [error]="loadError()" [message]="texts.loadFailed" (retry)="reload()" />
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <div class="grid empty:hidden" data-testid="form-error-panel" aria-live="polite">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden" data-testid="unknown-panel" aria-live="polite">
                    @if (unknownResult()) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="warning" icon="help">{{ texts.unknownResult }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @if (!hasCollectionAccount()) {
                    <zx-alert variant="warning" icon="account_balance_wallet" data-testid="no-collection-account">
                        {{ texts.noCollectionAccountTitle }}
                    </zx-alert>
                    <a [class]="secondaryClasses" routerLink="/cuentas/nueva" data-testid="add-account">{{
                        texts.addAccount
                    }}</a>
                }

                <div class="flex flex-col gap-gutter-xs">
                    <zx-select-field
                        [label]="texts.personLabel"
                        [options]="personOptions()"
                        [formField]="debtForm.contactId"
                    />
                    <a
                        class="inline-flex min-h-11 w-fit items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        routerLink="/personas/nueva"
                        [queryParams]="{ volver: 'deuda' }"
                        data-testid="add-person-link"
                        >{{ texts.addPersonLink }}</a
                    >
                </div>

                <zx-origin-picker [value]="origin()" (valueChange)="changeOrigin($event)" />

                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.conceptLabel"
                        autocomplete="off"
                        [formField]="debtForm.concept"
                    />
                    <zx-money-field
                        class="sm:col-span-2"
                        [label]="texts.amountLabel"
                        [hint]="texts.amountHint"
                        placeholder="0.00"
                        [formField]="debtForm.amount"
                    />
                </div>

                @switch (origin()) {
                    @case ("gasto") {
                        <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="origin-fields-gasto">
                            <zx-account-picker
                                [label]="texts.expenseAccountLabel"
                                [accounts]="accountList()"
                                [formField]="debtForm.accountId"
                            />
                            <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                                <zx-money-field
                                    [label]="texts.spentLabel"
                                    placeholder="0.00"
                                    [formField]="debtForm.spent"
                                />
                                <zx-date-field [label]="texts.dateLabel" [formField]="debtForm.date" />
                                <zx-text-field
                                    class="sm:col-span-2"
                                    [label]="texts.descriptionLabel"
                                    autocomplete="off"
                                    [formField]="debtForm.description"
                                />
                                <zx-select-field
                                    class="sm:col-span-2"
                                    [label]="texts.categoryLabel"
                                    [options]="categoryOptions"
                                    [formField]="debtForm.category"
                                />
                            </div>
                            @if (expenseNote(); as note) {
                                <zx-alert variant="info" icon="receipt_long" data-testid="origin-note">{{
                                    note
                                }}</zx-alert>
                            }
                        </div>
                    }
                    @case ("prestamo") {
                        <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="origin-fields-prestamo">
                            <zx-account-picker
                                [label]="texts.loanAccountLabel"
                                [accounts]="accountList()"
                                [formField]="debtForm.accountId"
                            />
                            <p class="m-0 font-label text-label-md text-on-surface-variant">
                                {{ texts.loanAccountHelp }}
                            </p>
                            <zx-date-field [label]="texts.dateLabel" [formField]="debtForm.date" />
                            @if (loanNote(); as note) {
                                <zx-alert variant="info" icon="request_quote" data-testid="origin-note">{{
                                    note
                                }}</zx-alert>
                            }
                        </div>
                    }
                    @case ("movimiento") {
                        <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="origin-fields-movimiento">
                            @if (movement(); as chosen) {
                                <div
                                    class="zx-item-in flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    data-testid="chosen-movement"
                                >
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.chosenMovement
                                    }}</span>
                                    <span class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                                        <span
                                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            >{{ chosen.description }}</span
                                        >
                                        <span class="font-mono text-mono-md tabular-nums">{{
                                            chosen.amountInCents | zxMoney
                                        }}</span>
                                    </span>
                                    <span
                                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                                    >
                                        {{ chosen.date | zxDate }} · {{ accountName(chosen.accountId) }}
                                    </span>
                                    @if (chosen.receivable.length > 0) {
                                        <span
                                            class="font-label text-label-md text-on-surface-variant"
                                            data-testid="already-linked"
                                            >{{ texts.alreadyLinked(chosen.receivable.length) }}</span
                                        >
                                    }
                                    @if (!movementFromUrl) {
                                        <button
                                            type="button"
                                            class="w-fit"
                                            [class]="secondaryClasses"
                                            data-testid="change-movement"
                                            (click)="movement.set(null)"
                                        >
                                            {{ texts.change }}
                                        </button>
                                    }
                                </div>
                            } @else {
                                <zx-movement-source-picker (chosen)="chooseMovement($event)" />
                                @if (movementIssue()) {
                                    <zx-alert variant="error" data-testid="movement-issue">{{
                                        texts.movementRequired
                                    }}</zx-alert>
                                }
                            }
                            <zx-alert variant="info" icon="lock" data-testid="origin-note">{{
                                texts.movementNote
                            }}</zx-alert>
                        </div>
                    }
                    @case ("compra") {
                        <div class="zx-content-in flex flex-col gap-gutter-md" data-testid="origin-fields-compra">
                            @if (purchase(); as chosen) {
                                <div
                                    class="zx-item-in flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    data-testid="chosen-purchase"
                                >
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.chosenPurchase
                                    }}</span>
                                    <span class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                                        <span
                                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            >{{ chosen.description }}</span
                                        >
                                        <span class="font-mono text-mono-md tabular-nums">{{
                                            chosen.totalAmountInCents | zxMoney
                                        }}</span>
                                    </span>
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        purchaseLine(chosen)
                                    }}</span>
                                    @if (!purchaseFromUrl) {
                                        <button
                                            type="button"
                                            class="w-fit"
                                            [class]="secondaryClasses"
                                            data-testid="change-purchase"
                                            (click)="purchase.set(null)"
                                        >
                                            {{ texts.change }}
                                        </button>
                                    }
                                </div>
                            } @else {
                                <zx-purchase-source-picker
                                    [accounts]="accounts() ?? []"
                                    (chosen)="purchase.set($event)"
                                />
                                @if (purchaseIssue()) {
                                    <zx-alert variant="error" data-testid="purchase-issue">{{
                                        texts.purchaseRequired
                                    }}</zx-alert>
                                }
                            }
                            <zx-alert variant="info" icon="credit_card" data-testid="origin-note">{{
                                texts.purchaseNote
                            }}</zx-alert>
                        </div>
                    }
                }

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/personas/deudas" data-testid="cancel">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="debtForm().submitting()"
                        [loadingLabel]="texts.submitting"
                        [blocked]="!hasCollectionAccount()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class DebtFormPageComponent implements HasUnsavedChanges {
    private readonly people = inject(PeopleApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly movementsApi = inject(MovementsApi);
    private readonly installmentsApi = inject(InstallmentsApi);
    private readonly mutations = inject(PeopleMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
    private readonly params = parseFormParams(this.query());
    private attempt = 0;
    private leaving = false;
    private sending = false;
    private initial: string | null = null;
    private autoDescription = "";
    private autoSpent = "";

    protected readonly texts = PEOPLE_TEXTS.form;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly movementFromUrl = this.params.movementId !== null;
    protected readonly purchaseFromUrl = this.params.purchaseId !== null;
    protected readonly categoryOptions: SelectOption[] = [
        { value: "", label: PEOPLE_TEXTS.form.categoryNone },
        ...MOVEMENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
    ];
    protected readonly origin = signal<OriginParam>(this.params.origin);
    protected readonly contacts = signal<readonly Contact[] | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly movement = signal<Movement | null>(null);
    protected readonly purchase = signal<InstallmentPurchase | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly movementIssue = signal(false);
    protected readonly purchaseIssue = signal(false);

    private readonly model = signal<FormModel>({
        contactId: "",
        concept: "",
        amount: "",
        accountId: "",
        spent: "",
        description: "",
        category: "",
        date: todayCivil(this.now(), this.timeZone),
    });
    private readonly draft = computed<DebtDraft>(() => ({
        ...this.model(),
        category: categoryOf(this.model().category),
        origin: this.origin(),
        movementId: this.movement()?.id ?? "",
        purchaseId: this.purchase()?.id ?? "",
    }));
    private readonly errors = computed(() => validateDebtForm(this.draft()));

    protected readonly ready = computed(() => this.contacts() !== null && this.accounts() !== null);
    protected readonly hasCollectionAccount = computed(() => collectionAccounts(this.accounts() ?? []).length > 0);
    protected readonly accountList = computed(() =>
        this.origin() === "prestamo" ? collectionAccounts(this.accounts() ?? []) : [...(this.accounts() ?? [])],
    );
    protected readonly personOptions = computed<SelectOption[]>(() => [
        { value: "", label: PEOPLE_TEXTS.form.personPlaceholder },
        ...(this.contacts() ?? []).map((contact) => ({
            value: contact.id,
            label: contact.email === null ? contact.name : `${contact.name} (${contact.email})`,
        })),
    ]);
    protected readonly expenseNote = computed(() => {
        const spent = parseMoney(this.model().spent);
        const account = this.accountName(this.model().accountId);
        return spent === null || account === null ? null : PEOPLE_TEXTS.form.expenseNote(formatMoney(spent), account);
    });
    protected readonly loanNote = computed(() => {
        const amount = parseMoney(this.model().amount);
        const account = this.accountName(this.model().accountId);
        return amount === null || account === null ? null : PEOPLE_TEXTS.form.loanNote(formatMoney(amount), account);
    });

    protected readonly debtForm = form(this.model, (path) => {
        validate(path.contactId, () => this.issue("contactId"));
        validate(path.concept, () => this.issue("concept"));
        validate(path.amount, () => this.issue("amount"));
        validate(path.accountId, () => this.issue("accountId"));
        validate(path.spent, () => this.issue("spent"));
        validate(path.description, () => this.issue("description"));
        validate(path.date, () => this.issue("date"));
    });

    constructor() {
        this.load();
        effect(() => {
            const concept = this.model().concept;
            untracked(() => {
                const current = this.model().description;
                if (current === this.autoDescription && current !== concept) {
                    this.autoDescription = concept;
                    this.model.update((value) => ({ ...value, description: concept }));
                }
            });
        });
        effect(() => {
            const amount = this.model().amount;
            untracked(() => {
                const current = this.model().spent;
                if (current === this.autoSpent && current !== amount) {
                    this.autoSpent = amount;
                    this.model.update((value) => ({ ...value, spent: amount }));
                }
            });
        });
        // Con una sola cuenta posible se elige sola; una cuenta que el origen no admite se descarta.
        effect(() => {
            const options = this.accountList();
            untracked(() => {
                const current = this.model().accountId;
                if (current !== "" && options.some((account) => account.id === current)) {
                    return;
                }
                const only = options.length === 1 ? (options[0]?.id ?? "") : "";
                if (current !== only) {
                    this.model.update((value) => ({ ...value, accountId: only }));
                }
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && this.signature() !== this.initial;
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected accountName(id: string): string | null {
        return this.accounts()?.find((account) => account.id === id)?.name ?? null;
    }

    protected purchaseLine(purchase: InstallmentPurchase): string {
        const card = this.accountName(purchase.accountId);
        const progress = PEOPLE_TEXTS.form.purchaseProgress(
            purchase.paidInstallments + purchase.advancedInstallments,
            purchase.totalInstallments,
        );
        return card === null ? progress : `${card} · ${progress}`;
    }

    protected changeOrigin(origin: OriginParam): void {
        this.origin.set(origin);
        this.formError.set(null);
        this.unknownResult.set(false);
        this.movementIssue.set(false);
        this.purchaseIssue.set(false);
    }

    protected chooseMovement(movement: Movement): void {
        this.movement.set(movement);
        this.movementIssue.set(false);
    }

    protected reload(): void {
        this.load();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.movementIssue.set(false);
        this.purchaseIssue.set(false);
        this.sending = true;
        try {
            const succeeded = await submit(this.debtForm, {
                action: () => this.send(),
                onInvalid: () => {
                    this.flagSources();
                    focusFirstInvalid(this.debtForm);
                },
            });
            if (!succeeded) {
                focusFirstInvalid(this.debtForm);
            }
        } finally {
            // Tras el 201 se mantiene cerrado hasta que la navegación termine de salir de la página.
            if (!this.leaving) {
                this.sending = false;
            }
        }
    }

    private issue(field: DraftField) {
        const message = this.errors()[field];
        return message === undefined ? undefined : { kind: field, message };
    }

    private flagSources(): void {
        const errors = this.errors();
        this.movementIssue.set(errors.movementId !== undefined);
        this.purchaseIssue.set(errors.purchaseId !== undefined);
    }

    private signature(): string {
        return JSON.stringify([this.model(), this.origin(), this.movement()?.id ?? null, this.purchase()?.id ?? null]);
    }

    private load(): void {
        const attempt = ++this.attempt;
        this.loadError.set(null);
        void (async () => {
            try {
                const [contacts, accounts] = await Promise.all([
                    firstValueFrom(this.people.activePeople()),
                    firstValueFrom(this.accountsApi.list()),
                ]);
                if (attempt !== this.attempt) {
                    return;
                }
                await this.loadSources();
                if (attempt !== this.attempt) {
                    return;
                }
                this.contacts.set(contacts);
                this.accounts.set(accounts);
                const wanted = this.params.personId;
                if (wanted !== null && contacts.some((contact) => contact.id === wanted)) {
                    this.model.update((value) => ({ ...value, contactId: wanted }));
                }
                this.initial ??= this.signature();
            } catch (error) {
                if (attempt === this.attempt) {
                    this.loadError.set(error);
                }
            }
        })();
    }

    // Un movimiento o una compra de la URL que el servidor ya no conoce se descarta y se pide elegir de nuevo.
    private async loadSources(): Promise<void> {
        const { movementId, accountId, purchaseId } = this.params;
        if (movementId !== null && accountId !== null && this.movement() === null) {
            try {
                this.movement.set(await firstValueFrom(this.movementsApi.get(accountId, movementId)));
            } catch (error) {
                this.dropSource(error);
            }
        }
        if (purchaseId !== null && this.purchase() === null) {
            try {
                const loaded = await firstValueFrom(this.installmentsApi.get(purchaseId));
                if (loaded.active && loaded.remainingInstallments > 0) {
                    this.purchase.set(loaded);
                } else {
                    this.formError.set(PEOPLE_TEXTS.form.purchasePickerEmptyMessage);
                }
            } catch (error) {
                this.dropSource(error);
            }
        }
    }

    private dropSource(error: unknown): void {
        if (error instanceof ApiError && error.status === 404) {
            this.formError.set(PEOPLE_TEXTS.form.gone);
            return;
        }
        throw error;
    }

    private async refreshLists(): Promise<void> {
        const [contacts, accounts] = await Promise.all([
            firstValueFrom(this.people.activePeople()).catch(() => null),
            firstValueFrom(this.accountsApi.list()).catch(() => null),
        ]);
        if (contacts !== null) {
            this.contacts.set(contacts);
        }
        if (accounts !== null) {
            this.accounts.set(accounts);
        }
    }

    private async send() {
        if (this.origin() === "movimiento" && this.movement() === null) {
            this.movementIssue.set(true);
            return undefined;
        }
        if (this.origin() === "compra" && this.purchase() === null) {
            this.purchaseIssue.set(true);
            return undefined;
        }
        const body = buildCreateBody(this.draft(), todayCivil(this.now(), this.timeZone), this.timeZone);
        if (body === null) {
            return undefined;
        }
        return this.handle(await this.mutations.createDebt(body), body);
    }

    private async handle(outcome: DebtOutcome, body: CreateDebtBody) {
        const type = body.source.type;
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: this.texts.created });
                this.leaving = true;
                void this.router.navigate(["/personas/deudas", outcome.debt.id], { replaceUrl: true });
                return undefined;
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                this.formError.set(PEOPLE_TEXTS.forbidden);
                return undefined;
            case "gone":
                this.formError.set(this.texts.gone);
                void this.refreshLists();
                return undefined;
            case "conflict": {
                await this.refreshLists();
                const stillThere = this.contacts()?.some((contact) => contact.id === body.contactId) ?? true;
                if (!stillThere) {
                    this.model.update((value) => ({ ...value, contactId: "" }));
                    this.formError.set(this.texts.archivedPerson);
                } else {
                    this.formError.set(SOURCE_FAILURE[type]());
                }
                return undefined;
            }
            case "funds":
                return this.fundsFailure(outcome.error, outcome.availableInCents, body);
            case "unprocessable":
                this.formError.set(UNPROCESSABLE[type]);
                void this.refreshLists();
                return undefined;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
        }
    }

    private fundsFailure(error: ApiError, available: number | null, body: CreateDebtBody) {
        const credit = error.code === "credit_limit_exceeded";
        const accountId = "accountId" in body.source ? body.source.accountId : "";
        const name = this.accountName(accountId) ?? "";
        const amount = available === null ? null : formatMoney(available);
        this.formError.set(
            credit ? this.texts.creditExceeded(name, amount) : this.texts.insufficientFunds(name, amount),
        );
        void this.refreshLists();
        const target = body.source.type === "NEW_EXPENSE" ? this.debtForm.spent : this.debtForm.amount;
        return [
            {
                kind: "server",
                fieldTree: target,
                message: credit ? this.texts.creditField : this.texts.insufficientField,
            },
        ];
    }

    private bindInvalid(error: ApiError): ValidationError.WithFieldTree[] {
        const f = this.debtForm;
        const targets: Record<string, FieldTree<unknown>> = {
            concept: f.concept,
            amountInCents: f.amount,
            "source.description": f.description,
            "source.spentInCents": f.spent,
        };
        const errors: ValidationError.WithFieldTree[] = [];
        let unbound = false;
        for (const [field, messages] of groupFieldErrors(error)) {
            const key = splitFieldPath(field)?.join(".") ?? field;
            const target = Object.hasOwn(targets, key) ? targets[key] : undefined;
            if (target === undefined) {
                unbound = true;
                continue;
            }
            for (const message of new Set(
                messages.map((text) => translateValidationMessage(key, text, PEOPLE_MESSAGES)),
            )) {
                errors.push({ kind: "server", fieldTree: target, message });
            }
        }
        if (unbound) {
            this.formError.set(describeApiError(error));
        }
        return errors;
    }
}
