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
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ExpenseCategories } from "@app/core/expense-categories";
import { ActiveGroup, GroupsApi, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    DateFieldComponent,
    ErrorStateComponent,
    leavePane,
    MoneyFieldComponent,
    MonthStepperComponent,
    NOW,
    PageHeaderComponent,
    SegmentedControlComponent,
    SelectFieldComponent,
    SkeletonComponent,
    ToastService,
    type HasUnsavedChanges,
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
import type { ReportsOutcome } from "./reports-outcome";
import { REPORTS_MESSAGES, REPORTS_TEXTS } from "./reports-texts";
import { BUDGET_MONTHS_FORWARD, currentMonth, MONTHS_BACK, shiftMonth } from "./reports-time";

type FieldKey = "category" | "amount" | "period";

const SERVER_FIELDS: Record<string, FieldKey> = {
    categoryId: "category",
    limitAmountInCents: "amount",
    periodStart: "period",
    periodEnd: "period",
};

@Component({
    selector: "zx-budget-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        DateFieldComponent,
        ErrorStateComponent,
        MoneyFieldComponent,
        MonthStepperComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="subtitle()" />

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (roleState() === "failed") {
            <zx-error-state [compact]="true" [title]="frame.rosterError" (retry)="retryRoster()" />
        } @else if (!formReady()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <zx-alert variant="info" icon="info" data-testid="no-edit">{{ budgetTexts.noEdit }}</zx-alert>

                @if (categories.status() === "error") {
                    <zx-error-state
                        [compact]="true"
                        [title]="texts.categoriesError"
                        (retry)="categories.load()"
                        data-testid="categories-error"
                    />
                } @else {
                    <zx-select-field
                        [label]="texts.categoryLabel"
                        [options]="categoryOptions()"
                        [value]="categoryId()"
                        [invalid]="issue('category') !== null"
                        [touched]="attempted() || issue('category') !== null"
                        [errors]="errorsOf('category')"
                        (valueChange)="categoryId.set($event)"
                    />
                }

                <zx-money-field
                    [label]="texts.limitLabel"
                    placeholder="0.00"
                    [value]="amount()"
                    [invalid]="issue('amount') !== null"
                    [touched]="attempted() || issue('amount') !== null"
                    [errors]="errorsOf('amount')"
                    (valueChange)="amount.set($event)"
                />

                <zx-segmented-control
                    [label]="texts.periodLabel"
                    [options]="modeOptions"
                    [value]="mode()"
                    (valueChange)="changeMode($event)"
                />
                @if (mode() === "month") {
                    <zx-month-stepper
                        [label]="texts.monthLabel"
                        [value]="month()"
                        [min]="monthMin()"
                        [max]="monthMax()"
                        [current]="thisMonth()"
                        (valueChange)="month.set($event)"
                    />
                } @else {
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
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
                    <p class="m-0 text-body-md text-error" role="alert" data-testid="period-error">{{ message }}</p>
                }

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/presupuestos">{{ texts.back }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="sending()"
                        [loadingLabel]="reports.working"
                    >
                        {{ texts.submit }}
                    </button>
                </div>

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
            </form>
        }
    `,
})
export class BudgetFormPageComponent implements HasUnsavedChanges {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly mutations = inject(BudgetMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly clock = inject(NOW);
    private readonly route = inject(ActivatedRoute);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private leaving = false;
    private initial: string | null = null;
    private preloaded = false;
    private openedGroup: string | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly categories = inject(ExpenseCategories);
    protected readonly reports = REPORTS_TEXTS;
    protected readonly texts = REPORTS_TEXTS.form;
    protected readonly budgetTexts = REPORTS_TEXTS.budgets;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly unknown = REPORTS_TEXTS.unknown;
    protected readonly secondaryClasses = buttonClasses("secondary");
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

    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    private readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly formReady = computed(
        () => this.active.status() === "ready" && this.active.activeId() !== null && this.roleState() === "ready",
    );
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
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: this.texts.categoryPlaceholder },
        ...(this.categories.categories() ?? []).map((category) => ({ value: category.id, label: category.name })),
    ]);

    constructor() {
        this.categories.load();
        effect(() => {
            const status = this.active.status();
            const id = this.active.activeId();
            untracked(() => {
                if (status !== "ready") {
                    return;
                }
                if (id === null) {
                    this.leave();
                    return;
                }
                this.openedGroup = id;
                this.directory.requestRosters([id]);
            });
        });
        effect(() => {
            if (this.formReady() && !this.ctx().canWrite) {
                untracked(() => {
                    this.toasts.show({ variant: "warning", message: this.texts.readOnly });
                    this.leave();
                });
            } else if (this.formReady()) {
                untracked(() => {
                    this.initial ??= this.signature();
                });
            }
        });
        effect(() => {
            const status = this.categories.status();
            const wanted = parseCategoriaParam(this.query());
            if (status !== "ready" || wanted === null || this.preloaded) {
                return;
            }
            untracked(() => {
                this.preloaded = true;
                if (this.categories.byId(wanted) !== undefined) {
                    this.categoryId.set(wanted);
                    this.initial = null;
                    this.initial = this.signature();
                }
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && this.signature() !== this.initial;
    }

    protected issue(field: FieldKey): string | null {
        return this.errors()[field] ?? this.serverErrors()[field]?.[0] ?? null;
    }

    protected errorsOf(field: FieldKey) {
        const own = this.errors()[field];
        const server = this.serverErrors()[field] ?? [];
        return [...(own === undefined ? [] : [own]), ...server].map((message) => ({ kind: field, message }));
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

    protected review(): void {
        this.unknownResult.set(false);
        this.leaving = true;
        void this.router.navigate(["/presupuestos"], {
            queryParams: serializeBudgetListParams({ view: "month", month: this.month(), page: 1 }, this.clock()),
        });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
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
            this.handle(await this.mutations.create(body), body);
        } finally {
            if (!this.leaving) {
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
                document.querySelector<HTMLElement>("zx-budget-form-page [aria-invalid='true']")?.focus();
            },
            { injector: this.injector },
        );
    }

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/presupuestos"], { replaceUrl: true });
    }

    private handle(outcome: ReportsOutcome<Budget>, body: CreateBudgetBody): void {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: this.texts.created });
                this.leaving = true;
                void this.router.navigate(["/presupuestos"], {
                    queryParams: serializeBudgetListParams(
                        { view: "month", month: monthOfBudget(outcome.value), page: 1 },
                        this.clock(),
                    ),
                    replaceUrl: true,
                });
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
            case "unprocessable":
                this.formError.set(this.texts.unprocessable);
                return;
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
