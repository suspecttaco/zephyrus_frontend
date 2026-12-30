import { DIALOG_DATA } from "@angular/cdk/dialog";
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
    type AnimationCallbackEvent,
} from "@angular/core";
import { disabled, form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import {
    ApiError,
    categoryRejectionOf,
    describeApiError,
    translateValidationMessage,
    isLimitRejection,
} from "@app/core/api";
import {
    CATEGORIES_LOAD_ERROR,
    CATEGORY_FIELD_TEXTS,
    injectPersonalCategories,
    keptOptions,
    selectOptions,
} from "@app/core/categories";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    isCivilDate,
    leavePane,
    modalLink,
    ModalFrameComponent,
    MoneyFieldComponent,
    NOW,
    paneClass,
    parseMoney,
    SeenValues,
    SegmentedControlComponent,
    SelectFieldComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type ModalData,
    type SegmentedOption,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { postedRangeError } from "../recurring/recurring-model";
import { AccountChoiceGroupComponent } from "./account-choice-group.component";
import { MovementFormSkeletonComponent } from "./movement-form-skeleton.component";
import {
    buildCreateBody,
    buildUpdateBody,
    fundsMessage,
    hiddenFields,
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
import { MOVEMENT_MESSAGES, MOVEMENT_TEXTS } from "./movements-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const DESCRIPTION_MAX = 1000;
const FREE_EDIT = movementEditPolicy({
    reimbursement: null,
    cashLoan: null,
    receivable: [],
    recurringPaymentId: null,
    destinationAccountId: null,
});

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-movement-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountChoiceGroupComponent,
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        MoneyFieldComponent,
        MovementFormSkeletonComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title" [subtitle]="subtitle">
            @if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (accounts() === null) {
                <zx-movement-form-skeleton />
            } @else if (editBlock(); as block) {
                <zx-error-state
                    icon="search_off"
                    [title]="block === 'missing' ? texts.editNotFoundTitle : texts.editBlockedTitle"
                    [message]="block === 'missing' ? texts.editNotFoundMessage : texts.editBlockedMessage"
                    [retryable]="false"
                />
            } @else if (accountList().length === 0) {
                <zx-empty-state
                    icon="account_balance_wallet"
                    [title]="texts.noAccountsTitle"
                    [message]="texts.noAccountsMessage"
                >
                    <a [class]="primaryClasses" [routerLink]="newAccountLink" [relativeTo]="null">{{
                        texts.createAccount
                    }}</a>
                </zx-empty-state>
            } @else {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-md"
                    novalidate
                    (submit)="onSubmit($event)"
                >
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
                        <span class="font-label text-label-lg text-on-surface">{{
                            phone() ? texts.typeLabelPhone : texts.typeLabel
                        }}</span>
                        <zx-segmented-control
                            [label]="texts.typeLabel"
                            [size]="phone() ? 'md' : 'lg'"
                            [options]="typeOptions()"
                            [formField]="movementForm.type"
                        />
                        @if (!canTransfer()) {
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.transferNeedsTwo
                            }}</span>
                        }
                        <div class="grid empty:hidden" data-testid="register-debt-panel">
                            @if (!phone() && !editing && type() === "EXPENSE") {
                                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                    <p
                                        class="min-h-0 font-body text-body-md text-on-surface-variant text-pretty"
                                        data-testid="register-debt-line"
                                    >
                                        {{ texts.registerDebtHint }}
                                        <a
                                            class="font-label text-label-md text-primary underline underline-offset-2 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            href="/(modal:deuda-personal/nueva;origen=gasto)"
                                            (click)="openDebtForm($event)"
                                            data-testid="register-debt-link"
                                            >{{ texts.registerDebtLink }}</a
                                        >
                                    </p>
                                </div>
                            }
                        </div>
                    </div>
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <zx-money-field [label]="texts.amount" [large]="phone()" [formField]="movementForm.amount" />
                        <zx-text-field
                            [label]="texts.description"
                            [hint]="phone() ? undefined : texts.descriptionHint"
                            [placeholder]="phone() ? texts.descriptionPlaceholderPhone : texts.descriptionPlaceholder"
                            autocomplete="off"
                            [formField]="movementForm.description"
                        />
                    </div>
                    <zx-account-choice-group
                        [label]="phone() ? texts.originPhone : texts.origin"
                        [accounts]="accountList()"
                        [compact]="phone()"
                        [locked]="lockedOrigin() !== null"
                        [formField]="movementForm.originId"
                    />
                    <div class="grid empty:hidden" data-testid="destination-panel">
                        @if (isTransfer()) {
                            <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                <div class="flex min-h-0 flex-col">
                                    <zx-account-choice-group
                                        [label]="texts.destination"
                                        [accounts]="destinationAccounts()"
                                        [compact]="phone()"
                                        [formField]="movementForm.destinationId"
                                    />
                                </div>
                            </div>
                        }
                    </div>
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <div class="grid empty:hidden" data-testid="category-panel">
                            @if (!isTransfer()) {
                                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                    <div class="flex min-h-0 flex-col">
                                        @if (categories.list().status === "error") {
                                            <zx-error-state
                                                [compact]="true"
                                                [title]="categoriesError"
                                                [error]="categories.list().error"
                                                (retry)="categories.refresh()"
                                                data-testid="categories-error"
                                            />
                                        } @else {
                                            <zx-select-field
                                                [label]="texts.formCategory"
                                                [options]="categoryOptions()"
                                                [formField]="movementForm.category"
                                            />
                                        }
                                    </div>
                                </div>
                            }
                        </div>
                        <zx-date-field [label]="texts.date" [formField]="movementForm.date" />
                    </div>
                    <div class="grid empty:hidden" data-testid="posted-panel">
                        @if (postedVisible()) {
                            <div [class]="postedPanelClass()" (animate.leave)="leaveBackward($event)">
                                <div class="flex min-h-0 flex-col">
                                    <zx-date-field
                                        [label]="texts.postedDate"
                                        [hint]="texts.postedHint"
                                        [formField]="movementForm.postedDate"
                                    />
                                </div>
                            </div>
                        }
                    </div>
                    <zx-limit-notice [usage]="limit" />
                </form>
            }
            @if (showForm()) {
                <div zxModalFooter class="flex items-center justify-end gap-gutter-sm">
                    <button type="button" [class]="cancelClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg! max-sm:flex-1"
                        [attr.form]="formId"
                        [loading]="movementForm().submitting()"
                        [loadingLabel]="editing ? texts.savingChanges : texts.submitting"
                    >
                        {{ submitLabel() }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class MovementFormDialogComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(MovementsApi);
    private readonly toasts = inject(ToastService);
    private readonly seen = inject(SeenValues);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private readonly router = inject(Router);
    private attempt = 0;
    private initial: MovementFormValue | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly phone = this.session.mobile;
    protected readonly editId = this.session.params.get("id");
    protected readonly editing = this.editId !== null;
    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly categories = injectPersonalCategories("open");
    protected readonly categoriesError = CATEGORIES_LOAD_ERROR;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly cancelClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg! max-sm:flex-1`;
    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly formId = "zx-movement-form";
    protected readonly title = this.editing ? MOVEMENT_TEXTS.editTitle : MOVEMENT_TEXTS.formTitle;
    protected readonly subtitle = this.editing ? MOVEMENT_TEXTS.editSubtitle : MOVEMENT_TEXTS.formSubtitle;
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

    protected readonly model = signal<MovementFormValue>({
        type: "EXPENSE",
        amount: "",
        description: "",
        originId: "",
        destinationId: "",
        category: "",
        date: "",
        postedDate: "",
    });
    protected readonly movementForm = form(this.model, (path) => {
        disabled(path.type, { when: () => this.policy().descriptionOnly });
        disabled(path.amount, { when: () => this.policy().descriptionOnly });
        disabled(path.originId, { when: () => this.policy().lockAccount || this.lockedOrigin() !== null });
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
        validate(path.postedDate, ({ value, valueOf }) => {
            if (!this.postedVisible() || value() === "") {
                return undefined;
            }
            const message = postedRangeError(valueOf(path.date), value(), MOVEMENT_TEXTS.postedRange);
            return message === null ? undefined : { kind: "postedDate", message };
        });
    });

    protected readonly accountList = computed(() => this.accounts() ?? []);
    protected readonly categoryOptions = computed<SelectOption[]>(() => {
        const list = this.categories.list();
        const options = selectOptions(list.items, this.movement()?.category ?? null);
        return [
            { value: "", label: MOVEMENT_TEXTS.noCategory },
            ...keptOptions(options, list.status, this.model().category),
        ];
    });
    protected readonly type = computed(() => this.model().type);
    protected readonly isTransfer = computed(() => this.type() === "TRANSFER");
    protected readonly postedVisible = computed(() => {
        const { originId } = this.model();
        const origin = this.accountList().find((account) => account.id === originId);
        return (
            origin !== undefined &&
            isCredit(origin.type) &&
            origin.cutOffDay !== null &&
            !this.isTransfer() &&
            !this.policy().descriptionOnly
        );
    });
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
    protected readonly showForm = computed(
        () =>
            this.loadError() === null &&
            this.accounts() !== null &&
            this.editBlock() === null &&
            this.accountList().length > 0,
    );
    protected readonly notes = computed(() => {
        const policy = this.policy();
        if (policy.descriptionOnly) {
            return [MOVEMENT_TEXTS.descriptionOnlyNote];
        }
        if (policy.warnReceivable) {
            return [MOVEMENT_TEXTS.receivableNote];
        }
        return policy.lockTypeToExpense ? [MOVEMENT_TEXTS.lockedTypeNote] : [];
    });
    protected readonly destinationAccounts = computed(() =>
        this.accountList().filter((account) => account.id !== this.model().originId),
    );
    // `fija` la manda el origen que ya está en una cuenta; una cuenta ajena o desconocida cae al comportamiento normal.
    protected readonly lockedOrigin = computed(() => {
        if (this.editing || this.session.params.get("fija") !== "1") {
            return null;
        }
        const id = this.session.params.get("cuenta");
        return this.accountList().find((account) => account.id === id) ?? null;
    });
    protected readonly submitLabel = computed(() =>
        this.editing ? MOVEMENT_TEXTS.saveChanges : MOVEMENT_TEXTS.submit[this.type()],
    );
    // El primer pintado no anima: solo los cambios de tipo posteriores.
    protected readonly panelClass = computed(() => paneClass(this.animate() ? "forward" : null));
    // Aparte del resto: elegir otra cuenta no debe volver a animar los paneles que ya estaban.
    private readonly animatePosted = signal(false);
    protected readonly postedPanelClass = computed(() => paneClass(this.animatePosted() ? "forward" : null));

    protected readonly limit = limitUsage({
        enabled: () => !this.editing,
        writes: true,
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
        let seenPosted = false;
        effect(() => {
            this.postedVisible();
            if (this.accounts() === null) {
                return;
            }
            untracked(() => {
                if (seenPosted) {
                    this.animatePosted.set(true);
                }
                seenPosted = true;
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

    hasUnsavedChanges(): boolean {
        return this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
    }

    // Solo hay una salida auxiliar: el modal de deuda sustituye a este (con la confirmación de descarte si hay cambios) sobre el mismo origen.
    protected openDebtForm(event: MouseEvent): void {
        event.preventDefault();
        void this.router.navigate([{ outlets: { modal: ["deuda-personal", "nueva", { origen: "gasto" }] } }], {
            queryParamsHandling: "preserve",
            replaceUrl: true,
        });
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.accounts.set(null);
        try {
            const [accounts, found] = await Promise.all([
                firstValueFrom(this.accountsApi.list()),
                this.editing ? this.findMovement() : Promise.resolve(null),
            ]);
            if (current !== this.attempt) {
                return;
            }
            this.movement.set(found);
            this.missing.set(this.editing && found === null);
            this.initial = found === null ? this.initialValue(accounts) : toFormValue(found, this.timeZone);
            this.model.set({ ...this.initial });
            this.accounts.set(accounts);
            afterNextRender(
                () => {
                    const fields = this.movementForm;
                    (this.policy().descriptionOnly ? fields.description : fields.type)().focusBoundControl();
                },
                { injector: this.injector },
            );
        } catch (error) {
            if (current === this.attempt) {
                this.loadError.set(error);
            }
        }
    }

    private async findMovement(): Promise<Movement | null> {
        const accountId = this.session.params.get("cuenta");
        if (accountId === null || this.editId === null) {
            return null;
        }
        try {
            return await firstValueFrom(this.api.get(accountId, this.editId));
        } catch (error) {
            if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
                return null;
            }
            throw error;
        }
    }

    private initialValue(accounts: readonly Account[]): MovementFormValue {
        const requested = this.session.params.get("cuenta");
        const origin =
            accounts.find((account) => account.id === requested) ??
            (requested === null && accounts.length === 1 ? accounts[0] : undefined);
        const type = typeFromUrl(this.session.params.get("tipo")) ?? "EXPENSE";
        return {
            type: type === "TRANSFER" && accounts.length < 2 ? "EXPENSE" : type,
            amount: "",
            description: "",
            originId: origin?.id ?? "",
            destinationId: "",
            category: "",
            date: todayCivil(this.now(), this.timeZone),
            postedDate: "",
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
        let saved: Movement;
        try {
            if (this.editing && original !== null) {
                saved = await firstValueFrom(
                    this.api.update(
                        original.accountId,
                        original.id,
                        buildUpdateBody(value, original, this.timeZone, this.postedVisible()),
                    ),
                );
            } else {
                saved = await firstValueFrom(
                    this.api.create(
                        value.originId,
                        buildCreateBody(value, this.now(), this.timeZone, this.postedVisible()),
                    ),
                );
            }
        } catch (error) {
            return this.handleError(error, value);
        }
        this.rememberFigures(value, original ?? undefined);
        this.toasts.show({
            variant: "success",
            message: this.editing ? MOVEMENT_TEXTS.updated : MOVEMENT_TEXTS.registered,
        });
        await this.session.complete({ type: "movement-saved", id: saved.id });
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
        if (!(error instanceof ApiError) || isLimitRejection(error)) {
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
        const reason = categoryRejectionOf(error);
        if (reason !== null) {
            void this.categories.refresh();
            this.model.update((current) => ({ ...current, category: "" }));
            return [{ kind: "server", fieldTree: this.movementForm.category, message: CATEGORY_FIELD_TEXTS[reason] }];
        }
        if (error.status === 404) {
            this.formError.set(this.editing ? MOVEMENT_TEXTS.deleteGone : MOVEMENT_TEXTS.accountGone);
            void this.refreshAccounts();
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.movementForm;
            const hidden = hiddenFields(value.type, this.postedVisible());
            // La API nombra el monto y el destino distinto al formulario (centavos y `destinationAccountId`);
            // los campos que el tipo no pinta quedan fuera para no enlazar un error a un control ausente.
            const byApiName = Object.fromEntries(
                Object.entries({
                    amountInCents: fields.amount,
                    description: fields.description,
                    category: fields.category,
                    destinationAccountId: fields.destinationId,
                    date: fields.date,
                    postedDate: fields.postedDate,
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
