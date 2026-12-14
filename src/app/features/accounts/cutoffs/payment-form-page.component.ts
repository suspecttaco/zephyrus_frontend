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
import { ApiError } from "@app/core/api";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    centsToInput,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    NOW,
    PageHeaderComponent,
    paneClass,
    parseMoney,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
    MoneyPipe,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { chargedDebt, isCredit, sortByName, type Account, type AccountSummary } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { CardPayments } from "./card-payment.service";
import { buildPaymentBody, maxPayable, paymentPreview, type PaymentFormValue } from "./cutoff-model";
import { parseOrigin, paymentReturn } from "./cutoff-params";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const DESCRIPTION_MAX = 1000;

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
    selector: "zx-payment-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        MoneyPipe,
        PageHeaderComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.payTitle" [subtitle]="subtitle()" />

        @if (loadError() !== null) {
            @if (notFound()) {
                <zx-error-state [error]="loadError()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="loadError()" [title]="texts.formError" (retry)="reload()" />
            }
        } @else if (summary() === null || accounts() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (!credit()) {
            <zx-empty-state icon="credit_card_off" [title]="texts.notCreditTitle" [message]="texts.notCreditMessage">
                <a [class]="secondaryClasses" routerLink="/cortes">{{ texts.notFoundBack }}</a>
            </zx-empty-state>
        } @else if (debt() === 0) {
            <zx-empty-state icon="check_circle" [title]="texts.noDebtTitle" [message]="texts.noDebtMessage">
                <div class="flex flex-wrap justify-center gap-gutter-sm">
                    <a [class]="secondaryClasses" [routerLink]="['/cortes', cardId()]">{{ texts.viewCycleLink }}</a>
                    @if ((summary()?.installmentDebtInCents ?? 0) > 0) {
                        <a [class]="secondaryClasses" routerLink="/tarjetas" [queryParams]="{ cuenta: cardId() }">{{
                            texts.viewInstallments
                        }}</a>
                    }
                </div>
            </zx-empty-state>
        } @else if (origins().length === 0) {
            <zx-empty-state
                icon="account_balance_wallet"
                [title]="texts.noOriginTitle"
                [message]="texts.noOriginMessage"
            >
                <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createAccount }}</a>
            </zx-empty-state>
        } @else {
            <form
                class="zx-content-in flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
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
                                            [routerLink]="['/cortes', cardId()]"
                                            [queryParams]="{ vista: 'pagos' }"
                                            >{{ texts.viewHistory }}</a
                                        >
                                    }
                                </zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @if (cards().length > 1) {
                    <div class="max-w-sm">
                        <zx-select-field
                            [label]="texts.cardToPay"
                            [options]="cardOptions()"
                            [value]="cardId()"
                            (valueChange)="selectCard($event)"
                        />
                    </div>
                }
                @if ((summary()?.installmentDebtInCents ?? 0) > 0) {
                    <zx-alert variant="info">{{
                        texts.reserveNotice(money(summary()?.installmentDebtInCents ?? 0))
                    }}</zx-alert>
                }
                <zx-account-picker [label]="texts.origin" [accounts]="origins()" [formField]="paymentForm.originId" />
                <div class="flex flex-col gap-gutter-xs">
                    <zx-money-field
                        [label]="texts.amount"
                        [large]="true"
                        placeholder="0.00"
                        [hint]="texts.amountMax(money(debt()))"
                        [formField]="paymentForm.amount"
                    />
                    <button
                        type="button"
                        class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100"
                        (click)="payAll()"
                    >
                        {{ texts.payAll }}
                    </button>
                </div>
                <div class="grid empty:hidden" data-testid="preview-panel">
                    @if (preview(); as result) {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="flex min-h-0 flex-col">
                                <section
                                    class="flex flex-col gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-md"
                                    aria-live="polite"
                                    [attr.aria-label]="texts.previewTitle"
                                >
                                    <p class="text-body-md text-on-surface">
                                        {{ texts.previewDebt("")
                                        }}<span
                                            class="rounded-sm font-mono text-mono-md tabular-nums"
                                            data-testid="preview-debt"
                                            [zxValueFlash]="result.debtAfter"
                                            >{{ result.debtAfter | zxMoney }}</span
                                        >
                                    </p>
                                    <p class="text-body-md text-on-surface">
                                        {{ texts.previewOrigin(originName(), "")
                                        }}<span
                                            class="rounded-sm font-mono text-mono-md tabular-nums"
                                            data-testid="preview-origin"
                                            [zxValueFlash]="result.originAfter"
                                            >{{ result.originAfter | zxMoney }}</span
                                        >
                                    </p>
                                </section>
                            </div>
                        </div>
                    }
                </div>
                <zx-date-field [label]="texts.date" [formField]="paymentForm.date" />
                <zx-text-field
                    [label]="texts.description"
                    [hint]="texts.descriptionHint"
                    autocomplete="off"
                    [formField]="paymentForm.description"
                />
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="back().path" [queryParams]="back().queryParams">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="paymentForm().submitting()"
                        [loadingLabel]="texts.submitting"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class PaymentFormPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly payments = inject(CardPayments);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
    private readonly query = this.route.snapshot.queryParamMap;
    private attempt = 0;
    private leaving = false;
    private initial: PaymentFormValue | null = null;

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly panelClass = paneClass("forward");
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly showHistory = signal(false);

    protected readonly cardId = computed(() => this.routeParams().get("id") ?? "");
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
    protected readonly cards = computed(() => sortByName((this.accounts() ?? []).filter((a) => isCredit(a.type))));
    protected readonly cardOptions = computed<SelectOption[]>(() =>
        this.cards().map((card) => ({
            value: card.id,
            label: CUTOFF_TEXTS.cardOption(card.name, formatMoney(chargedDebt(card.balanceInCents))),
        })),
    );
    protected readonly origin = computed(() => this.origins().find((account) => account.id === this.model().originId));
    protected readonly preview = computed(() =>
        this.origin() === undefined
            ? null
            : paymentPreview(this.debt(), this.origin()?.balanceInCents ?? 0, parseMoney(this.model().amount)),
    );
    protected readonly subtitle = computed(() => {
        const data = this.summary();
        return data === null ? undefined : `${data.name} · ${CUTOFF_TEXTS.payDebt(formatMoney(this.debt()))}`;
    });
    protected readonly originTarget = parseOrigin(this.query);
    protected readonly back = computed(() => paymentReturn(this.originTarget, this.cardId()));

    constructor() {
        effect(() => {
            const id = this.cardId();
            untracked(() => void this.load(id));
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected originName(): string {
        return this.origin()?.name ?? "";
    }

    protected reload(): void {
        void this.load(this.cardId());
    }

    protected payAll(): void {
        this.model.update((value) => ({ ...value, amount: centsToInput(this.debt()) }));
    }

    protected async selectCard(id: string): Promise<void> {
        if (id === this.cardId()) {
            return;
        }
        this.leaving = true;
        try {
            await this.router.navigate(["/cortes", id, "pagar"], {
                queryParams: this.originTarget === null ? null : { origen: this.originTarget },
                replaceUrl: true,
            });
        } finally {
            this.leaving = false;
        }
    }

    private async load(id: string): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.summary.set(null);
        this.accounts.set(null);
        this.formError.set(null);
        const [summary, accounts] = await Promise.allSettled([
            firstValueFrom(this.accountsApi.summary(id)),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (summary.status === "rejected") {
            this.loadError.set(summary.reason);
            return;
        }
        if (accounts.status === "rejected") {
            this.loadError.set(accounts.reason);
            return;
        }
        this.initial = this.initialValue(accounts.value);
        this.model.set({ ...this.initial });
        this.summary.set(summary.value);
        this.accounts.set(accounts.value);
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
        const data = this.summary();
        const body = buildPaymentBody(value, this.now(), this.timeZone);
        const outcome = await this.payments.register(
            { id: this.cardId(), name: data?.name ?? CUTOFF_TEXTS.cardFallback },
            body,
            this.origin()?.name ?? null,
        );
        switch (outcome.kind) {
            case "ok": {
                this.leaving = true;
                const target = paymentReturn(this.originTarget, this.cardId());
                void this.router.navigate([...target.path], { replaceUrl: true, queryParams: target.queryParams });
                return undefined;
            }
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
            this.dropMissingOrigin(accounts);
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
                this.leaving = true;
                void this.router.navigate(["/cortes"], { replaceUrl: true });
            }
        }
    }

    private dropMissingOrigin(accounts: readonly Account[]): void {
        const exists = accounts.some((account) => account.id === this.model().originId);
        if (!exists) {
            this.model.update((value) => ({ ...value, originId: "" }));
        }
    }
}
