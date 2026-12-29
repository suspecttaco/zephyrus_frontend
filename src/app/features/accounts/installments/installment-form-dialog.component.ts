import { DIALOG_DATA } from "@angular/cdk/dialog";
import { NgTemplateOutlet } from "@angular/common";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    ElementRef,
    inject,
    Injector,
    linkedSignal,
    signal,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { ApiError, availableInCentsOf, describeApiError, isLimitRejection } from "@app/core/api";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    currencySymbol,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatCurrency,
    formatLocale,
    formatMoney,
    leavePane,
    ModalFrameComponent,
    NOW,
    parseMoney,
    SeenValues,
    TIME_ZONE,
    todayCivil,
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
    formatPostingDate,
    INSTALLMENT_SHORTCUTS,
    MAX_INSTALLMENTS,
    monthlyFor,
    postingDateProblem,
    postingRange,
    reservedDebt,
    type CreateInstallmentBody,
    type InstallmentFormValue,
    type StatementWarning,
} from "./installment-model";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./installments-texts";
import { PostingWarningComponent } from "./posting-warning.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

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

@Component({
    selector: "zx-installment-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        InstallmentCardChoiceComponent,
        InstallmentFormSkeletonComponent,
        ModalFrameComponent,
        NgTemplateOutlet,
        PostingWarningComponent,
        RouterLink,
        ValueFlashDirective,
        LimitNoticeComponent,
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
                    <div
                        class="grid grid-cols-1 gap-gutter-md"
                        [class]="hasCutOff() ? 'sm:grid-cols-3' : 'sm:grid-cols-2'"
                    >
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
                        <div class="grid content-start empty:hidden">
                            @if (hasCutOff()) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-date-field
                                            [label]="texts.postedDate"
                                            [hint]="texts.postedHint"
                                            [min]="postedRange().min"
                                            [max]="postedRange().max"
                                            [value]="model().postedDate"
                                            [errors]="purchaseForm.postedDate().errors()"
                                            [invalid]="purchaseForm.postedDate().invalid()"
                                            [touched]="purchaseForm.postedDate().touched()"
                                            (valueChange)="setPostedDate($event)"
                                            (touch)="purchaseForm.postedDate().markAsTouched()"
                                        />
                                    </div>
                                </div>
                            }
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
                    <div class="grid empty:hidden">
                        @if (pendingWarning(); as pending) {
                            <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                <div class="min-h-0">
                                    <zx-posting-warning
                                        [warnings]="pending.warnings"
                                        [balanceInFavorInCents]="pending.balanceInFavorInCents"
                                    />
                                </div>
                            </div>
                        }
                    </div>
                    <zx-limit-notice [usage]="limit" />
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
                        [blocked]="limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ pendingWarning() ? texts.submitAnyway : texts.submit }}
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
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly postedField = viewChild(DateFieldComponent);
    private readonly warningBox = viewChild(PostingWarningComponent, { read: ElementRef });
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
        postedDate: "",
    });
    // Cualquier cambio del formulario invalida el aviso: hay que volver a simular.
    protected readonly pendingWarning = linkedSignal<
        InstallmentFormValue,
        { warnings: readonly StatementWarning[]; balanceInFavorInCents: number } | null
    >({ source: this.model, computation: () => null });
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
        validate(path.postedDate, ({ value }) => {
            const message = this.hasCutOff() && value() !== "" ? this.postedMessage(value()) : null;
            return message === null ? undefined : { kind: "postedDate", message };
        });
    });

    protected readonly cards = computed(() => sortByName((this.accounts() ?? []).filter((a) => isCredit(a.type))));
    // Abierta desde una tarjeta, esta viene elegida y no se muestra la lista de opciones.
    protected readonly fixedCard = computed(() => this.cards().find((a) => a.id === this.requestedCard) ?? null);
    private readonly selectedCard = computed(() => this.cards().find((a) => a.id === this.model().accountId) ?? null);
    protected readonly hasCutOff = computed(() => Boolean(this.selectedCard()?.cutOffDay));
    protected readonly subtitle = computed(() => {
        if (!this.hasCutOff()) {
            return INSTALLMENT_TEXTS.formSubtitle;
        }
        const posted = this.model().postedDate;
        const today = this.today();
        if (posted === "" || posted === today || postingDateProblem(posted, today) !== null) {
            return INSTALLMENT_TEXTS.formSubtitleCycle;
        }
        return posted < today
            ? INSTALLMENT_TEXTS.formSubtitlePosted
            : INSTALLMENT_TEXTS.formSubtitleFuture(formatPostingDate(posted));
    });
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

    protected readonly limit = limitUsage({
        resources: ["installment_purchases"],
        writes: true,
    });

    constructor() {
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected postedRange(): { min: string; max: string } {
        return postingRange(this.today());
    }

    protected setPostedDate(postedDate: string): void {
        this.model.update((current) => ({ ...current, postedDate }));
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
                postedDate: "",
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
        if (this.limit.full()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.purchaseForm, {
            action: async () => this.send(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!succeeded) {
            this.focusInvalid();
        }
    }

    // El campo de fecha no usa [formField] (chocaría con sus límites), así que recibe el foco aparte.
    private focusInvalid(): void {
        const first = this.purchaseForm().errorSummary().at(0)?.fieldTree;
        if (first === (this.purchaseForm.postedDate as unknown)) {
            this.postedField()?.focus();
        } else {
            first?.().focusBoundControl();
        }
    }

    private today(): string {
        return todayCivil(this.now(), this.timeZone);
    }

    private postedMessage(value: string): string | null {
        const today = this.today();
        const problem = postingDateProblem(value, today);
        if (problem === null) {
            return null;
        }
        return problem === "invalid" ? INSTALLMENT_TEXTS.postedInvalid : this.postedRangeMessage();
    }

    private postedRangeMessage(): string {
        const { min, max } = this.postedRange();
        return INSTALLMENT_TEXTS.postedRange(formatPostingDate(min), formatPostingDate(max));
    }

    private setInstallments(candidate: number): void {
        const installments = Math.min(MAX_INSTALLMENTS, Math.max(1, candidate));
        this.model.update((current) => ({ ...current, installments }));
        this.monthsText.set(String(installments));
    }

    private async send() {
        const value = this.model();
        // Una fecha a medio escribir deja el valor vacío y se registraría como hoy.
        if (this.host.nativeElement.querySelector<HTMLInputElement>("zx-date-field input")?.validity.badInput) {
            return [
                {
                    kind: "server",
                    fieldTree: this.purchaseForm.postedDate,
                    message: INSTALLMENT_TEXTS.postedInvalid,
                },
            ];
        }
        const today = this.today();
        const body = buildCreateBody(value, today, this.hasCutOff());
        if (body.postedDate && body.postedDate < today && this.pendingWarning() === null) {
            const proceed = await this.simulate(body, value);
            if (proceed !== true) {
                return proceed === false ? undefined : proceed;
            }
        }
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

    // true: se puede registrar; false: hay que esperar al usuario; cualquier otra cosa son errores de campo.
    private async simulate(body: CreateInstallmentBody, value: InstallmentFormValue) {
        let preview;
        try {
            preview = await firstValueFrom(this.api.preview(body));
        } catch (error) {
            return this.handleError(error, value) ?? false;
        }
        if (this.model() !== value) {
            return false;
        }
        if (preview.warnings.length === 0) {
            return true;
        }
        this.pendingWarning.set(preview);
        afterNextRender(() => (this.warningBox()?.nativeElement as HTMLElement | undefined)?.focus(), {
            injector: this.injector,
        });
        return false;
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
        if (!(error instanceof ApiError) || isLimitRejection(error)) {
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
                postedDate: fields.postedDate,
            } as unknown as FieldTree<unknown>;
            const bound = bindServerErrors(error, byApiName, {
                ...INSTALLMENT_MESSAGES,
                fieldFallbacks: { ...INSTALLMENT_MESSAGES.fieldFallbacks, postedDate: this.postedRangeMessage() },
            });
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
