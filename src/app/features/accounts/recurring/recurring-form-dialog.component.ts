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
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { ApiError, categoryRejectionOf, describeApiError } from "@app/core/api";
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
    NumericStepperComponent,
    paneClass,
    parseMoney,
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
import { sortByName, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountChoiceGroupComponent } from "../movements/account-choice-group.component";
import {
    CATEGORIES_LOAD_ERROR,
    CATEGORY_FIELD_TEXTS,
    injectPersonalCategories,
    keptOptions,
    selectOptions,
} from "@app/core/categories";
import { RecurringApi } from "./recurring-api.service";
import { RecurringFormSkeletonComponent } from "./recurring-form-skeleton.component";
import {
    adjustSchedule,
    buildPaymentBody,
    daysInMonthOf,
    emptyPaymentForm,
    FREQUENCIES,
    NAME_MAX,
    payDayBounds,
    paymentToFormValue,
    PROCESSING_MAX_DAYS,
    type PaymentFormValue,
    type RecurringPayment,
} from "./recurring-model";
import { isPaymentId } from "./recurring-params";
import { RECURRING_MESSAGES, RECURRING_TEXTS } from "./recurring-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const FREQUENCY_OPTIONS: SegmentedOption[] = FREQUENCIES.map((value) => ({
    value,
    label: RECURRING_TEXTS.frequencyLabels[value],
}));

const WEEKDAY_OPTIONS: SelectOption[] = RECURRING_TEXTS.weekdays.map((label, index) => ({
    value: String(index + 1),
    label,
}));

const MONTH_OPTIONS: SelectOption[] = RECURRING_TEXTS.months.map((label, index) => ({
    value: String(index + 1),
    label,
}));

const NOTE =
    "flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container px-gutter-md py-gutter-xs";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-recurring-form-dialog",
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
        NumericStepperComponent,
        RecurringFormSkeletonComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title" [subtitle]="texts.formSubtitle">
            @if (notFound()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                />
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (accounts() === null || (editing && payment() === null)) {
                <zx-recurring-form-skeleton />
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
                    class="zx-content-in flex flex-col"
                    [class]="editing ? 'gap-gutter-sm' : 'gap-gutter-md'"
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
                    @if (editing) {
                        <div [class]="note" role="status" data-testid="edit-note">
                            <span class="material-symbols-outlined shrink-0 text-[18px] text-primary" aria-hidden="true"
                                >info</span
                            >
                            <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                                {{ texts.editNote }}
                            </p>
                        </div>
                    }
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <zx-text-field
                            [label]="texts.name"
                            [hint]="texts.nameHint"
                            [placeholder]="texts.namePlaceholder"
                            autocomplete="off"
                            [formField]="paymentForm.name"
                        />
                        <zx-money-field [label]="texts.amount" [formField]="paymentForm.amount" />
                    </div>
                    <div class="grid grid-cols-1 items-end gap-gutter-md sm:grid-cols-3">
                        <div class="flex flex-col gap-gutter-xs sm:col-span-2">
                            <span class="font-label text-label-lg text-on-surface">{{ texts.frequency }}</span>
                            <zx-segmented-control
                                [label]="texts.frequency"
                                size="md"
                                [options]="frequencyOptions"
                                [formField]="paymentForm.frequency"
                            />
                        </div>
                        <div class="grid empty:hidden" data-testid="day-panel">
                            @if (isWeekly()) {
                                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                    <div class="flex min-h-0 flex-col">
                                        <zx-select-field
                                            [label]="texts.weekday"
                                            [options]="weekdayOptions"
                                            [formField]="paymentForm.weekday"
                                        />
                                    </div>
                                </div>
                            } @else {
                                <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                    <div class="flex min-h-0 flex-col">
                                        <zx-numeric-stepper
                                            look="flat"
                                            [label]="texts.monthDay"
                                            [minValue]="1"
                                            [maxValue]="maxDay()"
                                            [decrementLabel]="texts.dayDown"
                                            [incrementLabel]="texts.dayUp"
                                            [formField]="paymentForm.monthDay"
                                        />
                                    </div>
                                </div>
                            }
                        </div>
                    </div>
                    <div class="grid empty:hidden" data-testid="month-panel">
                        @if (isYearly()) {
                            <div [class]="panelClass()" (animate.leave)="leaveBackward($event)">
                                <div class="flex min-h-0 flex-col">
                                    <zx-select-field
                                        [label]="texts.month"
                                        [options]="monthOptions"
                                        [formField]="paymentForm.month"
                                    />
                                </div>
                            </div>
                        }
                    </div>
                    <zx-account-choice-group
                        [label]="texts.chargeAccount"
                        [accounts]="accountList()"
                        [compact]="phone()"
                        [formField]="paymentForm.accountId"
                    />
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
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
                                [label]="texts.category"
                                [options]="categoryOptions()"
                                [formField]="paymentForm.category"
                            />
                        }
                        <zx-date-field [label]="texts.startDate" [formField]="paymentForm.startDate" />
                    </div>
                    <zx-numeric-stepper
                        look="flat"
                        [label]="texts.processingLabel"
                        [hint]="texts.processingHint"
                        [minValue]="0"
                        [maxValue]="processingMax"
                        [decrementLabel]="texts.processingDown"
                        [incrementLabel]="texts.processingUp"
                        [formField]="paymentForm.processingDays"
                    />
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
                        [loading]="paymentForm().submitting()"
                        [loadingLabel]="texts.saving"
                        [blocked]="limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ editing ? texts.saveChanges : texts.create }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class RecurringFormDialogComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(RecurringApi);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private sending = false;
    private initial: PaymentFormValue | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly phone = this.session.mobile;
    protected readonly paymentId = this.session.params.get("id");
    protected readonly editing = this.paymentId !== null;
    protected readonly texts = RECURRING_TEXTS;
    protected readonly title = this.editing ? RECURRING_TEXTS.editTitle : RECURRING_TEXTS.newTitle;
    protected readonly formId = "zx-recurring-form";
    protected readonly note = NOTE;
    protected readonly frequencyOptions = FREQUENCY_OPTIONS;
    protected readonly weekdayOptions = WEEKDAY_OPTIONS;
    protected readonly monthOptions = MONTH_OPTIONS;
    protected readonly categories = injectPersonalCategories("open");
    protected readonly categoriesError = CATEGORIES_LOAD_ERROR;
    protected readonly processingMax = PROCESSING_MAX_DAYS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly cancelClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg! max-sm:flex-1`;
    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly payment = signal<RecurringPayment | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(false);
    protected readonly formError = signal<string | null>(null);
    private readonly animate = signal(false);

    protected readonly model = signal<PaymentFormValue>(emptyPaymentForm("2000-01-01"));
    protected readonly paymentForm = form(this.model, (path) => {
        validate(path.name, ({ value }) => {
            const length = value().trim().length;
            if (length === 0) {
                return { kind: "name", message: RECURRING_TEXTS.nameRequired };
            }
            return length > NAME_MAX ? { kind: "nameLength", message: RECURRING_TEXTS.nameTooLong } : undefined;
        });
        validate(path.amount, ({ value }) =>
            parseMoney(value()) === null ? { kind: "amount", message: RECURRING_TEXTS.amountInvalid } : undefined,
        );
        validate(path.monthDay, ({ value, valueOf }) => {
            const frequency = valueOf(path.frequency);
            if (frequency === "WEEKLY") {
                return undefined;
            }
            const bounds = payDayBounds(frequency, Number(valueOf(path.month)));
            const day = value();
            return Number.isInteger(day) && day >= bounds.min && day <= bounds.max
                ? undefined
                : { kind: "monthDay", message: RECURRING_TEXTS.dayInvalid(bounds.max) };
        });
        validate(path.accountId, ({ value }) =>
            value() === "" ? { kind: "account", message: RECURRING_TEXTS.accountRequired } : undefined,
        );
        validate(path.processingDays, ({ value }) =>
            Number.isInteger(value()) && value() >= 0 && value() <= PROCESSING_MAX_DAYS
                ? undefined
                : { kind: "processing", message: RECURRING_TEXTS.processingInvalid },
        );
        validate(path.startDate, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "startDate", message: RECURRING_TEXTS.dateInvalid },
        );
    });

    protected readonly accountList = computed(() => sortByName(this.accounts() ?? []));
    protected readonly categoryOptions = computed<SelectOption[]>(() => {
        const list = this.categories.list();
        const options = selectOptions(list.items, this.payment()?.category ?? null);
        return [
            { value: "", label: RECURRING_TEXTS.noCategory },
            ...keptOptions(options, list.status, this.model().category),
        ];
    });
    protected readonly frequency = computed(() => this.model().frequency);
    protected readonly isWeekly = computed(() => this.frequency() === "WEEKLY");
    protected readonly isYearly = computed(() => this.frequency() === "YEARLY");
    protected readonly notFound = computed(() => this.editing && (!isPaymentId(this.paymentId) || this.missing()));
    protected readonly maxDay = computed(() => (this.isYearly() ? daysInMonthOf(Number(this.model().month)) : 31));
    protected readonly showForm = computed(
        () =>
            !this.notFound() &&
            this.loadError() === null &&
            this.accounts() !== null &&
            (!this.editing || this.payment() !== null) &&
            this.accountList().length > 0,
    );
    // El primer pintado no anima: solo los cambios de frecuencia posteriores.
    protected readonly panelClass = computed(() => paneClass(this.animate() ? "forward" : null));

    protected readonly limit = limitUsage({
        resources: ["recurring_payments"],
        enabled: () => !this.editing,
        writes: true,
    });

    constructor() {
        effect(() => {
            const value = this.model();
            const adjusted = adjustSchedule(value);
            if (adjusted !== value) {
                untracked(() => {
                    this.model.set(adjusted);
                });
            }
        });
        let seenFrequency = false;
        effect(() => {
            this.frequency();
            if (this.accounts() === null) {
                return;
            }
            untracked(() => {
                if (seenFrequency) {
                    this.animate.set(true);
                }
                seenFrequency = true;
            });
        });
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.missing.set(false);
        this.accounts.set(null);
        this.payment.set(null);
        const id = this.paymentId;
        if (this.editing && !isPaymentId(id)) {
            return;
        }
        const [accounts, payment] = await Promise.allSettled([
            firstValueFrom(this.accountsApi.list()),
            this.editing && id !== null ? firstValueFrom(this.api.get(id)) : Promise.resolve(null),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (accounts.status === "rejected") {
            this.loadError.set(accounts.reason);
            return;
        }
        if (payment.status === "rejected") {
            if (payment.reason instanceof ApiError && payment.reason.status === 404) {
                this.missing.set(true);
            } else {
                this.loadError.set(payment.reason);
            }
            return;
        }
        const today = todayCivil(this.now(), this.timeZone);
        const base =
            payment.value === null
                ? { ...emptyPaymentForm(today), accountId: accounts.value.length === 1 ? accounts.value[0].id : "" }
                : paymentToFormValue(payment.value);
        this.initial = base;
        this.model.set({ ...base });
        this.payment.set(payment.value);
        this.accounts.set(accounts.value);
        afterNextRender(
            () => {
                this.paymentForm.name().focusBoundControl();
            },
            { injector: this.injector },
        );
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.paymentForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.paymentForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.paymentForm);
        }
    }

    private async send() {
        if (this.sending) {
            return undefined;
        }
        this.sending = true;
        let saved: RecurringPayment;
        try {
            const body = buildPaymentBody(this.model());
            const id = this.paymentId;
            saved =
                this.editing && id !== null
                    ? await firstValueFrom(this.api.update(id, body))
                    : await firstValueFrom(this.api.create(body));
        } catch (error) {
            return this.handleError(error);
        } finally {
            this.sending = false;
        }
        this.toasts.show({
            variant: "success",
            message: this.editing ? RECURRING_TEXTS.saved : RECURRING_TEXTS.created,
        });
        await this.session.complete({ type: "recurring-saved", id: saved.id });
        return undefined;
    }

    private async refreshAccounts(): Promise<void> {
        try {
            const accounts = await firstValueFrom(this.accountsApi.list());
            this.accounts.set(accounts);
            if (!accounts.some((account) => account.id === this.model().accountId)) {
                this.model.update((value) => ({ ...value, accountId: "" }));
            }
        } catch {
            return;
        }
    }

    private handleError(error: unknown) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        const reason = categoryRejectionOf(error);
        if (reason !== null) {
            void this.categories.refresh();
            this.model.update((current) => ({ ...current, category: "" }));
            return [{ kind: "server", fieldTree: this.paymentForm.category, message: CATEGORY_FIELD_TEXTS[reason] }];
        }
        if (error.status === 404) {
            this.formError.set(RECURRING_TEXTS.gone);
            void this.refreshAccounts();
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.paymentForm;
            const byApiName = {
                name: fields.name,
                amountInCents: fields.amount,
                frequency: fields.frequency,
                payDay: this.isWeekly() ? fields.weekday : fields.monthDay,
                payMonth: fields.month,
                accountId: fields.accountId,
                category: fields.category,
                processingDays: fields.processingDays,
                startDate: fields.startDate,
            } as unknown as FieldTree<unknown>;
            const bound = bindServerErrors(error, byApiName, RECURRING_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(RECURRING_TEXTS.reviewData);
            }
            return bound.errors;
        }
        this.formError.set(error.status === 400 ? RECURRING_TEXTS.reviewData : describeApiError(error));
        return undefined;
    }
}
