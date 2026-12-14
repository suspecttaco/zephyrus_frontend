import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, availableInCentsOf, describeApiError } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    NumericStepperComponent,
    PageHeaderComponent,
    parseMoney,
    SeenValues,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    ValueFlashDirective,
    type ChipOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, sortByName, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountPickerComponent } from "../movements/account-picker.component";
import {
    buildCreateBody,
    DEFAULT_INSTALLMENTS,
    INSTALLMENT_SHORTCUTS,
    MAX_INSTALLMENTS,
    monthlyFor,
    reservedDebt,
    type InstallmentFormValue,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./installments-texts";

const DESCRIPTION_MAX = 1000;

const SHORTCUT_OPTIONS: ChipOption[] = INSTALLMENT_SHORTCUTS.map((count) => ({
    value: String(count),
    label: INSTALLMENT_TEXTS.shortcut(count),
}));

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-installment-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        NumericStepperComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.routeTitle" [subtitle]="texts.formSubtitle" />

        @if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (accounts() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (cards().length === 0) {
            <zx-empty-state icon="credit_card" [title]="texts.noCardsTitle" [message]="texts.noCardsMessage">
                <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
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
                <zx-account-picker
                    [label]="texts.cardLabel"
                    [accounts]="cards()"
                    [formField]="purchaseForm.accountId"
                />
                <zx-text-field
                    [label]="texts.description"
                    [hint]="texts.descriptionHint"
                    autocomplete="off"
                    [formField]="purchaseForm.description"
                />
                <zx-money-field
                    [label]="texts.total"
                    [large]="true"
                    placeholder="0.00"
                    [formField]="purchaseForm.total"
                />
                <div class="flex flex-col gap-gutter-sm">
                    <zx-numeric-stepper
                        [label]="texts.installments"
                        [minValue]="1"
                        [maxValue]="max"
                        [formField]="purchaseForm.installments"
                    />
                    <zx-chip-group
                        [label]="texts.shortcuts"
                        [options]="shortcuts"
                        [value]="shortcutValue()"
                        (valueChange)="pickShortcut($event)"
                    />
                </div>
                <section
                    class="flex flex-col gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-md"
                    [attr.aria-label]="texts.summaryTitle"
                    aria-live="polite"
                    data-testid="live-summary"
                >
                    @if (monthly(); as monthlyValue) {
                        <p
                            class="w-fit rounded-sm font-title text-title-md text-on-surface"
                            [zxValueFlash]="monthlyValue"
                        >
                            {{ texts.summaryMonthly(model().installments, money(monthlyValue)) }}
                        </p>
                        <p class="w-fit rounded-sm text-body-md text-on-surface" [zxValueFlash]="debt()">
                            {{ texts.reserve(money(debt())) }}
                        </p>
                        @if (rounding() > 0) {
                            <p class="font-label text-label-md text-on-surface-variant">
                                {{ texts.roundingNote(money(rounding())) }}
                            </p>
                        }
                        @if (selectedCard(); as selected) {
                            <p class="text-body-md text-on-surface-variant">
                                {{ texts.creditLine(selected.name, money(available()), money(after())) }}
                            </p>
                        }
                        <div class="grid empty:hidden">
                            @if (after() < 0) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <p
                                            class="flex items-start gap-gutter-xs rounded bg-warning-container px-gutter-sm py-gutter-xs font-label text-label-lg text-on-warning-container"
                                            role="status"
                                        >
                                            <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                                >warning</span
                                            >
                                            <span>{{ texts.exceeds }}</span>
                                        </p>
                                    </div>
                                </div>
                            }
                        </div>
                    } @else {
                        <p class="text-body-md text-on-surface-variant">{{ texts.typeAmount }}</p>
                    }
                </section>
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/tarjetas" [queryParams]="cancelQuery()">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="purchaseForm().submitting()"
                        [loadingLabel]="texts.submitting"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class InstallmentFormPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(InstallmentsApi);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly seen = inject(SeenValues);
    private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
    private attempt = 0;
    private leaving = false;
    private initial: InstallmentFormValue | null = null;

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly shortcuts = SHORTCUT_OPTIONS;
    protected readonly max = MAX_INSTALLMENTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);

    protected readonly model = signal<InstallmentFormValue>({
        accountId: "",
        description: "",
        total: "",
        installments: DEFAULT_INSTALLMENTS,
    });
    protected readonly purchaseForm = form(this.model, (path) => {
        validate(path.accountId, ({ value }) =>
            value() === "" ? { kind: "card", message: INSTALLMENT_TEXTS.cardRequired } : undefined,
        );
        validate(path.description, ({ value }) => {
            const length = value().trim().length;
            if (length === 0) {
                return { kind: "description", message: INSTALLMENT_TEXTS.descriptionRequired };
            }
            return length > DESCRIPTION_MAX
                ? { kind: "descriptionLength", message: INSTALLMENT_TEXTS.descriptionTooLong }
                : undefined;
        });
        validate(path.total, ({ value, valueOf }) => {
            const total = parseMoney(value());
            if (total === null) {
                return { kind: "total", message: INSTALLMENT_TEXTS.amountInvalid };
            }
            const count = valueOf(path.installments);
            return Number.isInteger(count) &&
                count >= 1 &&
                count <= MAX_INSTALLMENTS &&
                monthlyFor(total, count) === null
                ? { kind: "totalSize", message: INSTALLMENT_TEXTS.amountTooLarge }
                : undefined;
        });
        validate(path.installments, ({ value }) =>
            Number.isInteger(value()) && value() >= 1 && value() <= MAX_INSTALLMENTS
                ? undefined
                : { kind: "installments", message: INSTALLMENT_TEXTS.installmentsInvalid },
        );
    });

    protected readonly cards = computed(() => sortByName((this.accounts() ?? []).filter((a) => isCredit(a.type))));
    protected readonly selectedCard = computed(() => this.cards().find((a) => a.id === this.model().accountId) ?? null);
    private readonly totalCents = computed(() => parseMoney(this.model().total));
    protected readonly monthly = computed(() => {
        const total = this.totalCents();
        return total === null ? null : monthlyFor(total, this.model().installments);
    });
    protected readonly debt = computed(() => reservedDebt(this.monthly() ?? 0, this.model().installments));
    protected readonly rounding = computed(() => this.debt() - (this.totalCents() ?? 0));
    protected readonly available = computed(() => this.selectedCard()?.availableCreditInCents ?? 0);
    protected readonly after = computed(() => this.available() - this.debt());
    protected readonly shortcutValue = computed(() => String(this.model().installments));
    protected readonly cancelQuery = computed(() => {
        const origin = this.query.get("cuenta");
        return origin !== null && this.cards().some((card) => card.id === origin) ? { cuenta: origin } : {};
    });

    constructor() {
        void this.load();
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected pickShortcut(value: string): void {
        this.model.update((current) => ({ ...current, installments: Number(value) }));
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
            if (current !== this.attempt) {
                return;
            }
            const cards = sortByName(accounts.filter((a) => isCredit(a.type)));
            const requested = this.query.get("cuenta");
            const preselected = cards.find((a) => a.id === requested) ?? (cards.length === 1 ? cards[0] : undefined);
            this.initial = {
                accountId: preselected?.id ?? "",
                description: "",
                total: "",
                installments: DEFAULT_INSTALLMENTS,
            };
            this.model.set({ ...this.initial });
            this.accounts.set(accounts);
        } catch (error) {
            if (current === this.attempt) {
                this.loadError.set(error);
            }
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
        const succeeded = await submit(this.purchaseForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.purchaseForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.purchaseForm);
        }
    }

    private async send() {
        const value = this.model();
        const body = buildCreateBody(value);
        let created;
        try {
            created = await firstValueFrom(this.api.create(body));
        } catch (error) {
            return this.handleError(error, value);
        }
        this.rememberFigures(value.accountId);
        this.toasts.show({ variant: "success", message: INSTALLMENT_TEXTS.registered });
        this.leaving = true;
        void this.router.navigate(["/tarjetas", created.id], { replaceUrl: true });
        return undefined;
    }

    private rememberFigures(accountId: string): void {
        const card = this.cards().find((item) => item.id === accountId);
        if (card) {
            this.seen.remember(`${card.id}:available`, card.availableCreditInCents);
        }
    }

    private async refreshAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            return;
        }
    }

    private handleError(error: unknown, value: InstallmentFormValue) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409) {
            void this.refreshAccounts();
            if (error.code === "credit_limit_exceeded") {
                const available = availableInCentsOf(error);
                const debt = reservedDebt(
                    monthlyFor(parseMoney(value.total) ?? 0, value.installments) ?? 0,
                    value.installments,
                );
                this.formError.set(
                    INSTALLMENT_TEXTS.creditLimit(
                        this.selectedCard()?.name ?? "",
                        formatMoney(debt),
                        available === null ? null : formatMoney(available),
                    ),
                );
                return [
                    { kind: "server", fieldTree: this.purchaseForm.total, message: INSTALLMENT_TEXTS.creditLimitField },
                ];
            }
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 422) {
            this.formError.set(INSTALLMENT_TEXTS.invalidCard);
            void this.refreshAccounts();
            return undefined;
        }
        if (error.status === 400 && error.details.length > 0) {
            const fields = this.purchaseForm;
            const byApiName = {
                accountId: fields.accountId,
                description: fields.description,
                totalAmountInCents: fields.total,
                totalInstallments: fields.installments,
                monthlyPaymentInCents: fields.installments,
            } as unknown as FieldTree<unknown>;
            const bound = bindServerErrors(error, byApiName, INSTALLMENT_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(INSTALLMENT_TEXTS.reviewData);
            }
            return bound.errors;
        }
        if (error.status === 400) {
            this.formError.set(INSTALLMENT_TEXTS.reviewData);
            return undefined;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
