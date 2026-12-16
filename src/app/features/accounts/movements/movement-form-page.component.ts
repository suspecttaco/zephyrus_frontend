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
import { disabled, form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError, translateValidationMessage } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    NOW,
    PageHeaderComponent,
    paneClass,
    parseMoney,
    SeenValues,
    SegmentedControlComponent,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type SegmentedOption,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountPickerComponent } from "./account-picker.component";
import {
    buildCreateBody,
    buildUpdateBody,
    CATEGORY_LABELS,
    fundsMessage,
    hiddenFields,
    MOVEMENT_CATEGORIES,
    MOVEMENT_TYPES,
    movementConflictMessage,
    movementEditPolicy,
    toFormValue,
    typeFromUrl,
    TYPE_LABELS,
    type Movement,
    type MovementFormValue,
} from "./movement-model";
import { MovementsApi } from "./movements-api.service";
import { returnTarget } from "./return-target";
import { MOVEMENT_MESSAGES, MOVEMENT_TEXTS } from "./movements-texts";

const DESCRIPTION_MAX = 1000;
const LIST_LIMIT = 100;
const FREE_EDIT = movementEditPolicy({
    reimbursement: null,
    cashLoan: null,
    receivable: [],
    recurringPaymentId: null,
    destinationAccountId: null,
});

const CATEGORY_OPTIONS: SelectOption[] = [
    { value: "", label: MOVEMENT_TEXTS.noCategory },
    ...MOVEMENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
];

function isMovement(value: unknown): value is Movement {
    return typeof value === "object" && value !== null && "id" in value && "accountId" in value;
}

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-movement-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        CardDirective,
        DateFieldComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()" />

        @if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (accounts() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (editBlock(); as block) {
            <zx-error-state
                icon="search_off"
                [title]="block === 'missing' ? texts.editNotFoundTitle : texts.editBlockedTitle"
                [message]="block === 'missing' ? texts.editNotFoundMessage : texts.editBlockedMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" [routerLink]="cancelUrl()" [queryParams]="origin?.queryParams">{{
                    texts.backToMovements
                }}</a>
            </zx-error-state>
        } @else if (accounts()?.length === 0) {
            <zx-empty-state
                icon="account_balance_wallet"
                [title]="texts.noAccountsTitle"
                [message]="texts.noAccountsMessage"
            >
                <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createAccount }}</a>
            </zx-empty-state>
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <div class="grid empty:hidden" data-testid="form-error-panel">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @for (note of notes(); track note) {
                    <zx-alert variant="info" data-testid="edit-note">{{ note }}</zx-alert>
                }
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-lg text-on-surface">{{ texts.typeLabel }}</span>
                    <zx-segmented-control
                        [label]="texts.typeLabel"
                        [options]="typeOptions()"
                        [formField]="movementForm.type"
                    />
                    @if (!canTransfer()) {
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.transferNeedsTwo
                        }}</span>
                    }
                    @if (!editing && model().type === "EXPENSE") {
                        <span class="font-label text-label-md text-on-surface-variant" data-testid="register-debt-line">
                            {{ texts.registerDebtHint }}
                            <a
                                class="inline-flex min-h-11 items-center text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                routerLink="/personas/deudas/nueva"
                                [queryParams]="{ origen: 'gasto' }"
                                data-testid="register-debt-link"
                                >{{ texts.registerDebtLink }}</a
                            >
                        </span>
                    }
                </div>
                <zx-money-field
                    [label]="texts.amount"
                    [large]="true"
                    placeholder="0.00"
                    [formField]="movementForm.amount"
                />
                <zx-text-field
                    [label]="texts.description"
                    [hint]="texts.descriptionHint"
                    autocomplete="off"
                    [formField]="movementForm.description"
                />
                <zx-account-picker
                    [label]="texts.origin"
                    [accounts]="accountList()"
                    [formField]="movementForm.originId"
                />
                <div class="grid empty:hidden" data-testid="destination-panel">
                    @if (isTransfer()) {
                        <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col">
                                <zx-select-field
                                    [label]="texts.destination"
                                    [options]="destinationOptions()"
                                    [formField]="movementForm.destinationId"
                                />
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden" data-testid="category-panel">
                    @if (!isTransfer()) {
                        <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col">
                                <zx-select-field
                                    [label]="texts.formCategory"
                                    [options]="categoryOptions"
                                    [formField]="movementForm.category"
                                />
                            </div>
                        </div>
                    }
                </div>
                <zx-date-field [label]="texts.date" [formField]="movementForm.date" />
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelUrl()" [queryParams]="origin?.queryParams">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="movementForm().submitting()"
                        [loadingLabel]="editing ? texts.savingChanges : texts.submitting"
                    >
                        {{ submitLabel() }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class MovementFormPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(MovementsApi);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly seen = inject(SeenValues);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly route = inject(ActivatedRoute);
    private readonly query = this.route.snapshot.queryParamMap;
    private readonly navigated: unknown = this.router.currentNavigation()?.extras.state?.["movement"];
    private attempt = 0;
    private leaving = false;
    private initial: MovementFormValue | null = null;

    protected readonly editId = this.route.snapshot.paramMap.get("movementId");
    protected readonly editing = this.editId !== null;
    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly categoryOptions = CATEGORY_OPTIONS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    private readonly animate = signal(false);
    private readonly movement = signal<Movement | null>(null);
    private readonly missing = signal(false);
    private readonly policy = computed(() => {
        const current = this.movement();
        return current === null ? FREE_EDIT : movementEditPolicy(current);
    });

    private readonly model = signal<MovementFormValue>({
        type: "EXPENSE",
        amount: "",
        description: "",
        originId: "",
        destinationId: "",
        category: "",
        date: "",
    });
    protected readonly movementForm = form(this.model, (path) => {
        disabled(path.type, { when: () => this.policy().descriptionOnly });
        disabled(path.amount, { when: () => this.policy().descriptionOnly });
        disabled(path.originId, { when: () => this.policy().lockAccount });
        disabled(path.destinationId, { when: () => this.policy().descriptionOnly });
        disabled(path.category, { when: () => this.policy().descriptionOnly });
        disabled(path.date, { when: () => this.policy().descriptionOnly });
        validate(path.amount, ({ value }) =>
            parseMoney(value()) === null ? { kind: "amount", message: MOVEMENT_TEXTS.amountRequired } : undefined,
        );
        validate(path.originId, ({ value }) =>
            value() === "" ? { kind: "origin", message: MOVEMENT_TEXTS.originRequired } : undefined,
        );
        validate(path.destinationId, ({ value, valueOf }) => {
            if (valueOf(path.type) !== "TRANSFER") {
                return undefined;
            }
            if (value() === "") {
                return { kind: "destination", message: MOVEMENT_TEXTS.destinationRequired };
            }
            return value() === valueOf(path.originId)
                ? { kind: "destinationSame", message: MOVEMENT_TEXTS.destinationSame }
                : undefined;
        });
        validate(path.description, ({ value }) =>
            value().length > DESCRIPTION_MAX
                ? { kind: "description", message: MOVEMENT_TEXTS.descriptionTooLong }
                : undefined,
        );
        validate(path.date, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "date", message: MOVEMENT_TEXTS.dateInvalid },
        );
    });

    protected readonly accountList = computed(() => this.accounts() ?? []);
    private readonly type = computed(() => this.model().type);
    protected readonly isTransfer = computed(() => this.type() === "TRANSFER");
    protected readonly canTransfer = computed(() => this.accountList().length >= 2);
    protected readonly typeOptions = computed<SegmentedOption[]>(() =>
        MOVEMENT_TYPES.map((value) => ({
            value,
            label: TYPE_LABELS[value],
            disabled:
                (value === "TRANSFER" && !this.canTransfer()) ||
                (this.policy().lockTypeToExpense && value !== "EXPENSE"),
        })),
    );
    protected readonly editBlock = computed<"missing" | "blocked" | null>(() => {
        if (!this.editing) {
            return null;
        }
        if (this.missing()) {
            return "missing";
        }
        return this.movement() !== null && !this.policy().canEdit ? "blocked" : null;
    });
    protected readonly title = computed(() => (this.editing ? MOVEMENT_TEXTS.editTitle : MOVEMENT_TEXTS.formTitle));
    protected readonly subtitle = computed(() =>
        this.editing ? MOVEMENT_TEXTS.editSubtitle : MOVEMENT_TEXTS.formSubtitle,
    );
    protected readonly notes = computed(() => {
        const policy = this.policy();
        const notes: string[] = [];
        if (policy.descriptionOnly) {
            notes.push(MOVEMENT_TEXTS.descriptionOnlyNote);
        } else {
            if (policy.warnReceivable) {
                notes.push(MOVEMENT_TEXTS.receivableNote);
            } else if (policy.lockTypeToExpense) {
                notes.push(MOVEMENT_TEXTS.lockedTypeNote);
            }
        }
        return notes;
    });
    protected readonly destinationOptions = computed<SelectOption[]>(() => [
        { value: "", label: MOVEMENT_TEXTS.destinationPlaceholder },
        ...this.accountList()
            .filter((account) => account.id !== this.model().originId)
            .map((account) => ({ value: account.id, label: account.name })),
    ]);
    protected readonly submitLabel = computed(() =>
        this.editing ? MOVEMENT_TEXTS.saveChanges : MOVEMENT_TEXTS.submit[this.type()],
    );
    protected readonly panelClass = computed(() => paneClass(this.animate() ? "forward" : null));
    protected readonly origin = returnTarget(this.query);
    protected readonly cancelUrl = computed(() => {
        if (this.origin !== null) {
            return [...this.origin.path];
        }
        const origin = this.query.get("cuenta");
        return origin !== null && this.accountList().some((account) => account.id === origin)
            ? ["/cuentas", origin]
            : ["/cuentas"];
    });

    constructor() {
        let seenType = false;
        effect(() => {
            this.type();
            if (this.accounts() === null) {
                return;
            }
            untracked(() => {
                if (seenType) {
                    this.animate.set(true);
                }
                seenType = true;
            });
        });
        effect(() => {
            const { type, destinationId, originId } = this.model();
            if (type === "TRANSFER" && destinationId !== "" && destinationId === originId) {
                untracked(() => {
                    this.model.update((value) => ({ ...value, destinationId: "" }));
                });
            }
        });
        void this.load();
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.accounts.set(null);
        try {
            const accounts = await firstValueFrom(this.accountsApi.list());
            const found = this.editing ? await this.findMovement() : null;
            if (current !== this.attempt) {
                return;
            }
            this.movement.set(found);
            this.missing.set(this.editing && found === null);
            this.initial = found === null ? this.initialValue(accounts) : toFormValue(found, this.timeZone);
            this.model.set({ ...this.initial });
            this.accounts.set(accounts);
        } catch (error) {
            if (current === this.attempt) {
                this.loadError.set(error);
            }
        }
    }

    private async findMovement(): Promise<Movement | null> {
        const accountId = this.query.get("cuenta");
        if (accountId === null || this.editId === null) {
            return null;
        }
        const state = this.navigated ?? (history.state as { movement?: unknown } | null)?.movement;
        if (isMovement(state) && state.id === this.editId && state.accountId === accountId) {
            return state;
        }
        try {
            const page = await firstValueFrom(this.api.list(accountId, { page: 1, limit: LIST_LIMIT }));
            return page.data.find((item) => item.id === this.editId) ?? null;
        } catch (error) {
            if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
                return null;
            }
            throw error;
        }
    }

    private initialValue(accounts: readonly Account[]): MovementFormValue {
        const requested = this.query.get("cuenta");
        const origin =
            accounts.find((account) => account.id === requested) ??
            (requested === null && accounts.length === 1 ? accounts[0] : undefined);
        const type = typeFromUrl(this.query.get("tipo")) ?? "EXPENSE";
        return {
            type: type === "TRANSFER" && accounts.length < 2 ? "EXPENSE" : type,
            amount: "",
            description: "",
            originId: origin?.id ?? "",
            destinationId: "",
            category: "",
            date: todayCivil(this.now(), this.timeZone),
        };
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
        const succeeded = await submit(this.movementForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.movementForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.movementForm);
        }
    }

    private async send() {
        const value = this.model();
        const original = this.movement();
        if (this.editing && original !== null) {
            return this.sendUpdate(value, original);
        }
        const body = buildCreateBody(value, this.now(), this.timeZone);
        try {
            await firstValueFrom(this.api.create(value.originId, body));
        } catch (error) {
            return this.handleError(error, value);
        }
        this.rememberFigures(value);
        this.toasts.show({ variant: "success", message: MOVEMENT_TEXTS.registered });
        this.leaving = true;
        void this.router.navigate(this.origin ? [...this.origin.path] : ["/cuentas", value.originId], {
            replaceUrl: true,
            queryParams: this.origin?.queryParams,
        });
        return undefined;
    }

    private async sendUpdate(value: MovementFormValue, original: Movement) {
        const body = buildUpdateBody(value, original, this.timeZone);
        try {
            await firstValueFrom(this.api.update(original.accountId, original.id, body));
        } catch (error) {
            return this.handleError(error, value);
        }
        this.rememberFigures(value, original);
        this.toasts.show({ variant: "success", message: MOVEMENT_TEXTS.updated });
        this.leaving = true;
        void this.router.navigate(this.origin ? [...this.origin.path] : ["/cuentas", original.accountId], {
            replaceUrl: true,
            queryParams: this.origin?.queryParams,
        });
        return undefined;
    }

    private rememberFigures(value: MovementFormValue, original?: Movement): void {
        const ids = [
            value.originId,
            ...(value.type === "TRANSFER" ? [value.destinationId] : []),
            ...(original ? [original.accountId, original.destinationAccountId ?? ""] : []),
        ];
        for (const account of this.accountList().filter((item) => ids.includes(item.id))) {
            this.seen.remember(`${account.id}:balance`, account.balanceInCents);
            if (isCredit(account.type)) {
                this.seen.remember(`${account.id}:available`, account.availableCreditInCents);
            }
        }
    }

    private async refreshAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            return;
        }
    }

    private handleError(error: unknown, value: MovementFormValue) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409) {
            void this.refreshAccounts();
            const origin = this.accountList().find((account) => account.id === value.originId);
            const funds = fundsMessage(error, origin?.name ?? null);
            if (funds) {
                this.formError.set(funds.notice);
                return [{ kind: "server", fieldTree: this.movementForm.amount, message: funds.field }];
            }
            this.formError.set(
                (this.editing ? movementConflictMessage(error, "edit") : null) ?? describeApiError(error),
            );
            return undefined;
        }
        if (error.status === 404) {
            this.formError.set(this.editing ? MOVEMENT_TEXTS.deleteGone : MOVEMENT_TEXTS.accountGone);
            void this.refreshAccounts();
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.movementForm;
            const hidden = hiddenFields(value.type);
            // La API nombra el monto y el destino distinto al formulario (centavos y `destinationAccountId`);
            // los campos que el tipo no pinta quedan fuera para no enlazar un error a un control ausente.
            const byApiName = Object.fromEntries(
                Object.entries({
                    amountInCents: fields.amount,
                    description: fields.description,
                    category: fields.category,
                    destinationAccountId: fields.destinationId,
                    date: fields.date,
                }).filter(([name]) => !hidden.includes(name)),
            ) as unknown as FieldTree<unknown>;
            const bound = bindServerErrors(error, byApiName, MOVEMENT_MESSAGES);
            const hiddenTexts = [
                ...new Set(
                    error.details
                        .filter((detail) => hidden.includes(detail.field))
                        .map((detail) => translateValidationMessage(detail.field, detail.message)),
                ),
            ];
            if (hiddenTexts.length > 0) {
                this.formError.set(hiddenTexts.join(" "));
            } else if (bound.unbound.length > 0) {
                this.formError.set(MOVEMENT_TEXTS.reviewData);
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
