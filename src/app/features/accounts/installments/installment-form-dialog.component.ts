import { DIALOG_DATA } from "@angular/cdk/dialog";
import { NgTemplateOutlet } from "@angular/common";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    linkedSignal,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { ApiError, availableInCentsOf, describeApiError } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    currencySymbol,
    EmptyStateComponent,
    ErrorStateComponent,
    formatCurrency,
    formatLocale,
    formatMoney,
    leavePane,
    ModalFrameComponent,
    parseMoney,
    SeenValues,
    ToastService,
    ValueFlashDirective,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, sortByName, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { InstallmentCardChoiceComponent } from "./installment-card-choice.component";
import { InstallmentFormSkeletonComponent } from "./installment-form-skeleton.component";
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

const FIELD =
    "w-full min-h-11 rounded border bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface " +
    "placeholder:text-outline transition-colors duration-state-change focus:border-primary focus:outline-none";
const BUTTON =
    "flex h-11 w-11 items-center justify-center rounded border font-label text-title-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL =
    "min-h-11 whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-installment-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        InstallmentCardChoiceComponent,
        InstallmentFormSkeletonComponent,
        ModalFrameComponent,
        NgTemplateOutlet,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.routeTitle" [subtitle]="subtitle()">
            @if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (accounts() === null) {
                <zx-installment-form-skeleton [withCards]="requestedCard === null" />
            } @else if (cards().length === 0) {
                <zx-empty-state icon="credit_card" [title]="texts.noCardsTitle" [message]="texts.noCardsMessage">
                    <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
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
                    <zx-installment-card-choice
                        [label]="texts.cardLabel"
                        [cards]="cards()"
                        [locked]="fixedCard() !== null"
                        [formField]="purchaseForm.accountId"
                    />
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <div class="flex flex-col gap-gutter-xs" data-autofocus>
                            <label [for]="descriptionId" class="font-label text-label-lg text-on-surface">{{
                                texts.description
                            }}</label>
                            <input
                                [id]="descriptionId"
                                type="text"
                                autocomplete="off"
                                [class]="fieldClasses(purchaseForm.description)"
                                [attr.placeholder]="texts.descriptionPlaceholder"
                                [attr.aria-invalid]="invalid(purchaseForm.description) ? 'true' : null"
                                [attr.aria-describedby]="describedBy(purchaseForm.description, descriptionId)"
                                [formField]="purchaseForm.description"
                            />
                            <span
                                [id]="descriptionId + '-hint'"
                                class="font-label text-label-sm text-on-surface-variant"
                                >{{ texts.descriptionHint }}</span
                            >
                            <ng-container
                                [ngTemplateOutlet]="errorList"
                                [ngTemplateOutletContext]="{
                                    messages: descriptionMessages(),
                                    id: descriptionId + '-errors',
                                }"
                            />
                        </div>
                        <div class="flex flex-col gap-gutter-xs">
                            <label [for]="totalId" class="font-label text-label-lg text-on-surface">{{
                                texts.total
                            }}</label>
                            <div class="relative flex items-center">
                                <span
                                    class="pointer-events-none absolute left-gutter-md font-mono text-mono-md text-on-surface-variant"
                                    aria-hidden="true"
                                    >{{ symbol }}</span
                                >
                                <input
                                    [id]="totalId"
                                    type="text"
                                    inputmode="decimal"
                                    autocomplete="off"
                                    [class]="
                                        fieldClasses(purchaseForm.total) + ' pl-8 font-mono text-mono-md tabular-nums'
                                    "
                                    [attr.placeholder]="texts.totalPlaceholder"
                                    [attr.aria-invalid]="invalid(purchaseForm.total) ? 'true' : null"
                                    [attr.aria-describedby]="describedBy(purchaseForm.total, totalId)"
                                    [formField]="purchaseForm.total"
                                />
                            </div>
                            <ng-container
                                [ngTemplateOutlet]="errorList"
                                [ngTemplateOutletContext]="{
                                    messages: totalMessages(),
                                    id: totalId + '-errors',
                                }"
                            />
                        </div>
                    </div>
                    <div class="flex flex-col gap-gutter-sm">
                        <span class="font-label text-label-lg text-on-surface">{{ texts.installments }}</span>
                        <div class="flex flex-wrap items-center gap-gutter-sm">
                            <div class="inline-flex items-center gap-gutter-xs">
                                <button
                                    type="button"
                                    [class]="
                                        stepClasses +
                                        ' border-outline-variant bg-surface text-on-surface hover:bg-surface-container'
                                    "
                                    [attr.aria-label]="texts.decreaseInstallments"
                                    (click)="stepBy(-1)"
                                >
                                    −
                                </button>
                                <input
                                    type="text"
                                    inputmode="numeric"
                                    autocomplete="off"
                                    class="min-h-11 w-16 rounded border bg-surface-container-low text-center font-mono text-mono-md tabular-nums text-on-surface transition-colors duration-state-change focus:border-primary focus:outline-none"
                                    [class]="installmentsInvalid() ? 'border-error' : 'border-outline-variant'"
                                    [id]="monthsId"
                                    [attr.aria-label]="texts.installmentsInput"
                                    [attr.aria-invalid]="installmentsInvalid() ? 'true' : null"
                                    [attr.aria-describedby]="installmentsInvalid() ? monthsId + '-errors' : null"
                                    [value]="monthsText()"
                                    (input)="onMonthsInput($event)"
                                    (blur)="commitMonths()"
                                    (keydown)="onMonthsKeydown($event)"
                                />
                                <button
                                    type="button"
                                    [class]="
                                        stepClasses + ' border-primary bg-primary text-on-primary hover:opacity-95'
                                    "
                                    [attr.aria-label]="texts.increaseInstallments"
                                    (click)="stepBy(1)"
                                >
                                    +
                                </button>
                            </div>
                            <div
                                class="flex flex-wrap items-center gap-gutter-xs"
                                role="group"
                                [attr.aria-label]="texts.shortcuts"
                            >
                                @for (count of shortcuts; track count) {
                                    <button
                                        type="button"
                                        [class]="pillClasses(count)"
                                        [attr.aria-pressed]="model().installments === count ? 'true' : 'false'"
                                        (click)="pickShortcut(count)"
                                    >
                                        {{ texts.shortcut(count) }}
                                    </button>
                                }
                            </div>
                        </div>
                        <ng-container
                            [ngTemplateOutlet]="errorList"
                            [ngTemplateOutletContext]="{
                                messages: installmentMessages(),
                                id: monthsId + '-errors',
                            }"
                        />
                        <div
                            class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container p-gutter-md"
                            [attr.aria-label]="texts.summaryTitle"
                            aria-live="polite"
                            data-testid="live-summary"
                        >
                            @if (monthly(); as monthlyValue) {
                                <p
                                    class="w-fit rounded-sm font-body text-body-md tabular-nums text-on-surface-variant"
                                    [zxValueFlash]="monthlyValue"
                                >
                                    {{ texts.summaryMonthly(model().installments, money(monthlyValue)) }}
                                </p>
                                <p
                                    class="w-fit rounded-sm font-body text-body-md tabular-nums text-on-surface-variant"
                                    [zxValueFlash]="debt()"
                                >
                                    {{ texts.reserve(money(debt())) }}
                                </p>
                                <div class="grid empty:hidden">
                                    @if (exceeds()) {
                                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                            <div class="min-h-0">
                                                <p
                                                    class="flex items-start gap-gutter-xs rounded bg-warning-container px-gutter-sm py-gutter-xs font-label text-label-lg text-on-warning-container"
                                                    role="status"
                                                >
                                                    <span
                                                        class="material-symbols-outlined text-title-md"
                                                        aria-hidden="true"
                                                        >warning</span
                                                    >
                                                    <span>{{ texts.exceeds }}</span>
                                                </p>
                                            </div>
                                        </div>
                                    }
                                </div>
                            } @else {
                                <p class="font-body text-body-md tabular-nums text-on-surface-variant">
                                    {{ texts.typeAmount }}
                                </p>
                            }
                        </div>
                    </div>
                </form>
            }
            @if (accounts() !== null && cards().length > 0 && loadError() === null) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        [attr.form]="formId"
                        [loading]="purchaseForm().submitting()"
                        [loadingLabel]="texts.submitting"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>

        <ng-template #errorList let-messages="messages" let-id="id">
            @if (messages.length > 0) {
                <ul [id]="id" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                    @for (message of messages; track message) {
                        <li class="flex items-start gap-gutter-xs font-label text-label-md text-error">
                            <span class="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true"
                                >error</span
                            >
                            <span>{{ message }}</span>
                        </li>
                    }
                </ul>
            }
        </ng-template>
    `,
})
export class InstallmentFormDialogComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(InstallmentsApi);
    private readonly toasts = inject(ToastService);
    private readonly seen = inject(SeenValues);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private initial: InstallmentFormValue | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly requestedCard = this.session.params.get("id");
    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly shortcuts = INSTALLMENT_SHORTCUTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg!`;
    protected readonly stepClasses = BUTTON;
    protected readonly symbol = currencySymbol(formatCurrency(), formatLocale());
    protected readonly formId = "zx-installment-form";
    protected readonly descriptionId = "zx-installment-description";
    protected readonly totalId = "zx-installment-total";
    protected readonly monthsId = "zx-installment-months";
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
    // Abierta desde una tarjeta, esta viene elegida y no se muestra la lista de opciones.
    protected readonly fixedCard = computed(() => this.cards().find((a) => a.id === this.requestedCard) ?? null);
    private readonly selectedCard = computed(() => this.cards().find((a) => a.id === this.model().accountId) ?? null);
    protected readonly subtitle = computed(() =>
        this.selectedCard()?.cutOffDay ? INSTALLMENT_TEXTS.formSubtitleCycle : INSTALLMENT_TEXTS.formSubtitle,
    );
    private readonly totalCents = computed(() => parseMoney(this.model().total));
    protected readonly monthly = computed(() => {
        const total = this.totalCents();
        return total === null ? null : monthlyFor(total, this.model().installments);
    });
    protected readonly debt = computed(() => reservedDebt(this.monthly() ?? 0, this.model().installments));
    protected readonly exceeds = computed(() => {
        const card = this.selectedCard();
        return card !== null && this.debt() > (card.availableCreditInCents ?? 0);
    });
    protected readonly monthsText = linkedSignal(() => String(this.model().installments));
    protected readonly descriptionMessages = computed(() => this.messagesOf(this.purchaseForm.description));
    protected readonly totalMessages = computed(() => this.messagesOf(this.purchaseForm.total));
    protected readonly installmentMessages = computed(() => this.messagesOf(this.purchaseForm.installments));
    protected readonly installmentsInvalid = computed(() => this.installmentMessages().length > 0);
    private readonly dirty = computed(
        () => this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial),
    );

    constructor() {
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected messagesOf(field: FieldTree<unknown>): string[] {
        const state = field();
        if (!state.invalid() || !state.touched()) {
            return [];
        }
        return [...new Set(state.errors().flatMap((error) => (error.message ? [error.message] : [])))];
    }

    protected invalid(field: FieldTree<unknown>): boolean {
        return this.messagesOf(field).length > 0;
    }

    protected fieldClasses(field: FieldTree<unknown>): string {
        return `${FIELD} ${this.invalid(field) ? "border-error" : "border-outline-variant"}`;
    }

    protected describedBy(field: FieldTree<unknown>, id: string): string {
        return this.invalid(field) ? `${id}-hint ${id}-errors` : `${id}-hint`;
    }

    protected pillClasses(count: number): string {
        return `${PILL} ${
            this.model().installments === count
                ? "bg-primary text-on-primary"
                : "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container"
        }`;
    }

    protected pickShortcut(count: number): void {
        this.setInstallments(count);
    }

    protected stepBy(delta: number): void {
        this.setInstallments(this.model().installments + delta);
    }

    protected onMonthsInput(event: Event): void {
        const field = event.target as HTMLInputElement;
        const digits = field.value.replace(/\D/g, "").slice(0, 3);
        if (field.value !== digits) {
            field.value = digits;
        }
        this.monthsText.set(digits);
        const typed = Number(digits);
        if (digits !== "" && typed >= 1 && typed <= MAX_INSTALLMENTS) {
            this.model.update((current) => ({ ...current, installments: typed }));
        }
    }

    protected commitMonths(): void {
        this.monthsText.set(String(this.model().installments));
        this.purchaseForm.installments().markAsTouched();
    }

    protected onMonthsKeydown(event: KeyboardEvent): void {
        const delta = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (delta !== undefined) {
            event.preventDefault();
            this.stepBy(delta);
        }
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
            const preselected =
                cards.find((a) => a.id === this.requestedCard) ?? (cards.length === 1 ? cards[0] : undefined);
            this.initial = {
                accountId: preselected?.id ?? "",
                description: "",
                total: "",
                installments: DEFAULT_INSTALLMENTS,
            };
            this.model.set({ ...this.initial });
            this.accounts.set(accounts);
            afterNextRender(
                () => {
                    const target = preselected ? this.purchaseForm.description : this.purchaseForm.accountId;
                    target().focusBoundControl();
                },
                { injector: this.injector },
            );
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

    private setInstallments(candidate: number): void {
        const installments = Math.min(MAX_INSTALLMENTS, Math.max(1, candidate));
        this.model.update((current) => ({ ...current, installments }));
        this.monthsText.set(String(installments));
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
        await this.session.complete({ type: "purchase-created", id: created.id });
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
