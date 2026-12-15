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
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    centsToInput,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    MoneyPipe,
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
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, TYPE_LABELS, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { ConfirmResultComponent } from "./confirm-result.component";
import { RecurringApi } from "./recurring-api.service";
import {
    buildConfirmBody,
    confirmableOccurrences,
    confirmWindows,
    defaultPostedDate,
    DESCRIPTION_MAX,
    postedRangeError,
    previewAfter,
    resultFromConfirmation,
    type ConfirmFormValue,
    type ConfirmResultView,
    type Occurrence,
    type RecurringPayment,
} from "./recurring-model";
import { confirmReturn, isPaymentId, parseConfirmParams } from "./recurring-params";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";

const FIELD_BY_API: Record<string, keyof ConfirmFormValue> = {
    occurrenceDate: "occurrenceDate",
    paidAt: "paidDate",
    postedDate: "postedDate",
    amountInCents: "amount",
    description: "description",
};

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-confirm-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ConfirmResultComponent,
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
        <zx-page-header [title]="texts.confirmTitle" [subtitle]="subtitle()" />

        @if (notFound()) {
            <zx-empty-state icon="search_off" [title]="texts.notFoundTitle" [message]="texts.notFoundMessage">
                <a [class]="secondaryClasses" routerLink="/pagos-recurrentes">{{ texts.backToList }}</a>
            </zx-empty-state>
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="load()" />
        } @else if (result(); as view) {
            @if (payment(); as current) {
                <zx-confirm-result
                    [result]="view"
                    [paymentId]="current.id"
                    [account]="accountOf(view.accountId)"
                    [canWrite]="canWrite()"
                    [origin]="params.origin"
                />
            }
        } @else if (payment() === null || accounts() === null || occurrences() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form
                class="zx-content-in flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                novalidate
                (submit)="onSubmit($event)"
            >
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
                    @if (staleNotice()) {
                        <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="info" icon="info">{{ texts.staleOccurrence }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>

                @if (confirmables().length > 1) {
                    <zx-select-field
                        [label]="texts.occurrence"
                        [options]="occurrenceOptions()"
                        [formField]="confirmForm.occurrenceDate"
                    />
                } @else {
                    <p class="text-body-md text-on-surface" data-testid="occurrence-line">
                        {{ texts.occurrenceOn(dateText(model().occurrenceDate)) }}
                    </p>
                }

                <div
                    class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-md"
                    data-testid="account-line"
                >
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargeAccount }}</span>
                    <p class="text-body-md text-on-surface">
                        {{ accountLine() }}
                        @if (account()) {
                            <span
                                class="rounded-sm font-mono text-mono-md tabular-nums"
                                [zxValueFlash]="figure()"
                                [zxValueFlashKey]="figureKey()"
                                >{{ figure() | zxMoney }}</span
                            >
                        }
                    </p>
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.changeAccount }}</span>
                </div>

                <div class="flex flex-col gap-gutter-xs">
                    <zx-money-field
                        [label]="texts.amount"
                        [large]="true"
                        placeholder="0.00"
                        [hint]="amountHint()"
                        [formField]="confirmForm.amount"
                    />
                    @if (amountDiffers()) {
                        <span class="font-label text-label-md text-on-surface-variant" data-testid="amount-note">{{
                            texts.amountNote
                        }}</span>
                    }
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
                                        {{ texts.previewLine(result.kind === "credit", account()?.name ?? "") }}
                                        <span
                                            class="rounded-sm font-mono text-mono-md tabular-nums"
                                            data-testid="preview-after"
                                            [zxValueFlash]="result.after"
                                            >{{ result.after | zxMoney }}</span
                                        >
                                    </p>
                                </section>
                            </div>
                        </div>
                    }
                </div>

                <zx-date-field [label]="texts.paidDate" [formField]="confirmForm.paidDate" />
                <div class="flex flex-col gap-gutter-xs">
                    <zx-date-field
                        [label]="texts.postedDate"
                        [hint]="texts.postedHint"
                        [formField]="confirmForm.postedDate"
                    />
                    @if (postedDiffers()) {
                        <button
                            type="button"
                            class="inline-flex min-h-11 w-fit items-center rounded px-gutter-xs font-label text-label-lg text-primary transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100"
                            (click)="samePaidDate()"
                        >
                            {{ texts.samePaidDate }}
                        </button>
                    }
                </div>
                <zx-text-field
                    [label]="texts.description"
                    [hint]="texts.confirmDescriptionHint"
                    [placeholder]="payment()?.name ?? ''"
                    autocomplete="off"
                    [formField]="confirmForm.description"
                />
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="back().path" [queryParams]="back().queryParams">{{
                        texts.cancel
                    }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="confirmForm().submitting()"
                        [loadingLabel]="texts.confirming"
                    >
                        {{ texts.confirmSubmit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class ConfirmFormPageComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(RecurringApi);
    private readonly payments = inject(RecurringPayments);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly routeParams = toSignal(this.route.paramMap, { requireSync: true });
    private attempt = 0;
    private leaving = false;
    private initial: ConfirmFormValue | null = null;
    private prevPaid = "";
    private prevPosted = "";
    private keepError: string | null = null;
    private readonly follows = signal(true);

    protected readonly params = parseConfirmParams(this.route.snapshot.queryParamMap);
    protected readonly texts = RECURRING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly panelClass = paneClass("forward");
    protected readonly payment = signal<RecurringPayment | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly occurrences = signal<readonly Occurrence[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly showExit = signal(false);
    protected readonly staleNotice = signal(false);
    protected readonly result = signal<ConfirmResultView | null>(null);

    protected readonly id = computed(() => this.routeParams().get("id"));
    protected readonly notFound = computed(() => !isPaymentId(this.id()) || this.missing());
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly confirmables = computed(() => {
        const payment = this.payment();
        const items = this.occurrences();
        return payment === null || items === null ? [] : confirmableOccurrences(items, payment);
    });

    protected readonly model = signal<ConfirmFormValue>({
        occurrenceDate: "",
        amount: "",
        paidDate: "",
        postedDate: "",
        description: "",
    });
    protected readonly confirmForm = form(this.model, (path) => {
        validate(path.amount, ({ value }) =>
            parseMoney(value()) === null ? { kind: "amount", message: RECURRING_TEXTS.amountInvalid } : undefined,
        );
        validate(path.paidDate, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "paidDate", message: RECURRING_TEXTS.dateInvalid },
        );
        validate(path.postedDate, ({ value, valueOf }) => {
            const message = postedRangeError(valueOf(path.paidDate), value());
            return message === null ? undefined : { kind: "postedDate", message };
        });
        validate(path.description, ({ value }) =>
            value().length > DESCRIPTION_MAX
                ? { kind: "description", message: RECURRING_TEXTS.descriptionTooLong }
                : undefined,
        );
    });

    protected readonly account = computed(() => {
        const payment = this.payment();
        return payment === null ? null : (this.accounts()?.find((item) => item.id === payment.accountId) ?? null);
    });
    protected readonly credit = computed(() => {
        const account = this.account();
        return account !== null && isCredit(account.type);
    });
    protected readonly figure = computed(() => {
        const account = this.account();
        if (account === null) {
            return 0;
        }
        return this.credit() ? (account.availableCreditInCents ?? 0) : account.balanceInCents;
    });
    protected readonly figureKey = computed(() => `confirm:${this.payment()?.accountId ?? ""}:figure`);
    protected readonly accountLine = computed(() => {
        const account = this.account();
        return account === null
            ? this.texts.accountUnavailable
            : this.texts.accountBefore(account.name, TYPE_LABELS[account.type], this.credit());
    });
    protected readonly subtitle = computed(() => this.payment()?.name);
    protected readonly occurrenceOptions = computed<SelectOption[]>(() => {
        const next = this.payment()?.nextDueDate;
        return this.confirmables().map((item) => ({
            value: item.date,
            label: this.texts.occurrenceOption(this.dateText(item.date), item.date !== next),
        }));
    });
    protected readonly amountDiffers = computed(() => {
        const cents = parseMoney(this.model().amount);
        return cents !== null && cents !== this.payment()?.amountInCents;
    });
    protected readonly amountHint = computed(() =>
        this.texts.amountReference(formatMoney(this.payment()?.amountInCents ?? 0)),
    );
    protected readonly preview = computed(() => {
        const account = this.account();
        return account === null ? null : previewAfter(account, parseMoney(this.model().amount));
    });
    protected readonly postedDiffers = computed(() => {
        const value = this.model();
        return isCivilDate(value.paidDate) && isCivilDate(value.postedDate) && value.postedDate !== value.paidDate;
    });
    protected readonly back = computed(() =>
        confirmReturn(this.params.origin, this.id() ?? "", this.model().occurrenceDate || this.params.occurrence),
    );

    constructor() {
        effect(() => {
            this.id();
            untracked(() => {
                this.payment.set(null);
                this.result.set(null);
                void this.load();
            });
        });
        effect(() => {
            const value = this.model();
            untracked(() => {
                this.syncPosted(value);
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return (
            !this.leaving &&
            this.result() === null &&
            this.initial !== null &&
            JSON.stringify(this.model()) !== JSON.stringify(this.initial)
        );
    }

    protected accountOf(id: string): Account | null {
        return this.accounts()?.find((item) => item.id === id) ?? null;
    }

    protected dateText(date: string): string {
        return formatDate(date, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected samePaidDate(): void {
        const paid = this.model().paidDate;
        this.follows.set(false);
        this.prevPosted = paid;
        this.model.update((value) => ({ ...value, postedDate: paid }));
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        const id = this.id();
        this.loadError.set(null);
        this.missing.set(false);
        if (!isPaymentId(id)) {
            return;
        }
        const fresh = this.payment() === null;
        if (fresh) {
            this.accounts.set(null);
        }
        this.occurrences.set(null);
        const today = todayCivil(this.now(), this.timeZone);
        const requested = this.params.occurrence === "" ? null : this.params.occurrence;
        const [[payment, accounts], pages] = await Promise.all([
            Promise.allSettled([firstValueFrom(this.api.get(id)), firstValueFrom(this.accountsApi.list())]),
            Promise.allSettled(
                confirmWindows(today, requested).map((window) =>
                    firstValueFrom(this.api.occurrences({ ...window, paymentId: id, page: 1, limit: 100 })),
                ),
            ),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (payment.status === "rejected") {
            this.payment.set(null);
            if (payment.reason instanceof ApiError && payment.reason.status === 404) {
                this.missing.set(true);
            } else {
                this.loadError.set(payment.reason);
            }
            return;
        }
        if (accounts.status === "rejected") {
            this.loadError.set(accounts.reason);
            return;
        }
        const rejected = pages.find((page) => page.status === "rejected");
        if (rejected?.status === "rejected") {
            this.loadError.set(rejected.reason);
            return;
        }
        const items = pages.flatMap((page) => (page.status === "fulfilled" ? page.value.data : []));
        this.payment.set(payment.value);
        this.accounts.set(accounts.value);
        this.occurrences.set(items);
        this.prepare(payment.value, items, fresh);
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
        this.showExit.set(false);
        const succeeded = await submit(this.confirmForm, {
            action: async () => this.send(),
            onInvalid: () => {
                focusFirstInvalid(this.confirmForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.confirmForm);
        }
    }

    private prepare(payment: RecurringPayment, items: readonly Occurrence[], fresh: boolean): void {
        const list = confirmableOccurrences(items, payment);
        const requested = this.params.occurrence;
        const previous = this.model();
        const target = !fresh && previous.occurrenceDate !== "" ? previous.occurrenceDate : requested;
        const wanted = list.find((item) => item.date === target);
        const chosen = wanted ?? list[0];
        this.staleNotice.set(requested !== "" && wanted === undefined && fresh);
        const keepValues = !fresh && previous.paidDate !== "";
        const paidDate = keepValues ? previous.paidDate : todayCivil(this.now(), this.timeZone);
        const postedDate = keepValues ? previous.postedDate : defaultPostedDate(paidDate, payment.processingDays);
        const base: ConfirmFormValue = {
            occurrenceDate: chosen.date,
            amount: keepValues ? previous.amount : centsToInput(payment.amountInCents),
            paidDate,
            postedDate,
            description: keepValues ? previous.description : "",
        };
        this.prevPaid = paidDate;
        this.prevPosted = postedDate;
        if (!keepValues) {
            this.follows.set(true);
            this.initial = base;
        }
        this.model.set(base);
        this.formError.set(this.keepError);
        this.keepError = null;
    }

    private syncPosted(value: ConfirmFormValue): void {
        const payment = this.payment();
        if (payment === null) {
            return;
        }
        if (value.paidDate !== this.prevPaid) {
            this.prevPaid = value.paidDate;
            if (this.follows() && isCivilDate(value.paidDate)) {
                const auto = defaultPostedDate(value.paidDate, payment.processingDays);
                if (auto !== value.postedDate) {
                    this.prevPosted = auto;
                    this.model.set({ ...value, postedDate: auto });
                    return;
                }
            }
        }
        if (value.postedDate !== this.prevPosted) {
            this.prevPosted = value.postedDate;
            this.follows.set(false);
        }
    }

    private async send() {
        const payment = this.payment();
        if (payment === null) {
            return undefined;
        }
        const value = this.model();
        const account = this.account();
        const body = buildConfirmBody(value, this.now(), this.timeZone);
        const outcome = await this.payments.confirm(payment, body, account?.name ?? null);
        switch (outcome.kind) {
            case "ok":
                this.result.set(resultFromConfirmation(outcome.confirmation, value.occurrenceDate));
                void this.refreshAccounts();
                return undefined;
            case "busy":
                return undefined;
            case "funds":
                this.formError.set(outcome.notice);
                void this.refreshAccounts();
                return [{ kind: "server", fieldTree: this.confirmForm.amount, message: outcome.field }];
            case "conflict":
                this.keepError = RECURRING_TEXTS.conflictNotice;
                this.formError.set(RECURRING_TEXTS.conflictNotice);
                void this.load();
                return undefined;
            case "gone":
                this.formError.set(RECURRING_TEXTS.confirmGone);
                this.showExit.set(true);
                void this.refreshAccounts();
                return undefined;
            case "invalid": {
                this.formError.set(outcome.general);
                const tree = this.confirmForm as unknown as Record<string, FieldTree<unknown>>;
                return Object.entries(outcome.fields).map(([field, message]) => ({
                    kind: "server",
                    fieldTree: tree[FIELD_BY_API[field] ?? "amount"],
                    message,
                }));
            }
            case "unknown":
                return this.resolveUnknown(payment.id, value.occurrenceDate);
            case "forbidden":
            case "error":
                this.formError.set(outcome.message);
                return undefined;
        }
    }

    private async resolveUnknown(paymentId: string, occurrenceDate: string) {
        const resolved = await this.payments.resolveUnknown(paymentId, occurrenceDate);
        const posting = resolved.kind === "confirmed" ? resolved.occurrence.posting : null;
        if (resolved.kind === "not-confirmed" || posting === null) {
            this.formError.set(RECURRING_TEXTS.unknownNotConfirmed);
            return undefined;
        }
        const occurrence = resolved.occurrence;
        await this.refreshAccounts();
        const account = this.accountOf(occurrence.accountId);
        this.result.set({
            amountInCents: occurrence.amountInCents,
            posting,
            accountId: occurrence.accountId,
            figures:
                account === null
                    ? null
                    : {
                          balanceInCents: account.balanceInCents,
                          availableCreditInCents: account.availableCreditInCents,
                      },
            movementId: occurrence.movementId,
            occurrenceDate,
            recovered: true,
        });
        return undefined;
    }

    private async refreshAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            return;
        }
    }
}
