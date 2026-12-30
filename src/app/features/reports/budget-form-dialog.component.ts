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
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { Router } from "@angular/router";
import {
    ApiError,
    categoryRejectionOf,
    type CategoryRejectionReason,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    Categories,
    CATEGORY_FIELD_TEXTS,
    isSelectable,
    selectOptions,
    type CategoryScope,
} from "@app/core/categories";
import { ActiveGroup, GroupsApi, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    DateFieldComponent,
    ErrorStateComponent,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    MonthStepperComponent,
    NOW,
    SegmentedControlComponent,
    SelectFieldComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    ToastService,
    type ModalData,
    type SegmentedOption,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { BudgetMutations } from "./mutations.service";
import { contextFor, roleStateOf } from "./reports-context";
import {
    buildBudgetBody,
    monthOfBudget,
    validateBudgetForm,
    type Budget,
    type BudgetDraft,
    type BudgetMode,
    type CreateBudgetBody,
} from "./reports-model";
import { parseCategoriaParam, serializeBudgetListParams } from "./reports-params";
import type { WriteOutcome } from "@app/core/api/write-outcome";
import { REPORTS_MESSAGES, REPORTS_TEXTS } from "./reports-texts";
import { BUDGET_MONTHS_FORWARD, currentMonth, MONTHS_BACK, shiftMonth } from "./reports-time";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

type FieldKey = "category" | "amount" | "period";

const SERVER_FIELDS: Record<string, FieldKey> = {
    categoryId: "category",
    limitAmountInCents: "amount",
    periodStart: "period",
    periodEnd: "period",
};
const PILL = "rounded-full! px-gutter-lg!";

type DialogState = "active-error" | "no-house" | "blocked" | "roster-error" | "loading" | "form";

@Component({
    selector: "zx-budget-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        ErrorStateComponent,
        ModalFrameComponent,
        MoneyFieldComponent,
        MonthStepperComponent,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [compactLabels]="true" [session]="session" [title]="texts.title" [subtitle]="subtitle()">
            @switch (state()) {
                @case ("active-error") {
                    <zx-error-state (retry)="active.refresh()" />
                }
                @case ("no-house") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" icon="family_restroom" data-testid="no-house">
                            {{ frame.noHouseMessage }}
                        </zx-alert>
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </div>
                }
                @case ("blocked") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" icon="lock" data-testid="read-only">{{ texts.readOnly }}</zx-alert>
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </div>
                }
                @case ("roster-error") {
                    <zx-error-state [title]="frame.rosterError" [message]="reviewLabel" (retry)="retryRoster()" />
                }
                @case ("loading") {
                    <zx-skeleton kind="card" [rows]="3" />
                }
                @default {
                    <form
                        [id]="formId"
                        class="zx-content-in flex flex-col gap-gutter-md"
                        novalidate
                        (submit)="onSubmit($event)"
                    >
                        <div
                            class="flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                            data-testid="no-edit"
                        >
                            <span
                                class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                                aria-hidden="true"
                                >info</span
                            >
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                budgetTexts.noEdit
                            }}</span>
                        </div>

                        @if (categoryList()?.status === "error") {
                            <zx-error-state
                                [compact]="true"
                                [title]="texts.categoriesError"
                                (retry)="loadCategories()"
                                data-testid="categories-error"
                            />
                        } @else {
                            <zx-select-field
                                class="min-w-0"
                                [label]="texts.categoryLabel"
                                [options]="categoryOptions()"
                                [value]="categoryId()"
                                [invalid]="issue('category') !== null"
                                [touched]="attempted() || issue('category') !== null"
                                [errors]="errorsOf('category')"
                                (valueChange)="pickCategory($event)"
                            />
                        }

                        <zx-money-field
                            [label]="texts.limitLabel"
                            [value]="amount()"
                            [invalid]="issue('amount') !== null"
                            [touched]="attempted() || issue('amount') !== null"
                            [errors]="errorsOf('amount')"
                            (valueChange)="amount.set($event)"
                        />

                        <zx-segmented-control
                            [boxed]="true"
                            [label]="texts.periodLabel"
                            [options]="modeOptions"
                            [value]="mode()"
                            (valueChange)="changeMode($event)"
                        />
                        @if (mode() === "month") {
                            <zx-month-stepper
                                class="zx-content-in"
                                size="md"
                                [label]="texts.monthLabel"
                                [value]="month()"
                                [min]="monthMin()"
                                [max]="monthMax()"
                                (valueChange)="month.set($event)"
                            />
                        } @else {
                            <div class="zx-content-in grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                                <zx-date-field
                                    [label]="texts.fromLabel"
                                    [value]="from()"
                                    [invalid]="issue('period') !== null"
                                    [touched]="attempted() || issue('period') !== null"
                                    [errors]="[]"
                                    (valueChange)="from.set($event)"
                                />
                                <zx-date-field
                                    [label]="texts.toLabel"
                                    [value]="to()"
                                    [min]="from() || undefined"
                                    [invalid]="issue('period') !== null"
                                    [touched]="attempted() || issue('period') !== null"
                                    [errors]="errorsOf('period')"
                                    (valueChange)="to.set($event)"
                                />
                            </div>
                        }
                        @if (mode() === "month" && issue("period"); as message) {
                            <p class="m-0 text-body-md text-error" role="alert" data-testid="period-error">
                                {{ message }}
                            </p>
                        }

                        <div class="grid empty:hidden" data-testid="form-error-panel" aria-live="polite">
                            @if (formError(); as message) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-alert variant="error">{{ message }}</zx-alert>
                                    </div>
                                </div>
                            }
                        </div>
                        <div class="grid empty:hidden" data-testid="unknown-panel" aria-live="polite">
                            @if (unknownResult()) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="flex min-h-0 flex-col gap-gutter-sm">
                                        <zx-alert variant="warning" icon="help">{{ unknown.message }}</zx-alert>
                                        <button
                                            type="button"
                                            class="w-fit"
                                            [class]="secondaryClasses"
                                            data-testid="review"
                                            (click)="review()"
                                        >
                                            {{ unknown.review }}
                                        </button>
                                    </div>
                                </div>
                            }
                        </div>
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                    <button type="button" [class]="backClasses" (click)="session.requestClose()">
                        {{ texts.back }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="sending()"
                        [loadingLabel]="reports.working"
                        [blocked]="limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class BudgetFormDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly mutations = inject(BudgetMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly clock = inject(NOW);
    private finished = false;
    private preloaded = false;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly active = inject(ActiveGroup);
    private readonly categories = inject(Categories);
    protected readonly reports = REPORTS_TEXTS;
    protected readonly texts = REPORTS_TEXTS.form;
    protected readonly budgetTexts = REPORTS_TEXTS.budgets;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly unknown = REPORTS_TEXTS.unknown;
    protected readonly reviewLabel = REPORTS_TEXTS.review;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly backClasses = `${buttonClasses("secondary")} ${PILL}`;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly formId = "zx-budget-form";
    protected readonly modeOptions: readonly SegmentedOption[] = [
        { value: "month", label: REPORTS_TEXTS.form.modeMonth },
        { value: "range", label: REPORTS_TEXTS.form.modeRange },
    ];

    protected readonly thisMonth = computed(() => currentMonth(this.clock()));
    protected readonly monthMin = computed(() => shiftMonth(this.thisMonth(), -MONTHS_BACK));
    protected readonly monthMax = computed(() => shiftMonth(this.thisMonth(), BUDGET_MONTHS_FORWARD));
    protected readonly categoryId = signal("");
    protected readonly amount = signal("");
    protected readonly mode = signal<BudgetMode>("month");
    protected readonly month = signal(currentMonth(this.clock()));
    protected readonly from = signal("");
    protected readonly to = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    private readonly serverErrors = signal<Partial<Record<FieldKey, string[]>>>({});

    protected readonly state = computed<DialogState>(() => {
        const status = this.active.status();
        const id = this.active.activeId();
        if (status === "error") {
            return "active-error";
        }
        if (this.auth.role() === "READER") {
            return "blocked";
        }
        if (id === null) {
            return status === "ready" ? "no-house" : "loading";
        }
        const roleState = roleStateOf(this.directory, id);
        if (roleState !== "ready") {
            return roleState === "failed" ? "roster-error" : "loading";
        }
        return contextFor(this.auth, this.directory, id).canWrite ? "form" : "blocked";
    });
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : REPORTS_TEXTS.household(name);
    });
    private readonly draft = computed<BudgetDraft>(() => ({
        categoryId: this.categoryId(),
        amount: this.amount(),
        mode: this.mode(),
        month: this.month(),
        from: this.from(),
        to: this.to(),
    }));
    private readonly errors = computed(() => (this.attempted() ? validateBudgetForm(this.draft()) : {}));
    private readonly categoryScope = computed<CategoryScope | null>(() => {
        const groupId = this.active.activeId();
        return groupId === null ? null : { kind: "household", groupId };
    });
    protected readonly categoryList = computed(() => {
        const scope = this.categoryScope();
        return scope === null ? null : this.categories.state(scope);
    });
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: this.texts.categoryPlaceholder },
        ...selectOptions(this.categoryList()?.items ?? []),
    ]);

    // Se declara tras el borrador para que la firma inicial sea la del formulario sin tocar.
    private initial = this.signature();

    protected readonly limit = limitUsage({
        resources: ["budgets"],
        groupId: () => this.active.activeId(),
        writes: true,
    });

    constructor() {
        effect(() => {
            const scope = this.categoryScope();
            untracked(() => {
                if (scope !== null) {
                    this.categories.load(scope);
                }
            });
        });
        effect(() => {
            const list = this.categoryList();
            untracked(() => {
                const current = this.categoryId();
                if (list?.status === "ready" && current !== "" && !isSelectable(list.items, current)) {
                    this.categoryId.set("");
                }
            });
        });
        effect(() => {
            const id = this.active.activeId();
            untracked(() => {
                if (id !== null) {
                    this.directory.requestRosters([id]);
                }
            });
        });
        effect(() => {
            const list = this.categoryList();
            const wanted = parseCategoriaParam(this.session.params);
            if (list?.status !== "ready" || wanted === null || this.preloaded) {
                return;
            }
            untracked(() => {
                this.preloaded = true;
                if (isSelectable(list.items, wanted)) {
                    this.categoryId.set(wanted);
                    this.initial = this.signature();
                }
            });
        });
        let focused = false;
        effect(() => {
            if (this.state() === "form" && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        document.querySelector<HTMLElement>("zx-budget-form-dialog select")?.focus();
                    },
                    { injector: this.injector },
                );
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && this.signature() !== this.initial;
    }

    // El rechazo de la categoría vacía el campo: su motivo manda sobre el «obligatorio» local.
    protected issue(field: FieldKey): string | null {
        return this.errorsOf(field).at(0)?.message ?? null;
    }

    protected errorsOf(field: FieldKey) {
        const own = this.errors()[field];
        const server = this.serverErrors()[field] ?? [];
        const local = own === undefined ? [] : [own];
        const messages = field === "category" && server.length > 0 ? server : [...local, ...server];
        return messages.map((message) => ({ kind: field, message }));
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected changeMode(value: string): void {
        this.mode.set(value === "range" ? "range" : "month");
    }

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected async review(): Promise<void> {
        await this.finish("", this.month());
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.sending()) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.serverErrors.set({});
        this.attempted.set(true);
        const groupId = this.active.activeId();
        const body = groupId === null ? null : buildBudgetBody(this.draft(), groupId);
        if (body === null) {
            this.focusFirstInvalid();
            return;
        }
        this.sending.set(true);
        try {
            await this.handle(await this.mutations.create(body), body);
        } finally {
            if (!this.finished) {
                this.sending.set(false);
            }
        }
    }

    private signature(): string {
        return JSON.stringify(this.draft());
    }

    private focusFirstInvalid(): void {
        afterNextRender(
            () => {
                document.querySelector<HTMLElement>("zx-budget-form-dialog [aria-invalid='true']")?.focus();
            },
            { injector: this.injector },
        );
    }

    private async finish(id: string, month: string): Promise<void> {
        this.finished = true;
        await this.session.complete({ type: "budget-saved", id });
        await this.router.navigate(["/presupuestos"], {
            queryParams: serializeBudgetListParams({ view: "month", month, page: 1 }, this.clock()),
        });
    }

    private async handle(outcome: WriteOutcome<Budget>, body: CreateBudgetBody): Promise<void> {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: this.texts.created });
                await this.finish(outcome.value.id, monthOfBudget(outcome.value));
                return;
            case "validation":
                this.bindInvalid(outcome.error);
                return;
            case "forbidden":
                this.formError.set(this.texts.forbidden);
                void this.checkAccess(body.groupId);
                return;
            case "conflict":
                this.formError.set(this.texts.conflict);
                return;
            case "unprocessable": {
                const reason = categoryRejectionOf(outcome.error);
                if (reason === null) {
                    this.formError.set(this.texts.unprocessable);
                } else {
                    this.rejectCategory(reason);
                }
                return;
            }
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return;
            default:
                this.unknownResult.set(true);
        }
    }

    // Un 403 del alta puede ser solo falta de rol; el hogar se descarta únicamente si ya no se puede leer.
    private async checkAccess(groupId: string): Promise<void> {
        this.directory.invalidateRoster(groupId);
        try {
            await firstValueFrom(this.groupsApi.members(groupId));
            this.directory.requestRosters([groupId]);
        } catch (error) {
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.active.drop(groupId);
            }
        }
    }

    private rejectCategory(reason: CategoryRejectionReason): void {
        this.categoryId.set("");
        this.serverErrors.set({ category: [CATEGORY_FIELD_TEXTS[reason]] });
        const scope = this.categoryScope();
        if (scope !== null) {
            void this.categories.refresh(scope);
        }
    }

    protected pickCategory(value: string): void {
        this.categoryId.set(value);
        this.serverErrors.update((errors) => ({ ...errors, category: [] }));
    }

    protected loadCategories(): void {
        const scope = this.categoryScope();
        if (scope !== null) {
            this.categories.load(scope);
        }
    }

    private bindInvalid(error: ApiError): void {
        const found: Partial<Record<FieldKey, string[]>> = {};
        let unbound = false;
        for (const [field, messages] of groupFieldErrors(error)) {
            const key = splitFieldPath(field)?.join(".") ?? field;
            const target = Object.hasOwn(SERVER_FIELDS, key) ? SERVER_FIELDS[key] : undefined;
            if (target === undefined) {
                unbound = true;
                continue;
            }
            const translated = messages.map((text) => translateValidationMessage(key, text, REPORTS_MESSAGES));
            found[target] = [...new Set([...(found[target] ?? []), ...translated])];
        }
        this.serverErrors.set(found);
        if (unbound) {
            this.formError.set(describeApiError(error));
        }
    }
}
