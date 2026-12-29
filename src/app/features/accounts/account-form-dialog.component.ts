import {
    ChangeDetectionStrategy,
    Component,
    Injector,
    afterNextRender,
    computed,
    effect,
    inject,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { disabled, form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiError, describeApiError, isLimitRejection } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    paneClass,
    parseMoney,
    SegmentedControlComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
    type SegmentedOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import {
    ACCOUNT_TYPES,
    buildCreateBody,
    buildUpdateBody,
    CUT_OFF_RANGE,
    EMPTY_FORM,
    formFromAccount,
    hasChanges,
    isCredit,
    PAYMENT_DAYS_RANGE,
    parseIntegerInRange,
    TYPE_LABELS,
    type Account,
    type AccountFormValue,
    type AccountType,
    type CreateAccountBody,
} from "./account-model";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_MESSAGES, ACCOUNT_TEXTS } from "./accounts-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const TYPE_OPTIONS: SegmentedOption[] = (["DEBIT", "CREDIT", "CASH"] as const).map((value) => ({
    value,
    label: TYPE_LABELS[value],
}));

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

function presetType(value: string | null): AccountType {
    return ACCOUNT_TYPES.find((type) => type === value) ?? EMPTY_FORM.type;
}

@Component({
    selector: "zx-account-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        MoneyFieldComponent,
        SegmentedControlComponent,
        SkeletonComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title()" [subtitle]="subtitle()">
            @if (loadError() !== null) {
                <zx-error-state [error]="loadError()" [retryable]="false">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (!ready()) {
                <zx-skeleton kind="card" [rows]="4" />
            } @else {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-lg"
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
                    <zx-text-field
                        [label]="texts.name"
                        [placeholder]="texts.namePlaceholder"
                        autocomplete="off"
                        data-autofocus
                        [formField]="accountForm.name"
                    />
                    <div class="flex flex-col gap-gutter-sm">
                        <span class="font-label text-label-lg text-on-surface">{{ texts.type }}</span>
                        <zx-segmented-control
                            [label]="texts.type"
                            [options]="typeOptions"
                            [formField]="accountForm.type"
                        />
                        @if (isEdit) {
                            <span class="font-label text-label-sm text-on-surface-variant">{{ texts.typeLocked }}</span>
                        }
                    </div>
                    <div class="grid empty:hidden" data-testid="credit-panel">
                        @if (credit()) {
                            <div [class]="creditPaneClass()" (animate.leave)="leaveBackward($event)">
                                <div class="flex min-h-0 flex-col gap-gutter-lg">
                                    <zx-money-field
                                        [label]="texts.limit"
                                        [hint]="texts.limitHint"
                                        [formField]="accountForm.limit"
                                    />
                                    <div class="grid gap-gutter-md sm:grid-cols-2">
                                        <zx-text-field
                                            [label]="texts.cutOffDay"
                                            [hint]="texts.cutOffDayHint"
                                            inputmode="numeric"
                                            autocomplete="off"
                                            [formField]="accountForm.cutOffDay"
                                        />
                                        <zx-text-field
                                            [label]="texts.paymentDueDays"
                                            [hint]="texts.paymentDueDaysHint"
                                            inputmode="numeric"
                                            autocomplete="off"
                                            [formField]="accountForm.paymentDueDays"
                                        />
                                    </div>
                                    <div class="flex flex-col gap-gutter-sm">
                                        <span class="font-label text-label-lg text-on-surface">{{
                                            texts.purchaseCycle
                                        }}</span>
                                        <zx-segmented-control
                                            [label]="texts.purchaseCycle"
                                            size="md"
                                            [options]="cycleOptions()"
                                            [formField]="accountForm.purchaseCycle"
                                        />
                                    </div>
                                </div>
                            </div>
                        }
                    </div>
                    <zx-limit-notice [usage]="limit" />
                </form>
            }
            @if (ready()) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        [attr.form]="formId"
                        [blocked]="(isEdit && !dirty()) || limit.full()"
                        [loading]="accountForm().submitting()"
                        [loadingLabel]="isEdit ? texts.saving : texts.creating"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ isEdit ? texts.save : texts.create }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class AccountFormDialogComponent {
    private readonly api = inject(AccountsApi);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly accountId = this.session.params.get("id");
    private readonly original = signal<Account | null>(null);
    private readonly initial: AccountFormValue = {
        ...EMPTY_FORM,
        type: presetType(this.session.params.get("tipo")),
    };

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly typeOptions = TYPE_OPTIONS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly formId = "zx-account-form";
    protected readonly isEdit = this.accountId !== null;
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly ready = computed(() => !this.isEdit || this.original() !== null);
    protected readonly title = computed(() =>
        this.isEdit ? ACCOUNT_TEXTS.formEditTitle : ACCOUNT_TEXTS.formCreateTitle,
    );
    protected readonly subtitle = computed(() =>
        this.isEdit ? ACCOUNT_TEXTS.formEditSubtitle : ACCOUNT_TEXTS.formSubtitle,
    );

    private readonly model = signal<AccountFormValue>({ ...this.initial });
    protected readonly accountForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? { kind: "required", message: ACCOUNT_TEXTS.nameRequired } : undefined,
        );
        validate(path.limit, ({ value, valueOf }) =>
            isCredit(valueOf(path.type)) && parseMoney(value()) === null
                ? { kind: "limit", message: ACCOUNT_TEXTS.limitRequired }
                : undefined,
        );
        validate(path.cutOffDay, ({ value, valueOf }) =>
            isCredit(valueOf(path.type)) && parseIntegerInRange(value(), CUT_OFF_RANGE.min, CUT_OFF_RANGE.max) === null
                ? { kind: "cutOffDay", message: ACCOUNT_TEXTS.cutOffRequired }
                : undefined,
        );
        validate(path.paymentDueDays, ({ value, valueOf }) =>
            isCredit(valueOf(path.type)) &&
            value().trim() !== "" &&
            parseIntegerInRange(value(), PAYMENT_DAYS_RANGE.min, PAYMENT_DAYS_RANGE.max) === null
                ? { kind: "paymentDueDays", message: ACCOUNT_TEXTS.paymentDaysInvalid }
                : undefined,
        );
        disabled(path.type, { when: () => this.isEdit });
    });
    protected readonly credit = computed(() => isCredit(this.model().type));
    private readonly animateCredit = signal(false);
    protected readonly creditPaneClass = computed(() => paneClass(this.animateCredit() ? "forward" : null));
    protected readonly cycleOptions = computed<SegmentedOption[]>(() => [
        { value: "NEXT", label: ACCOUNT_TEXTS.cycleNext },
        {
            value: "CLOSING",
            label: ACCOUNT_TEXTS.cycleClosing,
            disabled: parseIntegerInRange(this.model().cutOffDay, CUT_OFF_RANGE.min, CUT_OFF_RANGE.max) === null,
        },
    ]);
    protected readonly dirty = computed(() => {
        const original = this.original();
        if (original) {
            return hasChanges(this.model(), original);
        }
        return JSON.stringify(this.model()) !== JSON.stringify(this.initial);
    });

    protected readonly limit = limitUsage({
        resources: ["accounts"],
        enabled: () => !this.isEdit,
        writes: true,
    });

    constructor() {
        let seen = false;
        effect(() => {
            this.credit();
            if (!this.ready()) {
                return;
            }
            if (seen) {
                untracked(() => {
                    this.animateCredit.set(true);
                });
            }
            seen = true;
        });
        if (this.accountId !== null) {
            void this.loadAccount(this.accountId);
        }
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    private async loadAccount(id: string): Promise<void> {
        try {
            const account = await firstValueFrom(this.api.get(id));
            this.model.set(formFromAccount(account));
            this.original.set(account);
            afterNextRender(
                () => {
                    this.accountForm.name().focusBoundControl();
                },
                { injector: this.injector },
            );
        } catch (error) {
            this.loadError.set(error);
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.isEdit && !this.dirty()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.accountForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.accountForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.accountForm);
        }
    }

    private async send() {
        const original = this.original();
        const body = original ? buildUpdateBody(this.model(), original) : buildCreateBody(this.model());
        try {
            if (original && this.accountId !== null) {
                await firstValueFrom(this.api.update(this.accountId, body));
                this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.updated });
                await this.session.complete({ type: "account-saved", id: original.id });
            } else {
                const created = await firstValueFrom(this.api.create(body as CreateAccountBody));
                this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.created });
                await this.session.complete({ type: "account-saved", id: created.id });
            }
        } catch (error) {
            return this.handleError(error, body, original);
        }
        return undefined;
    }

    private handleError(error: unknown, body: object, original: Account | null) {
        if (!(error instanceof ApiError) || isLimitRejection(error)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409 && original && isCredit(original.type) && "creditLimitInCents" in body) {
            return [{ kind: "server", fieldTree: this.accountForm.limit, message: ACCOUNT_TEXTS.limitBelowDebt }];
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.accountForm;
            // La API nombra el límite como creditLimitInCents; el formulario lo guarda en pesos como `limit`.
            const byApiName = {
                name: fields.name,
                creditLimitInCents: fields.limit,
                cutOffDay: fields.cutOffDay,
                paymentDueDays: fields.paymentDueDays,
            } as unknown as FieldTree<unknown>;
            const bound = bindServerErrors(error, byApiName, ACCOUNT_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(describeApiError(error));
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
