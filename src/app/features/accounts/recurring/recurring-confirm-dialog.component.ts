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
import { ApiError } from "@app/core/api";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    centsToInput,
    DateFieldComponent,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    isCivilDate,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    MoneyPipe,
    NOW,
    parseMoney,
    SeenValues,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    ValueFlashDirective,
    type ModalData,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, TYPE_LABELS, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { RecurringApi } from "./recurring-api.service";
import { RecurringFormSkeletonComponent } from "./recurring-form-skeleton.component";
import {
    buildConfirmBody,
    confirmableOccurrences,
    confirmWindows,
    defaultPostedDate,
    DESCRIPTION_MAX,
    postedRangeError,
    previewAfter,
    type ConfirmFormValue,
    type Occurrence,
    type Posting,
    type RecurringPayment,
} from "./recurring-model";
import { isPaymentId, parseConfirmParams } from "./recurring-params";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";

const FIELD_BY_API: Record<string, keyof ConfirmFormValue> = {
    occurrenceDate: "occurrenceDate",
    paidAt: "paidDate",
    postedDate: "postedDate",
    amountInCents: "amount",
    description: "description",
};

const ACCOUNT_BLOCK =
    "flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container p-gutter-md";
const EFFECT_LINE =
    "flex items-center gap-gutter-sm rounded-md border border-primary/20 bg-primary-container/40 px-gutter-md py-gutter-sm";
const SAME_DATE =
    "inline-flex min-h-6 items-center rounded font-label text-label-md text-primary underline-offset-2 transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-recurring-confirm-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        MoneyFieldComponent,
        MoneyPipe,
        RecurringFormSkeletonComponent,
        TextFieldComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.confirmTitle" [subtitle]="subtitle()">
            @if (notFound()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                />
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (payment() === null || accounts() === null || occurrences() === null) {
                <zx-recurring-form-skeleton />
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
                    @if (staleNotice()) {
                        <zx-alert variant="info" icon="info" data-testid="stale-note">{{
                            texts.staleOccurrence
                        }}</zx-alert>
                    }
                    <div [class]="accountBlock" data-testid="account-line">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargeAccount }}</span>
                        <span class="font-body text-body-md text-on-surface tabular-nums">
                            {{ accountLine() }}
                            @if (account()) {
                                <span class="rounded-sm" [zxValueFlash]="figure()" [zxValueFlashKey]="figureKey()">{{
                                    figure() | zxMoney
                                }}</span>
                            }
                        </span>
                        <span class="font-label text-label-sm text-on-surface-variant">{{ texts.changeAccount }}</span>
                    </div>
                    <zx-money-field [label]="texts.amount" [hint]="amountHint()" [formField]="confirmForm.amount" />
                    <div class="grid empty:hidden" data-testid="preview-panel">
                        @if (preview(); as result) {
                            <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                <div class="flex min-h-0 flex-col">
                                    <div [class]="effectLine" aria-live="polite" data-testid="preview-line">
                                        <span
                                            class="material-symbols-outlined shrink-0 text-[18px] text-primary"
                                            aria-hidden="true"
                                            >check_circle</span
                                        >
                                        <span class="font-body text-body-md text-on-primary-container tabular-nums">
                                            {{ texts.previewLine(result.kind === "credit", account()?.name ?? "") }}
                                            <span
                                                class="rounded-sm"
                                                data-testid="preview-after"
                                                [zxValueFlash]="result.after"
                                                >{{ result.after | zxMoney }}</span
                                            >
                                        </span>
                                    </div>
                                </div>
                            </div>
                        }
                    </div>
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                        <zx-date-field [label]="texts.paidDate" [formField]="confirmForm.paidDate" />
                        <zx-date-field [label]="texts.postedDate" [formField]="confirmForm.postedDate" />
                    </div>
                    <div class="-mt-gutter-xs flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-sm text-on-surface-variant text-pretty">{{
                            texts.postedHint
                        }}</span>
                        <div>
                            <button type="button" [class]="sameDate" data-testid="same-posted" (click)="samePaidDate()">
                                {{ texts.samePaidDate }}
                            </button>
                        </div>
                    </div>
                    <zx-text-field
                        [label]="texts.description"
                        [hint]="texts.confirmDescriptionHint"
                        [placeholder]="payment()?.name ?? ''"
                        autocomplete="off"
                        [formField]="confirmForm.description"
                    />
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
                        [loading]="confirmForm().submitting()"
                        [loadingLabel]="texts.confirming"
                    >
                        {{ texts.confirmSubmit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class RecurringConfirmDialogComponent {
    private readonly accountsApi = inject(AccountsApi);
    private readonly api = inject(RecurringApi);
    private readonly payments = inject(RecurringPayments);
    private readonly toasts = inject(ToastService);
    private readonly seen = inject(SeenValues);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private initial: ConfirmFormValue | null = null;
    private prevPaid = "";
    private prevPosted = "";
    private keepError: string | null = null;
    private readonly follows = signal(true);

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly paymentId = this.session.params.get("id");
    protected readonly requested = parseConfirmParams(this.session.params).occurrence;
    protected readonly texts = RECURRING_TEXTS;
    protected readonly formId = "zx-recurring-confirm";
    protected readonly accountBlock = ACCOUNT_BLOCK;
    protected readonly effectLine = EFFECT_LINE;
    protected readonly sameDate = SAME_DATE;
    protected readonly cancelClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg! max-sm:flex-1`;
    protected readonly payment = signal<RecurringPayment | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly occurrences = signal<readonly Occurrence[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly staleNotice = signal(false);

    protected readonly notFound = computed(() => !isPaymentId(this.paymentId) || this.missing());
    protected readonly showForm = computed(
        () =>
            !this.notFound() &&
            this.loadError() === null &&
            this.payment() !== null &&
            this.accounts() !== null &&
            this.occurrences() !== null,
    );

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
    protected readonly subtitle = computed(() => {
        const payment = this.payment();
        const date = this.model().occurrenceDate;
        return payment === null || date === ""
            ? undefined
            : this.texts.confirmSubtitle(payment.name, this.dateText(date));
    });
    protected readonly amountHint = computed(() =>
        this.texts.amountReference(formatMoney(this.payment()?.amountInCents ?? 0)),
    );
    protected readonly preview = computed(() => {
        const account = this.account();
        return account === null ? null : previewAfter(account, parseMoney(this.model().amount));
    });

    constructor() {
        effect(() => {
            const value = this.model();
            untracked(() => {
                this.syncPosted(value);
            });
        });
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.initial !== null && JSON.stringify(this.model()) !== JSON.stringify(this.initial);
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
        const id = this.paymentId;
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
        const requested = this.requested === "" ? null : this.requested;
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
        if (fresh) {
            afterNextRender(
                () => {
                    this.confirmForm.amount().focusBoundControl();
                },
                { injector: this.injector },
            );
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        this.formError.set(null);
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
        const requested = this.requested;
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
                await this.finish(payment, outcome.confirmation.posting);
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
                return this.resolveUnknown(payment, value.occurrenceDate);
            case "forbidden":
            case "error":
                this.formError.set(outcome.message);
                return undefined;
        }
    }

    private async resolveUnknown(payment: RecurringPayment, occurrenceDate: string) {
        const resolved = await this.payments.resolveUnknown(payment.id, occurrenceDate);
        const posting = resolved.kind === "confirmed" ? resolved.occurrence.posting : null;
        if (resolved.kind === "not-confirmed" || posting === null) {
            this.formError.set(RECURRING_TEXTS.unknownNotConfirmed);
            return undefined;
        }
        await this.finish(payment, posting);
        return undefined;
    }

    // El aviso añade el ciclo solo cuando el banco asienta el cargo después del corte y pasa al siguiente.
    private async finish(payment: RecurringPayment, posting: Posting): Promise<void> {
        this.rememberFigures();
        const statement = posting.statement;
        this.toasts.show({
            variant: "success",
            message:
                statement?.shiftedToNextCycle === true
                    ? RECURRING_TEXTS.confirmedShiftedToast(payment.name, this.dateText(statement.cutOffDate))
                    : RECURRING_TEXTS.confirmedToast(payment.name),
        });
        await this.session.complete({ type: "recurring-confirmed", id: payment.id });
    }

    private rememberFigures(): void {
        const account = this.account();
        if (account === null) {
            return;
        }
        this.seen.remember(`${account.id}:balance`, account.balanceInCents);
        if (isCredit(account.type)) {
            this.seen.remember(`${account.id}:available`, account.availableCreditInCents);
        }
    }

    private async refreshAccounts(): Promise<void> {
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch {
            return;
        }
    }
}
