import { Location } from "@angular/common";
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
import { ApiError, describeApiError } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ErrorStateComponent,
    leavePane,
    MoneyFieldComponent,
    paneClass,
    PageHeaderComponent,
    parseMoney,
    SegmentedControlComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type SegmentedOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import {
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
    type CreateAccountBody,
    type AccountFormValue,
} from "./account-model";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_MESSAGES, ACCOUNT_TEXTS } from "./accounts-texts";

type Origin = "lista" | "detalle";

const TYPE_OPTIONS: SegmentedOption[] = (["DEBIT", "CREDIT", "CASH"] as const).map((value) => ({
    value,
    label: TYPE_LABELS[value],
}));

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-account-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-2xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="isEdit ? undefined : texts.formSubtitle" />

        @if (loadError() !== null) {
            <zx-error-state [error]="loadError()" [retryable]="false">
                <a [class]="secondaryClasses" routerLink="/cuentas">{{ texts.backToList }}</a>
            </zx-error-state>
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <div class="grid" data-testid="form-error-panel">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <zx-text-field [label]="texts.name" autocomplete="off" [formField]="accountForm.name" />
                <div class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-lg text-on-surface">{{ texts.type }}</span>
                    <zx-segmented-control [label]="texts.type" [options]="typeOptions" [formField]="accountForm.type" />
                    @if (isEdit) {
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.typeLocked }}</span>
                    }
                </div>
                <div class="grid" data-testid="credit-panel">
                    @if (credit()) {
                        <div [class]="creditPaneClass()" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col gap-gutter-md">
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
                                <div class="flex flex-col gap-gutter-xs">
                                    <span class="font-label text-label-lg text-on-surface">{{
                                        texts.purchaseCycle
                                    }}</span>
                                    <zx-segmented-control
                                        [label]="texts.purchaseCycle"
                                        [options]="cycleOptions()"
                                        [formField]="accountForm.purchaseCycle"
                                    />
                                </div>
                            </div>
                        </div>
                    }
                </div>
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelUrl()">{{ texts.cancel }}</a>
                    <button
                        zxButton
                        type="submit"
                        [blocked]="isEdit && !dirty()"
                        [loading]="accountForm().submitting()"
                        [loadingLabel]="isEdit ? texts.saving : texts.creating"
                    >
                        {{ isEdit ? texts.save : texts.create }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class AccountFormPageComponent {
    private readonly api = inject(AccountsApi);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly accountId = inject(ActivatedRoute).snapshot.paramMap.get("id");
    private readonly origin: Origin;
    private readonly original = signal<Account | null>(null);
    private leaving = false;

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly typeOptions = TYPE_OPTIONS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly isEdit = this.accountId !== null;
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly ready = computed(() => !this.isEdit || this.original() !== null);
    protected readonly title = computed(() =>
        this.isEdit ? ACCOUNT_TEXTS.formEditTitle : ACCOUNT_TEXTS.formCreateTitle,
    );

    private readonly model = signal<AccountFormValue>({ ...EMPTY_FORM });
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
        return JSON.stringify(this.model()) !== JSON.stringify(EMPTY_FORM);
    });
    protected readonly cancelUrl = computed(() =>
        this.isEdit && this.origin === "detalle" ? ["/cuentas", this.accountId] : ["/cuentas"],
    );

    constructor() {
        const state = (this.router.currentNavigation()?.extras.state ?? inject(Location).getState()) as {
            from?: Origin;
        } | null;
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
        this.origin = state?.from === "lista" ? "lista" : "detalle";
        if (this.accountId !== null) {
            void this.loadAccount(this.accountId);
        }
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.dirty();
    }

    private async loadAccount(id: string): Promise<void> {
        try {
            const account = await firstValueFrom(this.api.get(id));
            this.model.set(formFromAccount(account));
            this.original.set(account);
        } catch (error) {
            this.loadError.set(error);
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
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
                this.leave(this.origin === "lista" ? ["/cuentas"] : ["/cuentas", original.id]);
            } else {
                await firstValueFrom(this.api.create(body as CreateAccountBody));
                this.toasts.show({ variant: "success", message: ACCOUNT_TEXTS.created });
                this.leave(["/cuentas"]);
            }
        } catch (error) {
            return this.handleError(error, body, original);
        }
        return undefined;
    }

    private leave(commands: string[]): void {
        this.leaving = true;
        void this.router.navigate(commands, { replaceUrl: true });
    }

    private handleError(error: unknown, body: object, original: Account | null) {
        if (!(error instanceof ApiError)) {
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
