import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    Injector,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { form, FormField, submit, validate, type FieldTree, type ValidationError } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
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
import {
    ActiveGroup,
    canManage,
    isUuid,
    MemberDirectory,
    roleOf,
    GroupsApi,
    type Member,
    withEmailOnDuplicates,
} from "@app/core/groups";
import {
    canUseExpense,
    canWriteDebts,
    HouseholdDebtsApi,
    statusMeta,
    type CreateDebtBody,
    type DebtExpense,
} from "@app/core/household-debts";
import {
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    buttonClasses,
    civilNoonIso,
    DateFieldComponent,
    DatePipe,
    DUE_DATE_TEXTS,
    EmptyStateComponent,
    ErrorStateComponent,
    isCivilDate,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    MoneyPipe,
    NOW,
    parseMoney,
    SegmentedControlComponent,
    SelectFieldComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type ModalData,
    type SegmentedOption,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { DebtMutations, type CreateOutcome } from "./debt-mutations.service";
import type { DebtsContext } from "./debts-context";
import { parseFormParams } from "./debts-params";
import { DEBT_MESSAGES, DEBT_TEXTS } from "./debts-texts";
import { ExpensePickerComponent } from "./expense-picker.component";
import { personOf } from "./people";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const CONCEPT_LIMIT = 200;
const NOTES_LIMIT = 500;
const DENSE = "sm:[&_input]:min-h-10 sm:[&_select]:min-h-10";

type Origin = "new" | "existing";

type DialogState =
    "active-error" | "no-house" | "expense-gone" | "load-error" | "categories-error" | "blocked" | "loading" | "form";

interface FormModel {
    debtorId: string;
    concept: string;
    notes: string;
    amount: string;
    categoryId: string;
    description: string;
    spent: string;
    date: string;
    payerId: string;
    dueDate: string;
}

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-household-debt-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        ButtonComponent,
        DateFieldComponent,
        DatePipe,
        EmptyStateComponent,
        ErrorStateComponent,
        ExpensePickerComponent,
        FormField,
        ModalFrameComponent,
        MoneyFieldComponent,
        MoneyPipe,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [compactLabels]="true" [session]="session" [title]="texts.formTitle" [subtitle]="subtitle()">
            @switch (state()) {
                @case ("active-error") {
                    <zx-error-state (retry)="active.refresh()" />
                }
                @case ("no-house") {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.noHouseTitle"
                        [message]="texts.noHouseMessage"
                    >
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
                    </zx-empty-state>
                }
                @case ("expense-gone") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" data-testid="expense-gone">{{ texts.expenseGone }}</zx-alert>
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </div>
                }
                @case ("load-error") {
                    <zx-error-state [error]="loadError()" (retry)="reload()" />
                }
                @case ("categories-error") {
                    <zx-error-state (retry)="loadCategories()" />
                }
                @case ("blocked") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" icon="lock" data-testid="read-only">{{
                            texts.readOnlyForm
                        }}</zx-alert>
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </div>
                }
                @case ("loading") {
                    <zx-skeleton kind="card" [rows]="4" />
                }
                @default {
                    <form
                        [id]="formId"
                        class="zx-content-in flex flex-col gap-gutter-md sm:gap-gutter-sm"
                        novalidate
                        (submit)="onSubmit($event)"
                    >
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
                                    <div class="min-h-0">
                                        <zx-alert variant="warning" icon="help">{{ texts.unknownResult }}</zx-alert>
                                    </div>
                                </div>
                            }
                        </div>

                        <zx-segmented-control
                            [pill]="true"
                            [label]="texts.originLabel"
                            [options]="originOptions"
                            [value]="origin()"
                            (valueChange)="changeOrigin($event)"
                        />
                        <div aria-live="polite">
                            @for (key of [origin()]; track key) {
                                <p
                                    class="zx-content-in m-0 font-label text-label-sm text-on-surface-variant text-pretty"
                                    data-testid="origin-help"
                                >
                                    {{ origin() === "new" ? texts.originNewHelp : texts.originExistingHelp }}
                                </p>
                            }
                        </div>

                        @if (origin() === "existing") {
                            @if (expense(); as chosen) {
                                <div
                                    class="zx-item-in flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    data-testid="chosen-expense"
                                >
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.chosenExpense
                                    }}</span>
                                    <span class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                                        <span
                                            class="min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            >{{ chosen.description }}</span
                                        >
                                        <span class="font-mono text-mono-md tabular-nums">{{
                                            chosen.amountInCents | zxMoney
                                        }}</span>
                                    </span>
                                    <span class="font-label text-label-md text-on-surface-variant">
                                        {{ chosen.date | zxDate }} · {{ payerName(chosen.paidBy) }}
                                    </span>
                                    @if (chosen.debts.length > 0) {
                                        <span class="font-label text-label-md text-on-surface-variant">{{
                                            texts.expenseDebts
                                        }}</span>
                                        <ul
                                            class="m-0 flex list-none flex-col gap-gutter-xs p-0"
                                            data-testid="expense-debts"
                                        >
                                            @for (item of chosen.debts; track item.id) {
                                                <li class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                                    <span class="min-w-0 [overflow-wrap:anywhere]">{{
                                                        payerName(item.debtorUserId)
                                                    }}</span>
                                                    <span class="flex items-center gap-gutter-sm">
                                                        <span class="font-mono tabular-nums">{{
                                                            item.amountInCents | zxMoney
                                                        }}</span>
                                                        <zx-badge
                                                            [tone]="meta(item.status).tone"
                                                            [icon]="meta(item.status).icon"
                                                            >{{ meta(item.status).label }}</zx-badge
                                                        >
                                                    </span>
                                                </li>
                                            }
                                        </ul>
                                    }
                                    <button
                                        type="button"
                                        class="w-fit"
                                        [class]="secondaryClasses"
                                        data-testid="change-expense"
                                        (click)="clearExpense()"
                                    >
                                        {{ texts.changeExpense }}
                                    </button>
                                </div>
                                @if (!usable()) {
                                    <zx-alert variant="warning" icon="lock" data-testid="not-usable">{{
                                        erased().has(chosen.paidBy)
                                            ? texts.payerDeleted
                                            : texts.registersBy(payerName(chosen.paidBy))
                                    }}</zx-alert>
                                }
                            } @else {
                                <zx-debt-expense-picker
                                    [groupId]="groupId() ?? ''"
                                    [ctx]="ctx()"
                                    [erased]="erased()"
                                    (chosen)="expense.set($event)"
                                />
                                @if (expenseIssue()) {
                                    <zx-alert variant="error" data-testid="expense-issue">{{
                                        texts.expenseRequired
                                    }}</zx-alert>
                                }
                            }
                        }

                        @if (debtorOptions().length <= 1) {
                            <zx-alert variant="warning" data-testid="no-debtors">{{ texts.noDebtors }}</zx-alert>
                        }

                        <div [class]="'grid grid-cols-1 gap-gutter-md sm:grid-cols-2 sm:gap-gutter-sm ' + dense">
                            @if (origin() === "new" && choosePayer()) {
                                <zx-select-field
                                    class="min-w-0"
                                    [label]="texts.payerLabel"
                                    [options]="payerOptions()"
                                    [formField]="debtForm.payerId"
                                />
                            }
                            <zx-select-field
                                class="min-w-0"
                                [class.sm:col-span-2]="!(origin() === 'new' && choosePayer())"
                                [label]="texts.debtorLabel"
                                [options]="debtorOptions()"
                                [formField]="debtForm.debtorId"
                            />
                            @if (origin() === "new" && choosePayer() && onBehalf()) {
                                <zx-alert
                                    class="sm:col-span-2"
                                    variant="info"
                                    icon="manage_accounts"
                                    data-testid="on-behalf"
                                    >{{ texts.onBehalf(payer()) }}</zx-alert
                                >
                            }
                            <zx-text-field
                                class="min-w-0 sm:col-span-2"
                                [label]="texts.conceptLabel"
                                [placeholder]="texts.conceptPlaceholder"
                                autocomplete="off"
                                data-autofocus
                                [formField]="debtForm.concept"
                            />
                            <zx-money-field class="min-w-0" [label]="texts.amountLabel" [formField]="debtForm.amount" />
                            @if (origin() === "new") {
                                <zx-money-field
                                    class="min-w-0"
                                    [label]="texts.spentLabel"
                                    [formField]="debtForm.spent"
                                />
                                <zx-select-field
                                    class="min-w-0"
                                    [label]="texts.categoryLabel"
                                    [options]="categoryOptions()"
                                    [formField]="debtForm.categoryId"
                                />
                                <zx-date-field class="min-w-0" [label]="texts.dateLabel" [formField]="debtForm.date" />
                                <zx-text-field
                                    class="min-w-0 sm:col-span-2"
                                    [label]="texts.descriptionLabel"
                                    [placeholder]="texts.descriptionPlaceholder"
                                    autocomplete="off"
                                    [formField]="debtForm.description"
                                />
                            }
                            <zx-text-field
                                class="min-w-0 sm:col-span-2"
                                [label]="texts.notesLabel"
                                [placeholder]="texts.notesHint"
                                [maxlength]="500"
                                autocomplete="off"
                                [formField]="debtForm.notes"
                            />
                            <zx-date-field
                                class="min-w-0 sm:col-span-2"
                                data-testid="due-date-field"
                                [label]="dueTexts.optionalLabel"
                                [hint]="texts.dueHint"
                                [notBefore]="today()"
                                [formField]="debtForm.dueDate"
                            />
                        </div>
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        data-testid="cancel"
                        [class]="secondaryClasses"
                        (click)="session.requestClose()"
                    >
                        {{ texts.formCancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="debtForm().submitting()"
                        [loadingLabel]="texts.submitting"
                        [blocked]="(origin() === 'existing' && expense() !== null && !usable()) || limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class HouseholdDebtFormDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly debtsApi = inject(HouseholdDebtsApi);
    private readonly mutations = inject(DebtMutations);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private readonly scope = `deuda-hogar|${crypto.randomUUID()}`;
    private attempt = 0;
    private loadedGroup: string | null = null;
    private finished = false;
    private sending = false;
    private initial: string | null = null;
    private autoDescription = "";

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    private readonly params = parseFormParams(this.session.params);
    protected readonly active = inject(ActiveGroup);
    private readonly categories = inject(Categories);
    protected readonly texts = DEBT_TEXTS;
    protected readonly dueTexts = DUE_DATE_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly dense = DENSE;
    protected readonly formId = "zx-household-debt-form";
    protected readonly pickedFromUrl = this.params.expenseId !== null;
    // El hogar del gasto de la URL se conserva aunque el usuario cambie de gasto.
    private readonly urlGroup = signal<string | null>(null);
    protected readonly originOptions: readonly SegmentedOption[] = [
        { value: "new", label: DEBT_TEXTS.originNew },
        { value: "existing", label: DEBT_TEXTS.originExisting },
    ];
    protected readonly origin = signal<Origin>(this.pickedFromUrl ? "existing" : "new");
    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly expense = signal<DebtExpense | null>(null);
    protected readonly expenseGone = signal(false);
    protected readonly blocked = signal(false);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly expenseIssue = signal(false);

    private readonly model = signal<FormModel>({
        debtorId: this.params.debtorId ?? "",
        concept: "",
        notes: "",
        amount: "",
        categoryId: "",
        description: "",
        spent: "",
        date: todayCivil(this.now(), this.timeZone),
        payerId: "",
        dueDate: "",
    });
    protected readonly today = computed(() => todayCivil(this.now(), this.timeZone));
    private readonly me = computed(() => this.auth.user()?.id ?? null);
    private readonly concept = computed(() => this.model().concept);
    private readonly myRole = computed(() => roleOf(this.members() ?? [], this.me()));
    private readonly living = computed(() => (this.members() ?? []).filter((member) => !member.deleted));
    protected readonly erased = computed(
        () => new Set((this.members() ?? []).filter((member) => member.deleted).map((member) => member.userId)),
    );

    protected readonly groupId = computed(() =>
        this.pickedFromUrl ? (this.urlGroup() ?? this.expense()?.groupId ?? null) : this.active.activeId(),
    );
    private readonly categoryScope = computed<CategoryScope | null>(() => {
        const groupId = this.groupId();
        return groupId === null ? null : { kind: "household", groupId };
    });
    private readonly categoryList = computed(() => {
        const scope = this.categoryScope();
        return scope === null ? null : this.categories.state(scope);
    });
    protected readonly ctx = computed<DebtsContext>(() => {
        const groupRole = this.myRole();
        return {
            me: this.me(),
            canWrite: canWriteDebts(this.auth.role(), groupRole),
            manager: canManage(this.auth.role(), groupRole),
        };
    });
    protected readonly ready = computed(
        () =>
            this.members() !== null &&
            this.groupId() !== null &&
            (this.origin() === "existing" || this.categoryList()?.status === "ready"),
    );
    protected readonly state = computed<DialogState>(() => {
        if (!this.pickedFromUrl) {
            if (this.active.status() === "error") {
                return "active-error";
            }
            if (this.active.status() === "ready" && this.active.activeId() === null) {
                return "no-house";
            }
        }
        if (this.expenseGone()) {
            return "expense-gone";
        }
        if (this.loadError() !== null) {
            return "load-error";
        }
        if (this.blocked()) {
            return "blocked";
        }
        if (this.categoryList()?.status === "error" && this.origin() === "new") {
            return "categories-error";
        }
        return this.ready() ? "form" : "loading";
    });
    protected readonly choosePayer = computed(() => this.ctx().manager);
    protected readonly payer = computed(() =>
        personOf(this.model().payerId || (this.me() ?? ""), this.me(), this.directory),
    );
    protected readonly onBehalf = computed(() => this.model().payerId !== "" && this.model().payerId !== this.me());
    protected readonly creditorId = computed(() => {
        if (this.origin() === "existing") {
            return this.expense()?.paidBy ?? null;
        }
        return this.model().payerId || this.me();
    });
    protected readonly usable = computed(() => {
        const chosen = this.expense();
        const { me, manager, canWrite } = this.ctx();
        return chosen === null || (!this.erased().has(chosen.paidBy) && canUseExpense(chosen, me, manager, canWrite));
    });
    protected readonly subtitle = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? undefined : DEBT_TEXTS.formSubtitle(name);
    });
    protected readonly debtorOptions = computed<SelectOption[]>(() => [
        { value: "", label: DEBT_TEXTS.debtorPlaceholder },
        ...this.peopleOptions((userId) => userId !== this.creditorId()),
    ]);
    protected readonly payerOptions = computed<SelectOption[]>(() => {
        const list = this.peopleOptions();
        return this.myRole() === null ? [{ value: "", label: DEBT_TEXTS.payerPlaceholder }, ...list] : list;
    });
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: DEBT_TEXTS.categoryPlaceholder },
        ...selectOptions(this.categoryList()?.items ?? []),
    ]);

    protected readonly debtForm = form(this.model, (path) => {
        validate(path.debtorId, ({ value }) =>
            value() === "" ? { kind: "debtor", message: DEBT_TEXTS.debtorRequired } : undefined,
        );
        validate(path.concept, ({ value }) => {
            const length = value().trim().length;
            if (length === 0) {
                return { kind: "concept", message: DEBT_TEXTS.conceptRequired };
            }
            return length > CONCEPT_LIMIT ? { kind: "concept", message: DEBT_TEXTS.conceptTooLong } : undefined;
        });
        validate(path.notes, ({ value }) =>
            value().trim().length > NOTES_LIMIT ? { kind: "notes", message: DEBT_TEXTS.notesTooLong } : undefined,
        );
        validate(path.amount, ({ value }) =>
            parseMoney(value()) === null ? { kind: "amount", message: DEBT_TEXTS.amountRequired } : undefined,
        );
        validate(path.payerId, ({ value }) =>
            this.origin() === "new" && this.choosePayer() && value() === ""
                ? { kind: "payer", message: DEBT_TEXTS.payerRequired }
                : undefined,
        );
        validate(path.categoryId, ({ value }) =>
            this.origin() === "new" && value() === ""
                ? { kind: "category", message: DEBT_TEXTS.categoryRequired }
                : undefined,
        );
        validate(path.description, ({ value }) => {
            if (this.origin() !== "new") {
                return undefined;
            }
            const length = value().trim().length;
            if (length === 0) {
                return { kind: "description", message: DEBT_TEXTS.descriptionRequired };
            }
            return length > CONCEPT_LIMIT ? { kind: "description", message: DEBT_TEXTS.descriptionTooLong } : undefined;
        });
        validate(path.spent, ({ value }) => {
            if (this.origin() !== "new") {
                return undefined;
            }
            const spent = parseMoney(value());
            if (spent === null) {
                return { kind: "spent", message: DEBT_TEXTS.spentRequired };
            }
            const debt = parseMoney(this.model().amount);
            return debt !== null && debt > spent ? { kind: "spent", message: DEBT_TEXTS.overSpent } : undefined;
        });
        validate(path.dueDate, ({ value }) => {
            const due = value();
            if (due === "") {
                return undefined;
            }
            if (!isCivilDate(due)) {
                return { kind: "dueDate", message: DEBT_TEXTS.dateInvalid };
            }
            return due < this.today() ? { kind: "dueDate", message: DUE_DATE_TEXTS.past } : undefined;
        });
        validate(path.date, ({ value }) =>
            this.origin() === "new" && !isCivilDate(value())
                ? { kind: "date", message: DEBT_TEXTS.dateInvalid }
                : undefined,
        );
    });

    protected readonly limit = limitUsage({
        resources: ["household_debts"],
        groupId: () => this.groupId(),
        writes: true,
    });

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.mutations.forget(this.scope);
        });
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
                const current = this.model().categoryId;
                if (list?.status === "ready" && current !== "" && !isSelectable(list.items, current)) {
                    this.model.update((value) => ({ ...value, categoryId: "" }));
                }
            });
        });
        if (this.pickedFromUrl) {
            void this.fetchExpense(this.params.expenseId ?? "");
        }
        effect(() => {
            const status = this.active.status();
            const id = this.groupId();
            const activeId = this.active.activeId();
            untracked(() => {
                if (this.pickedFromUrl) {
                    this.syncGroup(id);
                    return;
                }
                if (status === "idle" || status === "loading" || status === "error" || activeId === null) {
                    return;
                }
                this.syncGroup(activeId);
            });
        });
        effect(() => {
            const concept = this.concept();
            untracked(() => {
                if (this.model().description === this.autoDescription) {
                    this.autoDescription = concept;
                    this.model.update((value) => ({ ...value, description: concept }));
                }
            });
        });
        effect(() => {
            const creditor = this.creditorId();
            untracked(() => {
                if (creditor !== null && this.model().debtorId === creditor) {
                    this.model.update((value) => ({ ...value, debtorId: "" }));
                }
            });
        });
        let focused = false;
        effect(() => {
            if (this.state() === "form" && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        this.debtForm.concept().focusBoundControl();
                    },
                    { injector: this.injector },
                );
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && this.initial !== null && this.signature() !== this.initial;
    }

    private peopleOptions(include: (userId: string) => boolean = () => true): SelectOption[] {
        const list = this.living()
            .filter((member) => include(member.userId))
            .map((member) => ({ value: member.userId, label: this.nameOf(member.userId) }));
        return withEmailOnDuplicates(list, (userId) => this.directory.emailOf(userId));
    }

    protected nameOf(userId: string): string {
        return personOf(userId, this.me(), this.directory).name;
    }

    protected payerName(userId: string): string {
        return this.nameOf(userId);
    }

    protected meta(status: string) {
        return statusMeta(status);
    }

    protected changeOrigin(value: string): void {
        this.origin.set(value === "existing" ? "existing" : "new");
        this.expenseIssue.set(false);
        this.formError.set(null);
    }

    protected clearExpense(): void {
        this.expense.set(null);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected reload(): void {
        if (this.pickedFromUrl && this.expense() === null) {
            void this.fetchExpense(this.params.expenseId ?? "");
            return;
        }
        const id = this.groupId();
        if (id !== null) {
            void this.loadHousehold(id);
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
        if (this.sending || this.finished) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.expenseIssue.set(false);
        this.sending = true;
        try {
            const succeeded = await submit(this.debtForm, {
                action: () => this.send(),
                onInvalid: () => {
                    focusFirstInvalid(this.debtForm);
                },
            });
            if (!succeeded) {
                focusFirstInvalid(this.debtForm);
            }
        } finally {
            this.sending = false;
        }
    }

    private signature(): string {
        return JSON.stringify([this.model(), this.origin(), this.expense()?.id ?? null]);
    }

    private syncGroup(id: string | null): void {
        if (id === null || id === this.loadedGroup) {
            return;
        }
        const changed = this.loadedGroup !== null;
        this.loadedGroup = id;
        if (changed && !this.pickedFromUrl) {
            this.expense.set(null);
            this.model.update((value) => ({ ...value, debtorId: "", payerId: "" }));
        }
        void this.loadHousehold(id);
    }

    private async fetchMembers(groupId: string): Promise<Member[] | null> {
        const current = ++this.attempt;
        try {
            const { data } = await firstValueFrom(this.groupsApi.members(groupId));
            return current === this.attempt ? data : null;
        } catch (error) {
            if (current !== this.attempt) {
                return null;
            }
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.active.drop(groupId);
                this.loadedGroup = null;
            } else {
                this.loadError.set(error);
            }
            return null;
        }
    }

    private async fetchExpense(id: string): Promise<void> {
        this.loadError.set(null);
        if (!isUuid(id)) {
            this.expenseGone.set(true);
            return;
        }
        try {
            const loaded = await firstValueFrom(this.debtsApi.expense(id));
            this.expense.set(loaded);
            this.urlGroup.set(loaded.groupId);
        } catch (error) {
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.expenseGone.set(true);
            } else {
                this.loadError.set(error);
            }
        }
    }

    private async loadHousehold(groupId: string): Promise<void> {
        this.loadError.set(null);
        this.directory.requestRosters([groupId]);
        const list = await this.fetchMembers(groupId);
        if (list === null) {
            return;
        }
        if (!canWriteDebts(this.auth.role(), roleOf(list, this.me()))) {
            this.blocked.set(true);
            return;
        }
        this.members.set(list);
        const mine = roleOf(list, this.me()) !== null ? this.me() : null;
        this.model.update((value) => ({ ...value, payerId: value.payerId === "" ? (mine ?? "") : value.payerId }));
        this.initial ??= this.signature();
    }

    private async refreshMembers(groupId: string): Promise<void> {
        this.directory.invalidateRoster(groupId);
        this.directory.requestRosters([groupId]);
        const list = await this.fetchMembers(groupId);
        if (list === null || groupId !== this.groupId()) {
            return;
        }
        this.members.set(list);
        const present = new Set(this.living().map((member) => member.userId));
        this.model.update((value) => ({
            ...value,
            debtorId: present.has(value.debtorId) ? value.debtorId : "",
            payerId: present.has(value.payerId) ? value.payerId : "",
        }));
    }

    private body(): CreateDebtBody | null {
        const groupId = this.groupId();
        const amountInCents = parseMoney(this.model().amount);
        if (groupId === null || amountInCents === null) {
            return null;
        }
        const value = this.model();
        const notes = value.notes.trim();
        const base = {
            groupId,
            debtorId: value.debtorId,
            concept: value.concept.trim(),
            ...(notes === "" ? {} : { notes }),
            ...(value.dueDate === "" ? {} : { dueDate: value.dueDate }),
            amountInCents,
        };
        if (this.origin() === "existing") {
            const chosen = this.expense();
            return chosen === null ? null : { ...base, source: { type: "EXPENSE", expenseId: chosen.id } };
        }
        const spentInCents = parseMoney(value.spent);
        if (spentInCents === null) {
            return null;
        }
        const today = todayCivil(this.now(), this.timeZone);
        return {
            ...base,
            source: {
                type: "NEW_EXPENSE",
                categoryId: value.categoryId,
                description: value.description.trim(),
                spentInCents,
                ...(value.date === "" || value.date === today ? {} : { date: civilNoonIso(value.date, this.timeZone) }),
                ...(this.choosePayer() && value.payerId !== "" && value.payerId !== this.me()
                    ? { paidBy: value.payerId }
                    : {}),
            },
        };
    }

    private async send() {
        if (this.origin() === "existing" && this.expense() === null) {
            this.expenseIssue.set(true);
            return undefined;
        }
        const body = this.body();
        if (body === null) {
            return undefined;
        }
        return this.handle(await this.mutations.create(body, this.scope), body);
    }

    private async handle(outcome: CreateOutcome, body: CreateDebtBody) {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: DEBT_TEXTS.created });
                this.finished = true;
                await this.session.complete({ type: "household-debt-saved", id: outcome.debt.id });
                return undefined;
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                this.formError.set(DEBT_TEXTS.createForbidden);
                void this.refreshMembers(body.groupId);
                return undefined;
            case "gone":
                if (body.source.type === "EXPENSE") {
                    this.formError.set(DEBT_TEXTS.expenseGone);
                    return undefined;
                }
                this.toasts.show({ variant: "error", message: DEBT_TEXTS.householdGone });
                this.active.drop(body.groupId);
                this.finished = true;
                await this.session.requestClose();
                return undefined;
            case "conflict":
                this.formError.set(
                    body.source.type === "EXPENSE" ? DEBT_TEXTS.createConflictExisting : DEBT_TEXTS.createConflictNew,
                );
                return undefined;
            case "unprocessable": {
                const reason = categoryRejectionOf(outcome.error);
                if (reason !== null) {
                    return this.rejectCategory(reason);
                }
                this.formError.set(DEBT_TEXTS.createUnprocessable);
                void this.refreshMembers(body.groupId);
                return undefined;
            }
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
        }
    }

    private rejectCategory(reason: CategoryRejectionReason): ValidationError.WithFieldTree[] {
        this.model.update((value) => ({ ...value, categoryId: "" }));
        this.loadCategories(true);
        return [{ kind: "server", fieldTree: this.debtForm.categoryId, message: CATEGORY_FIELD_TEXTS[reason] }];
    }

    protected loadCategories(force = false): void {
        const scope = this.categoryScope();
        if (scope === null) {
            return;
        }
        if (force) {
            void this.categories.refresh(scope);
        } else {
            this.categories.load(scope);
        }
    }

    private bindInvalid(error: ApiError): ValidationError.WithFieldTree[] {
        const f = this.debtForm;
        const targets: Record<string, FieldTree<unknown>> = {
            concept: f.concept,
            notes: f.notes,
            amountInCents: f.amount,
            "source.description": f.description,
            "source.spentInCents": f.spent,
            dueDate: f.dueDate,
        };
        const errors: ValidationError.WithFieldTree[] = [];
        let unbound = false;
        for (const [field, messages] of groupFieldErrors(error)) {
            const key = splitFieldPath(field)?.join(".") ?? field;
            const target = Object.hasOwn(targets, key) ? targets[key] : undefined;
            if (target === undefined) {
                unbound = true;
                continue;
            }
            for (const message of new Set(
                messages.map((text) => translateValidationMessage(key, text, DEBT_MESSAGES)),
            )) {
                errors.push({ kind: "server", fieldTree: target, message });
            }
        }
        if (unbound) {
            this.formError.set(describeApiError(error));
        }
        return errors;
    }
}
