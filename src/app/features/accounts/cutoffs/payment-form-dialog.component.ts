import { DIALOG_DATA } from "@angular/cdk/dialog";
import { NgTemplateOutlet } from "@angular/common";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    centsToInput,
    currencySymbol,
    EmptyStateComponent,
    ErrorStateComponent,
    formatCurrency,
    formatDate,
    formatLocale,
    formatMoney,
    isCivilDate,
    leavePane,
    modalLink,
    ModalFrameComponent,
    NOW,
    parseMoney,
    TIME_ZONE,
    todayCivil,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account, type AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { statementView, type StatementView } from "../card/card-model";
import { CardPayments } from "./card-payment.service";
import { buildPaymentBody, maxPayable, type CardCutoff, type PaymentFormValue } from "./cutoff-model";
import { CutoffsApi } from "./cutoffs-api.service";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { PaymentFormSkeletonComponent } from "./payment-form-skeleton.component";
import { PaymentOriginChoiceComponent } from "./payment-origin-choice.component";

const DESCRIPTION_MAX = 1000;

const FIELD =
    "w-full min-h-11 rounded border bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface " +
    "placeholder:text-outline transition-colors duration-state-change focus:border-primary focus:outline-none";
const MONO = "font-mono text-mono-md tabular-nums";
// El indicador nativo del selector de fecha se estira sobre el icono del diseño: se pulsa el icono y abre el calendario.
const DATE_INDICATOR =
    "[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 " +
    "[&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:w-10 " +
    "[&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0";

const FIELD_BY_API: Record<string, keyof PaymentFormValue> = {
    sourceAccountId: "originId",
    amountInCents: "amount",
    description: "description",
    date: "date",
};

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-payment-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        NgTemplateOutlet,
        PaymentFormSkeletonComponent,
        PaymentOriginChoiceComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.payTitle" [subtitle]="subtitle()">
            @if (loadError() !== null) {
                @if (notFound()) {
                    <zx-error-state [error]="loadError()" [retryable]="false" />
                } @else {
                    <zx-error-state [error]="loadError()" [title]="texts.formError" (retry)="load()" />
                }
            } @else if (summary() === null || accounts() === null) {
                <zx-payment-form-skeleton />
            } @else if (!credit()) {
                <zx-empty-state
                    icon="credit_card_off"
                    [title]="texts.notCreditTitle"
                    [message]="texts.notCreditMessage"
                />
            } @else if (debt() === 0) {
                <zx-empty-state
                    icon="check_circle"
                    [title]="texts.noDebtTitle"
                    [message]="texts.noDebtMessage(hasCutOff())"
                >
                    <div class="flex flex-wrap justify-center gap-gutter-sm">
                        <a [class]="secondaryClasses" [routerLink]="['/cuentas', cardId()]">{{
                            texts.viewCycleLink
                        }}</a>
                        @if ((summary()?.installmentDebtInCents ?? 0) > 0) {
                            <a
                                [class]="secondaryClasses"
                                routerLink="/movimientos"
                                [queryParams]="{ vista: 'plazos' }"
                                >{{ texts.viewInstallments }}</a
                            >
                        }
                    </div>
                </zx-empty-state>
            } @else if (origins().length === 0) {
                <zx-empty-state
                    icon="account_balance_wallet"
                    [title]="texts.noOriginTitle"
                    [message]="texts.noOriginMessage"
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
                                    <zx-alert variant="error">
                                        {{ message }}
                                        @if (showHistory()) {
                                            <a
                                                class="ml-gutter-sm inline-flex min-h-11 items-center underline"
                                                [routerLink]="['/cuentas', cardId()]"
                                                [queryParams]="{ vista: 'pagos' }"
                                                >{{ texts.viewHistory }}</a
                                            >
                                        }
                                    </zx-alert>
                                </div>
                            </div>
                        }
                    </div>
                    @if ((summary()?.installmentDebtInCents ?? 0) > 0) {
                        <div
                            class="flex items-start gap-gutter-sm rounded-md border border-outline-variant bg-surface-container p-gutter-sm px-gutter-md"
                        >
                            <span
                                class="material-symbols-outlined mt-0.5 shrink-0 text-[18px] text-primary"
                                aria-hidden="true"
                                >info</span
                            >
                            <p class="font-body text-body-md text-on-surface-variant text-pretty tabular-nums">
                                {{ texts.reserveNotice(money(summary()?.installmentDebtInCents ?? 0), hasCutOff()) }}
                            </p>
                        </div>
                    }
                    <zx-payment-origin-choice
                        [label]="texts.origin"
                        [accounts]="origins()"
                        [needed]="amountInCents()"
                        [formField]="paymentForm.originId"
                    />
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <div class="flex flex-col gap-gutter-xs">
                            <label [for]="amountId" class="font-label text-label-lg text-on-surface">{{
                                texts.amount
                            }}</label>
                            <div class="relative flex items-center">
                                <span
                                    class="pointer-events-none absolute left-gutter-md font-mono text-mono-md text-on-surface-variant"
                                    aria-hidden="true"
                                    >{{ symbol }}</span
                                >
                                <input
                                    [id]="amountId"
                                    type="text"
                                    inputmode="decimal"
                                    autocomplete="off"
                                    [class]="fieldClasses(paymentForm.amount) + ' pl-8 ' + mono"
                                    [attr.placeholder]="texts.amountPlaceholder"
                                    [attr.aria-invalid]="invalid(paymentForm.amount) ? 'true' : null"
                                    [attr.aria-describedby]="describedBy(paymentForm.amount, amountId)"
                                    [formField]="paymentForm.amount"
                                />
                            </div>
                            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                <span
                                    [id]="amountId + '-hint'"
                                    class="font-label text-label-sm tabular-nums text-on-surface-variant"
                                    >{{ texts.amountMax(money(debt())) }}</span
                                >
                                <button
                                    type="button"
                                    class="rounded-sm font-label text-label-sm text-primary underline-offset-2 transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    (mousedown)="$event.preventDefault()"
                                    (click)="payAll()"
                                >
                                    {{ texts.payAll }}
                                </button>
                            </div>
                            <ng-container
                                [ngTemplateOutlet]="errorList"
                                [ngTemplateOutletContext]="{
                                    messages: messagesOf(paymentForm.amount),
                                    id: amountId + '-errors',
                                }"
                            />
                        </div>
                        <div class="flex flex-col gap-gutter-xs">
                            <label [for]="dateId" class="font-label text-label-lg text-on-surface">{{
                                texts.date
                            }}</label>
                            <div class="relative flex items-center">
                                <input
                                    [id]="dateId"
                                    type="date"
                                    [class]="fieldClasses(paymentForm.date) + ' pr-10 ' + mono + ' ' + dateIndicator"
                                    [attr.aria-invalid]="invalid(paymentForm.date) ? 'true' : null"
                                    [attr.aria-describedby]="describedBy(paymentForm.date, dateId)"
                                    [formField]="paymentForm.date"
                                />
                                <span
                                    class="material-symbols-outlined pointer-events-none absolute right-gutter-md text-[18px] text-on-surface-variant"
                                    aria-hidden="true"
                                    >calendar_today</span
                                >
                            </div>
                            <ng-container
                                [ngTemplateOutlet]="errorList"
                                [ngTemplateOutletContext]="{
                                    messages: messagesOf(paymentForm.date),
                                    id: dateId + '-errors',
                                }"
                            />
                        </div>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <label [for]="descriptionId" class="font-label text-label-lg text-on-surface">{{
                            texts.description
                        }}</label>
                        <input
                            [id]="descriptionId"
                            type="text"
                            autocomplete="off"
                            [class]="fieldClasses(paymentForm.description)"
                            [attr.placeholder]="texts.descriptionPlaceholder(cardName())"
                            [attr.aria-invalid]="invalid(paymentForm.description) ? 'true' : null"
                            [attr.aria-describedby]="describedBy(paymentForm.description, descriptionId)"
                            [formField]="paymentForm.description"
                        />
                        <span [id]="descriptionId + '-hint'" class="font-label text-label-sm text-on-surface-variant">{{
                            texts.descriptionHint
                        }}</span>
                        <ng-container
                            [ngTemplateOutlet]="errorList"
                            [ngTemplateOutletContext]="{
                                messages: messagesOf(paymentForm.description),
                                id: descriptionId + '-errors',
                            }"
                        />
                    </div>
                </form>
            }
            @if (showForm()) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="cancelClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        [attr.form]="formId"
                        [loading]="paymentForm().submitting()"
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
export class PaymentFormDialogComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly cutoffsApi = inject(CutoffsApi);
    private readonly payments = inject(CardPayments);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private initial: PaymentFormValue | null = null;
    private readonly cutoffs = signal<readonly CardCutoff[]>([]);

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly requestedCard = this.session.params.get("id") ?? "";
    protected readonly texts = CUTOFF_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly cancelClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg!`;
    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly fieldBase = FIELD;
    protected readonly mono = MONO;
    protected readonly dateIndicator = DATE_INDICATOR;
    protected readonly symbol = currencySymbol(formatCurrency(), formatLocale());
    protected readonly formId = "zx-payment-form";
    protected readonly amountId = "zx-payment-amount";
    protected readonly dateId = "zx-payment-date";
    protected readonly descriptionId = "zx-payment-description";
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly showHistory = signal(false);
    protected readonly cardId = signal(this.requestedCard);

    protected readonly debt = computed(() => {
        const data = this.summary();
        return data === null ? 0 : maxPayable(data);
    });
    private readonly model = signal<PaymentFormValue>({ originId: "", amount: "", date: "", description: "" });
    protected readonly paymentForm = form(this.model, (path) => {
        validate(path.originId, ({ value }) =>
            value() === "" ? { kind: "origin", message: CUTOFF_TEXTS.originRequired } : undefined,
        );
        validate(path.amount, ({ value }) => {
            const cents = parseMoney(value());
            if (cents === null) {
                return { kind: "amount", message: CUTOFF_TEXTS.amountInvalid };
            }
            return cents > this.debt()
                ? { kind: "amountOverDebt", message: CUTOFF_TEXTS.amountOverDebt(formatMoney(this.debt())) }
                : undefined;
        });
        validate(path.date, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "date", message: CUTOFF_TEXTS.dateInvalid },
        );
        validate(path.description, ({ value }) =>
            value().length > DESCRIPTION_MAX
                ? { kind: "description", message: CUTOFF_TEXTS.descriptionTooLong }
                : undefined,
        );
    });

    protected readonly credit = computed(() => {
        const data = this.summary();
        return data !== null && isCredit(data.type);
    });
    protected readonly notFound = computed(() => {
        const error = this.loadError();
        return error instanceof ApiError && error.status === 404;
    });
    protected readonly origins = computed(() =>
        (this.accounts() ?? []).filter((account) => account.type === "DEBIT" || account.type === "CASH"),
    );
    protected readonly showForm = computed(
        () =>
            this.loadError() === null &&
            this.summary() !== null &&
            this.accounts() !== null &&
            this.credit() &&
            this.debt() > 0 &&
            this.origins().length > 0,
    );
    protected readonly origin = computed(() => this.origins().find((account) => account.id === this.model().originId));
    protected readonly amountInCents = computed(() => parseMoney(this.model().amount));
    protected readonly hasCutOff = computed(() => !!this.summary()?.cutOffDay);
    protected readonly cardName = computed(() => this.summary()?.name ?? CUTOFF_TEXTS.cardFallback);
    // Con «por pagar» del estado cerrado el encabezado lo dice junto a la deuda cargada; sin el estado queda solo la deuda.
    protected readonly statement = computed<StatementView | null>(() => {
        const row = this.cutoffs().find((cutoff) => cutoff.accountId === this.cardId());
        return statementView(row);
    });
    protected readonly subtitle = computed(() => {
        const data = this.summary();
        if (data === null || !this.credit()) {
            return undefined;
        }
        const base = `${data.name} · ${CUTOFF_TEXTS.payDebt(formatMoney(this.debt()))}`;
        const statement = this.statement();
        if (!statement?.owes) {
            return base;
        }
        const due =
            statement.dueDate === null
                ? null
                : formatDate(statement.dueDate, { now: this.now(), timeZone: this.timeZone }, "medium");
        return `${base} · ${CUTOFF_TEXTS.payStatement(formatMoney(statement.payableInCents), due)}`;
    });
    private readonly dirty = computed(
        () => this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial),
    );

    constructor() {
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected money(cents: number): string {
        return formatMoney(cents);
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

    protected payAll(): void {
        this.model.update((value) => ({ ...value, amount: centsToInput(this.debt()) }));
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.summary.set(null);
        this.accounts.set(null);
        this.formError.set(null);
        const summaryRequest = this.summaryRequest(this.requestedCard);
        const [accounts, cutoffs] = await Promise.allSettled([
            firstValueFrom(this.accountsApi.list()),
            firstValueFrom(this.cutoffsApi.list()),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (accounts.status === "rejected") {
            this.loadError.set(accounts.reason);
            return;
        }
        this.cutoffs.set(cutoffs.status === "fulfilled" ? cutoffs.value : []);
        this.initial = this.initialValue(accounts.value);
        this.model.set({ ...this.initial });
        this.accounts.set(accounts.value);
        await this.loadSummary(current, summaryRequest);
        afterNextRender(
            () => {
                const target = this.model().originId === "" ? this.paymentForm.originId : this.paymentForm.amount;
                target().focusBoundControl();
            },
            { injector: this.injector },
        );
    }

    private async summaryRequest(id: string): Promise<PromiseSettledResult<AccountSummary>> {
        const [result] = await Promise.allSettled([firstValueFrom(this.accountsApi.summary(id))]);
        return result;
    }

    private async loadSummary(current: number, pending: Promise<PromiseSettledResult<AccountSummary>>): Promise<void> {
        const result = await pending;
        if (current !== this.attempt) {
            return;
        }
        if (result.status === "rejected") {
            this.loadError.set(result.reason);
            return;
        }
        this.summary.set(result.value);
    }

    private initialValue(accounts: readonly Account[]): PaymentFormValue {
        const origins = accounts.filter((account) => account.type === "DEBIT" || account.type === "CASH");
        const kept = origins.find((account) => account.id === this.model().originId);
        return {
            originId: kept?.id ?? (origins.length === 1 ? origins[0].id : ""),
            amount: "",
            date: todayCivil(this.now(), this.timeZone),
            description: "",
        };
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
        this.showHistory.set(false);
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
        const value = this.model();
        const body = buildPaymentBody(value, this.now(), this.timeZone);
        const outcome = await this.payments.register(
            { id: this.cardId(), name: this.summary()?.name ?? CUTOFF_TEXTS.cardFallback },
            body,
            this.origin()?.name ?? null,
        );
        switch (outcome.kind) {
            case "ok":
                await this.session.complete({ type: "card-paid", id: this.cardId() });
                return undefined;
            case "busy":
                return undefined;
            case "funds":
                this.formError.set(outcome.notice);
                void this.refreshAccounts();
                return [{ kind: "server", fieldTree: this.paymentForm.amount, message: outcome.field }];
            case "conflict":
                this.formError.set(CUTOFF_TEXTS.conflictNotice);
                void this.refreshSummary();
                return [{ kind: "server", fieldTree: this.paymentForm.amount, message: CUTOFF_TEXTS.conflictField }];
            case "gone":
                this.formError.set(CUTOFF_TEXTS.gone);
                void this.refreshAfterGone();
                return undefined;
            case "invalid": {
                this.formError.set(outcome.general);
                const tree = this.paymentForm as unknown as Record<string, FieldTree<unknown>>;
                return Object.entries(outcome.fields).map(([field, message]) => ({
                    kind: "server",
                    fieldTree: tree[FIELD_BY_API[field]],
                    message,
                }));
            }
            case "unknown":
                this.formError.set(CUTOFF_TEXTS.unknown);
                this.showHistory.set(true);
                return undefined;
            case "forbidden":
            case "error":
                this.formError.set(outcome.message);
                return undefined;
        }
    }

    private async refreshAccounts(): Promise<void> {
        try {
            const accounts = await firstValueFrom(this.accountsApi.list());
            this.accounts.set(accounts);
            const exists = accounts.some((account) => account.id === this.model().originId);
            if (!exists) {
                this.model.update((value) => ({ ...value, originId: "" }));
            }
        } catch {
            return;
        }
    }

    private async refreshSummary(): Promise<void> {
        try {
            this.summary.set(await firstValueFrom(this.accountsApi.summary(this.cardId())));
        } catch {
            return;
        }
    }

    private async refreshAfterGone(): Promise<void> {
        await this.refreshAccounts();
        try {
            this.summary.set(await firstValueFrom(this.accountsApi.summary(this.cardId())));
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                this.loadError.set(error);
            }
        }
    }
}
