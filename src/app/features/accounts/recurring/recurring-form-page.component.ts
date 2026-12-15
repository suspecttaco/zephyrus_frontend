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
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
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
    NumericStepperComponent,
    PageHeaderComponent,
    paneClass,
    parseMoney,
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
import { sortByName, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { CATEGORY_LABELS, MOVEMENT_CATEGORIES } from "../movements/movement-model";
import { RecurringApi } from "./recurring-api.service";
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

const CATEGORY_OPTIONS: SelectOption[] = [
    { value: "", label: RECURRING_TEXTS.noCategory },
    ...MOVEMENT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
];

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-recurring-form-page",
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
        NumericStepperComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="texts.formSubtitle" />

        @if (notFound()) {
            <zx-empty-state icon="search_off" [title]="texts.notFoundTitle" [message]="texts.notFoundMessage">
                <a [class]="secondaryClasses" routerLink="/pagos-recurrentes">{{ texts.backToList }}</a>
            </zx-empty-state>
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (accounts() === null || (edit() && payment() === null)) {
            <zx-skeleton kind="card" [rows]="4" />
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
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">
                                    {{ message }}
                                    @if (showExit()) {
                                        <a
                                            class="ml-gutter-sm inline-flex min-h-11 items-center underline"
                                            routerLink="/pagos-recurrentes"
                                            >{{ texts.backToList }}</a
                                        >
                                    }
                                </zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden">
                    @if (edit()) {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="info" icon="info">{{ texts.editNote }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <zx-text-field
                    [label]="texts.name"
                    [hint]="texts.nameHint"
                    autocomplete="off"
                    [formField]="paymentForm.name"
                />
                <zx-money-field
                    [label]="texts.amount"
                    [large]="true"
                    placeholder="0.00"
                    [formField]="paymentForm.amount"
                />
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-lg text-on-surface">{{ texts.frequency }}</span>
                    <zx-segmented-control
                        [label]="texts.frequency"
                        [options]="frequencyOptions"
                        [formField]="paymentForm.frequency"
                    />
                </div>
                <div class="grid empty:hidden">
                    @if (model().frequency === "WEEKLY") {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col">
                                <zx-select-field
                                    [label]="texts.weekday"
                                    [options]="weekdayOptions"
                                    [formField]="paymentForm.weekday"
                                />
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden">
                    @if (model().frequency === "YEARLY") {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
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
                <div class="grid empty:hidden">
                    @if (model().frequency !== "WEEKLY") {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col gap-gutter-xs">
                                <zx-numeric-stepper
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
                <div class="grid empty:hidden" data-testid="day-note">
                    @if (dayNote(); as note) {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <p class="font-label text-label-md text-on-surface-variant">{{ note }}</p>
                            </div>
                        </div>
                    }
                </div>
                <zx-account-picker
                    [label]="texts.chargeAccount"
                    [accounts]="accountList()"
                    [formField]="paymentForm.accountId"
                />
                <zx-select-field
                    [label]="texts.category"
                    [options]="categoryOptions"
                    [formField]="paymentForm.category"
                />
                <zx-numeric-stepper
                    [label]="texts.processingLabel"
                    [hint]="texts.processingHint"
                    [minValue]="0"
                    [maxValue]="processingMax"
                    [decrementLabel]="texts.dayDown"
                    [incrementLabel]="texts.dayUp"
                    [formField]="paymentForm.processingDays"
                />
                <zx-date-field [label]="texts.startDate" [formField]="paymentForm.startDate" />
                <div class="grid empty:hidden" data-testid="start-note">
                    @if (pastStart()) {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <p class="font-label text-label-md text-on-surface-variant">
                                    {{ texts.pastStartNote }}
                                </p>
                            </div>
                        </div>
                    }
                </div>
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelLink()">{{ texts.cancel }}</a>
                    <button zxButton type="submit" [loading]="paymentForm().submitting()" [loadingLabel]="texts.saving">
                        {{ edit() ? texts.saveChanges : texts.create }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class RecurringFormPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(RecurringApi);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
    private attempt = 0;
    private leaving = false;
    private sending = false;
    private initial: PaymentFormValue | null = null;

    protected readonly texts = RECURRING_TEXTS;
    protected readonly frequencyOptions = FREQUENCY_OPTIONS;
    protected readonly weekdayOptions = WEEKDAY_OPTIONS;
    protected readonly monthOptions = MONTH_OPTIONS;
    protected readonly categoryOptions = CATEGORY_OPTIONS;
    protected readonly processingMax = PROCESSING_MAX_DAYS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly panelClass = paneClass("forward");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly payment = signal<RecurringPayment | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly showExit = signal(false);

    protected readonly edit = computed(() => this.route.snapshot.data["mode"] === "edit");
    protected readonly id = computed(() => this.routeParams().get("id"));
    protected readonly notFound = computed(() => this.edit() && (!isPaymentId(this.id()) || this.missing()));
    protected readonly title = computed(() => (this.edit() ? this.texts.editTitle : this.texts.newTitle));
    protected readonly accountList = computed(() => sortByName(this.accounts() ?? []));
    protected readonly cancelLink = computed(() =>
        this.edit() && isPaymentId(this.id()) ? ["/pagos-recurrentes", this.id() ?? ""] : ["/pagos-recurrentes"],
    );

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

    protected readonly maxDay = computed(() =>
        this.model().frequency === "YEARLY" ? daysInMonthOf(Number(this.model().month)) : 31,
    );
    protected readonly pastStart = computed(() => {
        const start = this.model().startDate;
        return isCivilDate(start) && start < todayCivil(this.now(), this.timeZone);
    });
    protected readonly dayNote = computed(() => {
        const value = this.model();
        if (value.frequency === "MONTHLY" && value.monthDay >= 29) {
            return RECURRING_TEXTS.shortMonthNote;
        }
        return value.frequency === "YEARLY" && value.month === "2" && value.monthDay === 29
            ? RECURRING_TEXTS.leapNote
            : null;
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
        effect(() => {
            this.id();
            untracked(() => void this.load());
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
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
        const id = this.id();
        if (this.edit() && !isPaymentId(id)) {
            return;
        }
        const [accounts, payment] = await Promise.allSettled([
            firstValueFrom(this.accountsApi.list()),
            this.edit() && id !== null ? firstValueFrom(this.api.get(id)) : Promise.resolve(null),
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
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
        this.showExit.set(false);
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
        try {
            const body = buildPaymentBody(this.model());
            const id = this.id();
            const saved =
                this.edit() && id !== null
                    ? await firstValueFrom(this.api.update(id, body))
                    : await firstValueFrom(this.api.create(body));
            this.toasts.show({
                variant: "success",
                message: this.edit() ? RECURRING_TEXTS.saved : RECURRING_TEXTS.created,
            });
            this.leaving = true;
            void this.router.navigate(["/pagos-recurrentes", saved.id], { replaceUrl: true });
            return undefined;
        } catch (error) {
            return this.handleError(error);
        } finally {
            this.sending = false;
        }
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
        if (error.status === 404) {
            this.formError.set(RECURRING_TEXTS.gone);
            this.showExit.set(true);
            void this.refreshAccounts();
            return undefined;
        }
        if (error.status === 409 && error.code === "conflict" && !this.edit()) {
            this.formError.set(RECURRING_TEXTS.limitConflict);
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.paymentForm;
            const byApiName = {
                name: fields.name,
                amountInCents: fields.amount,
                frequency: fields.frequency,
                payDay: this.model().frequency === "WEEKLY" ? fields.weekday : fields.monthDay,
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
