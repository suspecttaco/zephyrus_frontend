import { DIALOG_DATA } from "@angular/cdk/dialog";
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    type ElementRef,
    inject,
    Injector,
    signal,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { disabled, form, submit, validate, FormField, type FieldTree } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import {
    CATEGORIES_LOAD_ERROR,
    CATEGORY_FIELD_TEXTS,
    injectPersonalCategories,
    keptOptions,
    selectOptions,
} from "@app/core/categories";
import { isInstallmentMessage, RealtimeClient } from "@app/core/realtime";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    parseMoney,
    SelectFieldComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
    type SelectOption,
} from "@app/shared";
import { filter, firstValueFrom, map, merge } from "rxjs";
import { PeopleApi } from "../people/people-api.service";
import { InstallmentEditDebtsComponent } from "./installment-edit-debts.component";
import {
    debtAmountsOf,
    debtFloor,
    debtProblem,
    editBody,
    editFormOf,
    editsAmounts,
    rebaseForm,
    type DebtTexts,
    type EditFormValue,
} from "./installment-edit-model";
import { InstallmentEditReviewComponent } from "./installment-edit-review.component";
import { InstallmentEdit, type EditFailure } from "./installment-edit.service";
import { InstallmentFormSkeletonComponent } from "./installment-form-skeleton.component";
import {
    MAX_INSTALLMENTS,
    monthlyFor,
    type EditPurchaseBody,
    type EditPurchaseResult,
    type InstallmentPurchase,
} from "./installment-model";
import { InstallmentMonthsFieldComponent } from "./installment-months-field.component";
import { InstallmentsApi } from "./installments-api.service";
import { INSTALLMENT_MESSAGES, INSTALLMENT_TEXTS } from "./installments-texts";

const DESCRIPTION_MAX = 1000;

@Component({
    selector: "zx-installment-edit-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        FormField,
        InstallmentEditDebtsComponent,
        InstallmentEditReviewComponent,
        InstallmentFormSkeletonComponent,
        InstallmentMonthsFieldComponent,
        ModalFrameComponent,
        MoneyFieldComponent,
        SelectFieldComponent,
        TextFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.editTitle" [subtitle]="texts.editSubtitle">
            @if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (purchase(); as data) {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-md"
                    novalidate
                    (submit)="onSubmit($event)"
                >
                    <div
                        #errorPanel
                        class="grid rounded empty:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        tabindex="-1"
                        data-testid="form-error-panel"
                    >
                        @if (formError(); as message) {
                            <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                <div class="min-h-0">
                                    <zx-alert variant="error">{{ message }}</zx-alert>
                                </div>
                            </div>
                        }
                    </div>
                    <div class="grid empty:hidden" data-testid="changed-panel">
                        @if (changedElsewhere()) {
                            <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                <div class="min-h-0">
                                    <zx-alert variant="info">{{ texts.purchaseChanged }}</zx-alert>
                                </div>
                            </div>
                        }
                    </div>
                    @if (reviewing(); as current) {
                        <div class="zx-pane zx-pane-in-forward" data-testid="review-step">
                            <div class="flex min-h-0 flex-col gap-gutter-md">
                                <zx-installment-edit-review [before]="data" [result]="current" />
                                @if (current.debts.length > 0) {
                                    <zx-installment-edit-debts
                                        [(open)]="adjustOpen"
                                        [debts]="current.debts"
                                        [names]="names()"
                                        [values]="debtTexts()"
                                        [serverErrors]="debtErrors()"
                                        [totalInCents]="current.purchase.totalAmountInCents"
                                        [excessInCents]="current.debtExcessInCents"
                                        (amountChange)="setDebt($event.id, $event.value)"
                                    />
                                }
                            </div>
                        </div>
                    } @else {
                        <div [class]="returned() ? 'zx-pane zx-pane-in-backward' : ''">
                            <div class="flex min-h-0 flex-col gap-gutter-md">
                                @if (data.status === "CANCELLED") {
                                    <p
                                        class="font-body text-body-md text-on-surface-variant"
                                        data-testid="cancelled-note"
                                    >
                                        {{ texts.cancelledOnlyTexts }}
                                    </p>
                                }
                                <div class="grid grid-cols-1 items-start gap-gutter-md sm:grid-cols-2">
                                    <div data-autofocus>
                                        <zx-text-field
                                            [label]="texts.description"
                                            [hint]="nameHint()"
                                            [formField]="editForm.description"
                                        />
                                    </div>
                                    @if (categories.list().status === "error") {
                                        <zx-error-state
                                            [compact]="true"
                                            [title]="categoriesError"
                                            [error]="categories.list().error"
                                            (retry)="categories.refresh()"
                                            data-testid="categories-error"
                                        />
                                    } @else {
                                        <zx-select-field
                                            [label]="texts.category"
                                            [hint]="categoryHint()"
                                            [options]="categoryOptions()"
                                            [formField]="editForm.category"
                                        />
                                    }
                                    <zx-money-field [label]="texts.total" [formField]="editForm.total" />
                                </div>
                                <zx-installment-months-field
                                    inputId="zx-installment-edit-months"
                                    [value]="model().installments"
                                    [messages]="monthsMessages()"
                                    [disabled]="amountsBlocked()"
                                    (valueChange)="setInstallments($event)"
                                    (touch)="editForm.installments().markAsTouched()"
                                >
                                    <div aria-live="polite" class="empty:hidden" data-testid="edit-monthly">
                                        @if (newMonthly(); as summary) {
                                            <p class="font-body text-body-md tabular-nums text-on-surface-variant">
                                                {{ summary }}
                                            </p>
                                        }
                                    </div>
                                </zx-installment-months-field>
                            </div>
                        </div>
                    }
                </form>
            } @else {
                <zx-installment-form-skeleton [withCards]="false" />
            }
            @if (purchase() !== null && loadError() === null) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    @if (reviewing()) {
                        <button
                            type="button"
                            [class]="secondaryClasses"
                            data-testid="back-to-edit"
                            (click)="backToForm()"
                        >
                            {{ texts.backToEdit }}
                        </button>
                    } @else {
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ texts.cancel }}
                        </button>
                    }
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        [attr.form]="formId"
                        [loading]="editForm().submitting()"
                        [loadingLabel]="sending() === 'review' ? texts.reviewing : texts.saving"
                        [blocked]="blocked()"
                    >
                        {{ submitLabel() }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class InstallmentEditDialogComponent {
    private readonly api = inject(InstallmentsApi);
    private readonly edits = inject(InstallmentEdit);
    private readonly toasts = inject(ToastService);
    private readonly router = inject(Router);
    private attempt = 0;
    private stale = false;
    private revertedCategory = false;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly id = this.session.params.get("id") ?? "";
    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly secondaryClasses = `${buttonClasses("secondary")} rounded-full! px-gutter-lg!`;
    protected readonly formId = "zx-installment-edit-form";
    protected readonly categories = injectPersonalCategories("open");
    protected readonly categoriesError = CATEGORIES_LOAD_ERROR;
    protected readonly purchase = signal<InstallmentPurchase | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly changedElsewhere = signal(false);

    private readonly people = inject(PeopleApi);
    private readonly injector = inject(Injector);
    private readonly errorPanel = viewChild<ElementRef<HTMLElement>>("errorPanel");
    private readonly reviewView = viewChild(InstallmentEditReviewComponent);
    private readonly debtsView = viewChild(InstallmentEditDebtsComponent);
    private readonly monthsView = viewChild(InstallmentMonthsFieldComponent);

    protected readonly step = signal<"form" | "review">("form");
    protected readonly returned = signal(false);
    protected readonly sending = signal<"review" | "save">("save");
    private readonly review = signal<{ result: EditPurchaseResult; key: string } | null>(null);
    protected readonly debtTexts = signal<DebtTexts>({});
    protected readonly debtErrors = signal<DebtTexts>({});
    protected readonly adjustOpen = signal(false);
    protected readonly names = signal<DebtTexts>({});
    private readonly unidentified = signal(false);
    protected readonly amountsBlocked = computed(() => this.unidentified() || this.purchase()?.status === "CANCELLED");

    protected readonly model = signal<EditFormValue>({ description: "", category: "", total: "", installments: 1 });
    protected readonly editForm = form(this.model, (path) => {
        validate(path.description, ({ value }) => {
            const length = value().trim().length;
            if (length === 0) {
                return { kind: "description", message: INSTALLMENT_TEXTS.descriptionRequired };
            }
            return length > DESCRIPTION_MAX
                ? { kind: "descriptionLength", message: INSTALLMENT_TEXTS.descriptionTooLong }
                : undefined;
        });
        disabled(path.total, { when: () => this.amountsBlocked() });
        validate(path.total, ({ value, valueOf }) => {
            const total = parseMoney(value());
            if (total === null) {
                return { kind: "total", message: INSTALLMENT_TEXTS.amountInvalid };
            }
            const count = valueOf(path.installments);
            return count >= 1 && count <= MAX_INSTALLMENTS && monthlyFor(total, count) === null
                ? { kind: "totalSize", message: INSTALLMENT_TEXTS.amountTooLarge }
                : undefined;
        });
        validate(path.installments, ({ value }) =>
            Number.isInteger(value()) && value() >= 1 && value() <= MAX_INSTALLMENTS
                ? undefined
                : { kind: "installments", message: INSTALLMENT_TEXTS.installmentsInvalid },
        );
    });

    private readonly amountsEdited = computed(() => {
        const data = this.purchase();
        return data !== null && editsAmounts(data, this.model());
    });
    private readonly body = computed<EditPurchaseBody>(() => {
        const data = this.purchase();
        if (data === null) {
            return {};
        }
        const debts = this.review()?.result.debts ?? [];
        return editBody(data, this.model(), debtAmountsOf(debts, this.debtTexts()));
    });
    protected readonly changed = computed(() => this.amountsEdited() || Object.keys(this.body()).length > 0);
    // Solo se guardan importes con la revisión de exactamente este cuerpo.
    private readonly fresh = computed(() => this.review()?.key === JSON.stringify(this.body()));
    protected readonly reviewing = computed(() => (this.step() === "review" ? (this.review()?.result ?? null) : null));
    private readonly impossible = computed(() => {
        const result = this.reviewing();
        return result !== null && debtFloor(result.debts, result.purchase.totalAmountInCents) !== null;
    });
    protected readonly blocked = computed(() => {
        const result = this.reviewing();
        if (result === null) {
            return !this.changed();
        }
        return this.impossible() || (this.fresh() && result.debtExcessInCents > 0);
    });
    protected readonly submitLabel = computed(() => {
        const result = this.reviewing();
        if (result === null) {
            return this.amountsEdited() ? INSTALLMENT_TEXTS.reviewChanges : INSTALLMENT_TEXTS.saveChanges;
        }
        if (this.impossible()) {
            return INSTALLMENT_TEXTS.saveChanges;
        }
        if (!this.fresh()) {
            return INSTALLMENT_TEXTS.reviewChanges;
        }
        const risky =
            result.warnings.length > 0 || result.balanceInFavorInCents > 0 || (result.availableCreditInCents ?? 0) < 0;
        return risky ? INSTALLMENT_TEXTS.saveAnyway : INSTALLMENT_TEXTS.saveChanges;
    });
    protected readonly newMonthly = computed(() => {
        const total = parseMoney(this.model().total);
        const count = this.model().installments;
        const monthly = total === null ? null : monthlyFor(total, count);
        return monthly === null || !this.amountsEdited()
            ? null
            : INSTALLMENT_TEXTS.summaryMonthly(count, formatMoney(monthly));
    });
    protected readonly monthsMessages = computed(() => {
        const state = this.editForm.installments();
        return state.invalid() && state.touched()
            ? state.errors().flatMap((error) => (error.message ? [error.message] : []))
            : [];
    });
    protected readonly nameHint = computed(() =>
        this.body().description === undefined ? undefined : INSTALLMENT_TEXTS.nameChangesMovements,
    );
    protected readonly categoryHint = computed(() =>
        this.body().category === undefined ? undefined : INSTALLMENT_TEXTS.categoryChangesCharges,
    );
    protected readonly categoryOptions = computed<SelectOption[]>(() => {
        const list = this.categories.list();
        const options = selectOptions(list.items, this.purchase()?.category ?? null);
        return [
            { value: "", label: INSTALLMENT_TEXTS.noCategory },
            ...keptOptions(options, list.status, this.model().category),
        ];
    });

    constructor() {
        const realtime = inject(RealtimeClient);
        merge(
            realtime.messages$.pipe(
                filter((message) => isInstallmentMessage(message) && message.data.purchaseId === this.id),
                map(() => undefined),
            ),
            realtime.resynced$,
        )
            .pipe(takeUntilDestroyed())
            .subscribe(() => void this.reread());
        void this.load();
    }

    hasUnsavedChanges(): boolean {
        return this.changed();
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected setInstallments(installments: number): void {
        this.model.update((current) => ({ ...current, installments }));
    }

    protected setDebt(id: string, value: string): void {
        this.debtTexts.update((texts) => ({ ...texts, [id]: value }));
        this.debtErrors.update((errors) => Object.fromEntries(Object.entries(errors).filter(([key]) => key !== id)));
        this.formError.set(null);
    }

    protected backToForm(): void {
        this.returned.set(true);
        this.step.set("form");
        this.formError.set(null);
        this.afterRender(() => {
            this.editForm.total().focusBoundControl();
        });
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        this.purchase.set(null);
        try {
            const data = await firstValueFrom(this.api.get(this.id));
            if (current !== this.attempt) {
                return;
            }
            this.model.set(editFormOf(data));
            this.purchase.set(data);
            // El modal se abre con el esqueleto: el foco inicial se pone cuando ya hay campos.
            this.afterRender(() => {
                this.editForm.description().focusBoundControl();
            });
        } catch (error) {
            if (current !== this.attempt) {
                return;
            }
            if (error instanceof ApiError && error.status === 404) {
                await this.leaveGone();
                return;
            }
            this.loadError.set(error);
        }
    }

    // El rechazo de una categoría ya devuelta a la anterior no debe impedir guardar el resto.
    // El error del servidor solo se descarta cuando el valor cambia, así que se cambia y se repone.
    private dropCategoryRejection(): void {
        if (!this.revertedCategory) {
            return;
        }
        this.revertedCategory = false;
        const field = this.editForm.category();
        const value = field.value();
        field.value.set(`${value} `);
        field.errors();
        field.value.set(value);
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.blocked() || this.editForm().submitting()) {
            return;
        }
        if (this.debtsView()?.focusInvalid()) {
            this.adjustOpen.set(true);
            return;
        }
        this.formError.set(null);
        this.changedElsewhere.set(false);
        this.dropCategoryRejection();
        const reviewFirst = this.amountsEdited() && (this.step() === "form" || !this.fresh());
        this.sending.set(reviewFirst ? "review" : "save");
        const succeeded = await submit(this.editForm, {
            action: async () => (reviewFirst ? this.simulate() : this.save()),
            onInvalid: () => {
                this.showInvalid();
            },
        });
        if (!succeeded) {
            this.showInvalid();
        }
        // Un aviso llegado durante el envío se atiende al terminar, por si el guardado no prosperó.
        if (this.stale) {
            this.stale = false;
            await this.reread();
        }
    }

    private afterRender(run: () => void): void {
        afterNextRender(run, { injector: this.injector });
    }

    private showInvalid(): void {
        const first = this.editForm().errorSummary().at(0)?.fieldTree;
        if (first === undefined) {
            return;
        }
        this.returned.set(this.step() === "review");
        this.step.set("form");
        const focus = () => {
            if (first === (this.editForm.installments as unknown)) {
                this.monthsView()?.focus();
            } else {
                first().focusBoundControl();
            }
        };
        focus();
        this.afterRender(focus);
    }

    private showError(message: string): void {
        this.formError.set(message);
        this.afterRender(() => this.errorPanel()?.nativeElement.focus());
    }

    private async simulate() {
        const sent = this.body();
        const typed = JSON.stringify([this.model(), this.debtTexts()]);
        const outcome = await this.edits.preview(this.id, sent);
        if (outcome.kind !== "ok") {
            return this.rejected(outcome, sent);
        }
        // Una respuesta que llega con el formulario ya cambiado describe otra edición.
        if (typed === JSON.stringify([this.model(), this.debtTexts()])) {
            this.showReview(outcome.result, sent);
            this.afterRender(() => this.reviewView()?.focus());
        }
        return undefined;
    }

    private async save() {
        const sent = this.body();
        const outcome = await this.edits.save(this.id, sent);
        if (outcome.kind !== "ok") {
            return this.rejected(outcome, sent);
        }
        await this.session.complete({ type: "purchase-updated", id: this.id });
        return undefined;
    }

    private showReview(result: EditPurchaseResult, sent: EditPurchaseBody): void {
        this.review.set({ result, key: JSON.stringify(sent) });
        this.step.set("review");
        if (result.debtExcessInCents > 0) {
            this.adjustOpen.set(true);
        }
        void this.resolveNames(result);
    }

    private async resolveNames(result: EditPurchaseResult): Promise<void> {
        const missing = [...new Set(result.debts.map((debt) => debt.contactId))].filter(
            (id) => this.names()[id] === undefined,
        );
        await Promise.all(
            missing.map(async (id) => {
                try {
                    const contact = await firstValueFrom(this.people.contact(id));
                    this.names.update((names) => ({ ...names, [id]: contact.name }));
                } catch {
                    return;
                }
            }),
        );
    }

    private async rejected(outcome: EditFailure, sent: EditPurchaseBody) {
        switch (outcome.kind) {
            case "category":
                this.toForm();
                return this.categoryRejected(outcome.reason, sent.category !== undefined);
            case "advances":
                this.toForm();
                return this.fieldError(
                    this.editForm.total,
                    INSTALLMENT_TEXTS.advancesExceed(formatMoney(outcome.minimumTotalInCents)),
                );
            case "credit": {
                this.toForm();
                const available = outcome.availableInCents;
                this.formError.set(
                    INSTALLMENT_TEXTS.editCreditLimit(available === null ? null : formatMoney(available)),
                );
                return this.fieldError(this.editForm.total, INSTALLMENT_TEXTS.editCreditLimitField);
            }
            case "invalid":
                return this.invalid(outcome.error, sent);
            case "debts-changed":
                await this.reviewDebtsAgain(sent);
                return undefined;
            case "cancelled":
                this.stale = true;
                return undefined;
            case "unidentified":
                this.lockAmounts();
                return undefined;
            case "gone":
                await this.leaveGone();
                return undefined;
            case "error":
                this.showError(outcome.message);
                return undefined;
            case "busy":
                return undefined;
        }
    }

    private fieldError(field: FieldTree<unknown>, message: string) {
        return [{ kind: "server", fieldTree: field, message }];
    }

    private toForm(): void {
        this.returned.set(this.step() === "review");
        this.step.set("form");
    }

    private invalid(error: ApiError, sent: EditPurchaseBody) {
        const debts: Record<string, string> = {};
        const rest: ApiError["details"][number][] = [];
        const unlinked: string[] = [];
        for (const detail of error.details) {
            const match = /^debtAmounts(?:\D+(\d+))?/.exec(detail.field);
            if (match === null) {
                rest.push(detail);
                continue;
            }
            const index = match.at(1);
            const id = index === undefined ? undefined : sent.debtAmounts?.at(Number(index))?.debtId;
            if (id === undefined) {
                unlinked.push(detail.field);
            } else {
                debts[id] = INSTALLMENT_TEXTS.amountInvalid;
            }
        }
        const bound = bindServerErrors(
            new ApiError(error.status, error.code, error.message, rest),
            {
                description: this.editForm.description,
                category: this.editForm.category,
                totalAmountInCents: this.editForm.total,
                totalInstallments: this.editForm.installments,
            } as unknown as FieldTree<unknown>,
            INSTALLMENT_MESSAGES,
        );
        if (Object.keys(debts).length > 0) {
            this.debtErrors.set(debts);
            this.adjustOpen.set(true);
        }
        if (unlinked.length > 0 || bound.unbound.length > 0) {
            this.showError(INSTALLMENT_TEXTS.reviewData);
        }
        if (bound.errors.length > 0) {
            this.toForm();
        }
        return bound.errors;
    }

    // Sin los ajustes: un importe sobre una deuda que ya no está activa volvería a rechazarse.
    private async reviewDebtsAgain(sent: EditPurchaseBody): Promise<void> {
        const plain: EditPurchaseBody = { ...sent };
        delete plain.debtAmounts;
        const outcome = await this.edits.preview(this.id, plain);
        if (outcome.kind !== "ok") {
            await this.rejected(outcome, plain);
            return;
        }
        const active = new Set(
            outcome.result.debts.filter((debt) => debt.status === "ACTIVE").map((debt) => debt.debtId),
        );
        this.debtTexts.update((texts) => Object.fromEntries(Object.entries(texts).filter(([id]) => active.has(id))));
        this.showReview(outcome.result, plain);
        const below = outcome.result.debts.some((debt) => {
            const typed = this.debtTexts()[debt.debtId];
            return typed !== undefined && debtProblem(typed, debt) === "below";
        });
        if (below) {
            this.adjustOpen.set(true);
        }
        this.showError(INSTALLMENT_TEXTS.debtsChanged);
    }

    private lockAmounts(): void {
        const data = this.purchase();
        if (data === null) {
            return;
        }
        this.unidentified.set(true);
        const { total, installments } = editFormOf(data);
        this.model.update((value) => ({ ...value, total, installments }));
        this.review.set(null);
        this.toForm();
        this.showError(INSTALLMENT_TEXTS.unidentifiedCharges);
    }

    private async reread(): Promise<void> {
        if (this.session.closing()) {
            return;
        }
        if (this.editForm().submitting()) {
            this.stale = true;
            return;
        }
        const before = this.purchase();
        if (before === null) {
            if (this.loadError() === null) {
                await this.load();
            }
            return;
        }
        const current = ++this.attempt;
        try {
            const data = await firstValueFrom(this.api.get(this.id));
            if (current !== this.attempt || JSON.stringify(data) === JSON.stringify(before)) {
                return;
            }
            const rebased = rebaseForm(this.model(), editFormOf(before), editFormOf(data));
            if (data.status === "CANCELLED") {
                const { total, installments } = editFormOf(data);
                Object.assign(rebased, { total, installments });
            }
            this.review.set(null);
            this.toForm();
            this.model.set(rebased);
            this.purchase.set(data);
            this.changedElsewhere.set(true);
        } catch (error) {
            if (current === this.attempt && error instanceof ApiError && error.status === 404) {
                await this.leaveGone();
            }
        }
    }

    private async leaveGone(): Promise<void> {
        this.toasts.show({ variant: "warning", message: INSTALLMENT_TEXTS.purchaseGone });
        await this.session.complete();
        await this.router.navigate(["/movimientos"], { queryParams: { vista: "plazos" }, replaceUrl: true });
    }

    private categoryRejected(reason: keyof typeof CATEGORY_FIELD_TEXTS, sent: boolean) {
        // Reactivar una liquidada con su categoría archivada: la elección se conserva para que se cambie o se quite.
        if (reason === "category_archived" && !sent) {
            return this.fieldError(this.editForm.category, INSTALLMENT_TEXTS.reactivationArchived);
        }
        void this.categories.refresh();
        // Vuelve a la que tenía la compra: dejarlo vacío la quitaría con un segundo «Guardar».
        const previous = sent ? (this.purchase()?.category ?? "") : "";
        this.model.update((current) => ({ ...current, category: previous }));
        this.revertedCategory = sent;
        return this.fieldError(this.editForm.category, CATEGORY_FIELD_TEXTS[reason]);
    }
}
