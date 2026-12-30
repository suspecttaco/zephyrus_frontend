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
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { form, FormField, submit, validate, type FieldTree, type ValidationError } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    type ExpenseRejection,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    ActiveGroup,
    GroupsApi,
    isUuid,
    MemberDirectory,
    roleOf,
    type Member,
    withEmailOnDuplicates,
} from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    DateFieldComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    ModalFrameComponent,
    NOW,
    parseMoney,
    SelectFieldComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextareaFieldComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type ModalData,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { Categories, isSelectable, selectOptions, type CategoryScope } from "@app/core/categories";
import {
    buildExpenseBody,
    buildUpdateExpenseBody,
    canChoosePayer,
    canManageExpense,
    canRegisterExpense,
    toExpenseFormValue,
    toSplitState,
    type Expense,
    type ExpenseFormValue,
} from "./expense-model";
import { viewOfRejection } from "./expense-rejection-view";
import { ExpenseMutations, type ExpenseOutcome } from "./expense-mutations.service";
import { ExpensesApi } from "./expenses-api.service";
import { markedMembers, validateSplit, type SplitState } from "./expense-split";
import { EXPENSE_MESSAGES, EXPENSE_TEXTS } from "./expenses-texts";
import { SplitEditorComponent, type EditorMember } from "./split-editor.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

function allMarked(members: readonly Member[]): SplitState {
    return { mode: "equal", marked: new Set(members.map((member) => member.userId)), amounts: new Map() };
}

function signatureOf(value: ExpenseFormValue, split: SplitState): string {
    return JSON.stringify([
        value,
        split.mode,
        [...split.marked].sort(),
        [...split.amounts].sort(([a], [b]) => a.localeCompare(b)),
    ]);
}

type DialogState =
    "gone" | "blocked" | "active-error" | "no-house" | "load-error" | "categories-error" | "loading" | "form";

interface Blocked {
    title: string;
    message: string;
}

const DENSE = "sm:[&_input]:min-h-10 sm:[&_select]:min-h-10";
const PAYER_BOX =
    "m-0 flex min-h-11 w-full items-center rounded border border-outline-variant bg-surface-container px-gutter-md font-body text-body-md text-on-surface [overflow-wrap:anywhere] sm:min-h-10";

@Component({
    selector: "zx-expense-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DateFieldComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        FormField,
        ModalFrameComponent,
        MoneyFieldComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
        SplitEditorComponent,
        TextareaFieldComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="title()" [subtitle]="subtitle()">
            @switch (state()) {
                @case ("gone") {
                    <zx-error-state
                        icon="search_off"
                        [title]="texts.notFoundTitle"
                        [message]="texts.notFoundMessage"
                        [retryable]="false"
                    >
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </zx-error-state>
                }
                @case ("blocked") {
                    <zx-error-state
                        icon="lock"
                        [title]="blocked()?.title"
                        [message]="blocked()?.message"
                        [retryable]="false"
                    >
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </zx-error-state>
                }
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
                @case ("load-error") {
                    <zx-error-state [error]="loadError()" (retry)="reload()" />
                }
                @case ("categories-error") {
                    <zx-error-state icon="category" [message]="texts.categoriesFailed" (retry)="loadCategories()" />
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
                        <div class="grid empty:hidden" data-testid="form-error-panel">
                            @if (formError(); as message) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-alert variant="error">{{ message }}</zx-alert>
                                    </div>
                                </div>
                            }
                        </div>
                        <div class="grid empty:hidden" data-testid="unknown-panel">
                            @if (unknownResult()) {
                                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                                    <div class="min-h-0">
                                        <zx-alert variant="warning" icon="help">
                                            {{ texts.unknownResult }}
                                            <a
                                                class="ml-gutter-sm inline-flex min-h-11 items-center underline"
                                                routerLink="/gastos-grupo"
                                                >{{ texts.viewExpenses }}</a
                                            >
                                        </zx-alert>
                                    </div>
                                </div>
                            }
                        </div>
                        <zx-text-field
                            [class]="dense"
                            [label]="texts.description"
                            [placeholder]="texts.descriptionPlaceholder"
                            [maxlength]="200"
                            autocomplete="off"
                            data-autofocus
                            [formField]="expenseForm.description"
                        />
                        <div [class]="'grid grid-cols-1 gap-gutter-md sm:grid-cols-2 ' + dense">
                            <zx-money-field [label]="texts.amount" [formField]="expenseForm.amount" />
                            <zx-select-field
                                [label]="texts.categoryField"
                                [options]="categoryOptions()"
                                [formField]="expenseForm.categoryId"
                            />
                        </div>
                        <div [class]="'grid grid-cols-2 gap-gutter-sm sm:gap-gutter-md ' + dense">
                            <zx-date-field class="min-w-0" [label]="texts.date" [formField]="expenseForm.date" />
                            @if (editing) {
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-label text-label-lg text-on-surface">{{ texts.payer }}</span>
                                    <p [class]="payerBox" data-testid="fixed-payer">{{ payerName() }}</p>
                                    <span class="font-label text-label-sm text-on-surface-variant">{{
                                        texts.payerFixedHint
                                    }}</span>
                                </div>
                            } @else if (choosePayer()) {
                                <zx-select-field
                                    class="min-w-0"
                                    [label]="texts.payer"
                                    [options]="payerOptions()"
                                    [formField]="expenseForm.paidBy"
                                />
                            } @else {
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-label text-label-lg text-on-surface">{{ texts.payer }}</span>
                                    <p [class]="payerBox" data-testid="fixed-payer">{{ texts.youPay }}</p>
                                </div>
                            }
                        </div>
                        <zx-textarea-field
                            [label]="texts.notes"
                            [placeholder]="texts.notesHint"
                            [rows]="session.mobile() ? 2 : 1"
                            [maxlength]="1000"
                            [formField]="expenseForm.notes"
                        />
                        <zx-split-editor
                            [members]="editorMembers()"
                            [total]="total()"
                            [(state)]="split"
                            [submitted]="splitSubmitted()"
                            [serverIssue]="participantsIssue()"
                            [serverRowIssues]="rowIssues()"
                        />
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ texts.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        [attr.form]="formId"
                        [loading]="expenseForm().submitting()"
                        [loadingLabel]="texts.submitting"
                    >
                        {{ editing ? texts.saveChanges : texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class ExpenseFormDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly groupsApi = inject(GroupsApi);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(ExpenseMutations);
    private readonly expensesApi = inject(ExpensesApi);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly scope = `gasto|${crypto.randomUUID()}`;
    private sentUserIds: readonly string[] = [];
    private readonly editor = viewChild(SplitEditorComponent);
    private attempt = 0;
    private loadedGroup: string | null = null;
    private sending = false;
    private finished = false;
    private initial: string | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly editId = this.session.params.get("id");
    protected readonly editing = this.editId !== null;
    protected readonly active = inject(ActiveGroup);
    private readonly categories = inject(Categories);
    protected readonly texts = EXPENSE_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly dense = DENSE;
    protected readonly payerBox = PAYER_BOX;
    protected readonly formId = "zx-expense-form";
    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly blocked = signal<Blocked | null>(null);
    protected readonly gone = signal(this.editing && !isUuid(this.editId ?? ""));
    private readonly loaded = signal<Expense | null>(null);
    protected readonly splitSubmitted = signal(false);
    protected readonly participantsIssue = signal<string | null>(null);
    protected readonly rowIssues = signal<ReadonlyMap<string, string>>(new Map());
    protected readonly split = signal<SplitState>({ mode: "equal", marked: new Set(), amounts: new Map() });

    private readonly model = signal<ExpenseFormValue>({
        description: "",
        amount: "",
        categoryId: "",
        date: todayCivil(this.now(), this.timeZone),
        notes: "",
        paidBy: "",
    });
    private readonly myId = computed(() => this.auth.user()?.id ?? null);
    private readonly myRole = computed(() => roleOf(this.members() ?? [], this.myId()));

    private readonly categoryScope = computed<CategoryScope | null>(() => {
        const groupId = this.editing ? this.loaded()?.groupId : this.active.activeId();
        return groupId === undefined || groupId === null ? null : { kind: "household", groupId };
    });
    private readonly categoryList = computed(() => {
        const scope = this.categoryScope();
        return scope === null ? null : this.categories.state(scope);
    });
    protected readonly ready = computed(() => this.members() !== null && this.categoryList()?.status === "ready");
    protected readonly state = computed<DialogState>(() => {
        if (this.gone()) {
            return "gone";
        }
        if (this.blocked() !== null) {
            return "blocked";
        }
        if (!this.editing) {
            if (this.active.status() === "error") {
                return "active-error";
            }
            if (this.active.status() === "ready" && this.active.activeId() === null) {
                return "no-house";
            }
        }
        if (this.loadError() !== null) {
            return "load-error";
        }
        if (this.categoryList()?.status === "error") {
            return "categories-error";
        }
        return this.ready() ? "form" : "loading";
    });
    protected readonly choosePayer = computed(() => !this.editing && canChoosePayer(this.auth.role(), this.myRole()));
    protected readonly payerName = computed(() => {
        const paidBy = this.loaded()?.paidBy;
        if (paidBy === undefined) {
            return "";
        }
        return paidBy === this.myId() ? EXPENSE_TEXTS.you : this.directory.nameOf(paidBy);
    });
    protected readonly title = computed(() => (this.editing ? EXPENSE_TEXTS.editTitle : EXPENSE_TEXTS.formTitle));
    protected readonly total = computed(() => parseMoney(this.model().amount));
    protected readonly subtitle = computed(() => {
        if (this.editing) {
            const current = this.loaded();
            return current === null ? undefined : EXPENSE_TEXTS.editSubtitle(current.folio);
        }
        const name = this.active.active()?.name;
        return name === undefined ? undefined : EXPENSE_TEXTS.formSubtitle(name);
    });
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: EXPENSE_TEXTS.categoryPlaceholder },
        ...selectOptions(this.categoryList()?.items ?? [], this.loaded()?.categoryId),
    ]);
    // Una cuenta eliminada solo sigue ofreciéndose en el gasto donde ya figuraba.
    private readonly offered = computed(() => {
        const kept = new Set(this.loaded()?.participations.map((part) => part.userId));
        return (this.members() ?? []).filter((member) => !member.deleted || kept.has(member.userId));
    });
    private readonly people = computed(() =>
        withEmailOnDuplicates(
            this.offered().map((member) => ({
                value: member.userId,
                label: member.userId === this.myId() ? EXPENSE_TEXTS.you : this.directory.nameOf(member.userId),
            })),
            (userId) => this.directory.emailOf(userId),
        ),
    );
    protected readonly payerOptions = computed<SelectOption[]>(() =>
        this.myRole() === null
            ? [{ value: "", label: EXPENSE_TEXTS.payerPlaceholder }, ...this.people()]
            : this.people(),
    );
    protected readonly editorMembers = computed<EditorMember[]>(() =>
        this.people().map(({ value: userId, label }) => ({
            userId,
            name: label,
            avatarName: this.directory.nameOf(userId),
            mine: userId === this.myId(),
        })),
    );
    private readonly splitIssues = computed(() => validateSplit(this.editorMembers(), this.split(), this.total()));

    protected readonly expenseForm = form(this.model, (path) => {
        validate(path.description, ({ value }) =>
            value().trim() === "" ? { kind: "description", message: EXPENSE_TEXTS.descriptionRequired } : undefined,
        );
        validate(path.amount, ({ value }) =>
            parseMoney(value()) === null ? { kind: "amount", message: EXPENSE_TEXTS.amountRequired } : undefined,
        );
        validate(path.categoryId, ({ value }) =>
            value() === "" ? { kind: "category", message: EXPENSE_TEXTS.categoryRequired } : undefined,
        );
        validate(path.date, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "date", message: EXPENSE_TEXTS.dateInvalid },
        );
        validate(path.paidBy, ({ value }) =>
            this.choosePayer() && value() === "" ? { kind: "payer", message: EXPENSE_TEXTS.payerRequired } : undefined,
        );
    });

    protected readonly limit = limitUsage({
        enabled: () => !this.editing,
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
        // Al cambiar de hogar o quedar archivada, una elección que ya no se ofrece se vacía.
        effect(() => {
            const list = this.categoryList();
            untracked(() => {
                const current = this.model().categoryId;
                if (
                    list?.status === "ready" &&
                    current !== "" &&
                    !isSelectable(list.items, current, this.loaded()?.categoryId)
                ) {
                    this.model.update((value) => ({ ...value, categoryId: "" }));
                }
            });
        });
        let focused = false;
        effect(() => {
            if (this.state() === "form" && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        this.expenseForm.description().focusBoundControl();
                    },
                    { injector: this.injector },
                );
            }
        });
        if (this.editing) {
            if (!this.gone()) {
                void this.loadEdit();
            }
            return;
        }
        effect(() => {
            const id = this.active.activeId();
            const status = this.active.status();
            untracked(() => {
                if (status === "idle" || status === "loading" || status === "error" || id === null) {
                    return;
                }
                if (id !== this.loadedGroup) {
                    const changed = this.loadedGroup !== null;
                    this.loadedGroup = id;
                    void this.loadHousehold(id, changed);
                }
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return (
            this.initial !== null && this.state() === "form" && signatureOf(this.model(), this.split()) !== this.initial
        );
    }

    protected reload(): void {
        if (this.editing) {
            void this.loadEdit();
            return;
        }
        const id = this.active.activeId();
        if (id !== null) {
            void this.loadHousehold(id, false);
        }
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending || this.finished) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.participantsIssue.set(null);
        this.rowIssues.set(new Map());
        const blocked = this.splitIssues().length > 0;
        this.splitSubmitted.set(blocked);
        this.sending = true;
        try {
            const succeeded = await submit(this.expenseForm, {
                action: async () => {
                    if (blocked) {
                        this.focusSplit();
                        return undefined;
                    }
                    return this.send();
                },
                onInvalid: () => {
                    focusFirstInvalid(this.expenseForm);
                },
            });
            if (!succeeded) {
                focusFirstInvalid(this.expenseForm);
            }
        } finally {
            this.sending = false;
        }
    }

    private focusSplit(): void {
        afterNextRender(
            () => {
                this.editor()?.focusProblem();
            },
            { injector: this.injector },
        );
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

    private async loadHousehold(groupId: string, changed: boolean): Promise<void> {
        this.loadError.set(null);
        if (!changed) {
            this.members.set(null);
        }
        const list = await this.fetchMembers(groupId);
        if (list === null) {
            return;
        }
        if (!canRegisterExpense(this.auth.role(), roleOf(list, this.myId()))) {
            this.blocked.set({ title: EXPENSE_TEXTS.registerBlockedTitle, message: EXPENSE_TEXTS.readOnlyNotice });
            return;
        }
        const wasDirty = this.hasUnsavedChanges();
        this.members.set(list);
        this.split.set(allMarked(this.offered()));
        this.participantsIssue.set(null);
        this.splitSubmitted.set(false);
        const mine = roleOf(list, this.myId()) !== null ? this.myId() : null;
        this.model.update((value) => ({ ...value, paidBy: mine ?? "" }));
        if (changed) {
            this.toasts.show({ variant: "info", message: EXPENSE_TEXTS.householdChanged });
        }
        if (!changed || !wasDirty) {
            this.initial = signatureOf(this.model(), this.split());
        }
    }

    private async loadEdit(): Promise<void> {
        this.loadError.set(null);
        this.members.set(null);
        try {
            const expense = await firstValueFrom(this.expensesApi.get(this.editId ?? ""));
            const { data: list } = await firstValueFrom(this.groupsApi.members(expense.groupId));
            if (!canManageExpense(expense, this.myId(), this.auth.role(), roleOf(list, this.myId()))) {
                this.blocked.set({ title: EXPENSE_TEXTS.editBlockedTitle, message: EXPENSE_TEXTS.editReadOnlyNotice });
                return;
            }
            this.loaded.set(expense);
            this.split.set(toSplitState(expense, list));
            this.model.set(toExpenseFormValue(expense, this.timeZone));
            this.initial = signatureOf(this.model(), this.split());
            this.members.set(list);
        } catch (error) {
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.gone.set(true);
            } else {
                this.loadError.set(error);
            }
        }
    }

    private async refreshMembers(groupId: string): Promise<void> {
        this.directory.invalidateRoster(groupId);
        const list = await this.fetchMembers(groupId);
        if (list === null || groupId !== (this.loaded()?.groupId ?? this.active.activeId())) {
            return;
        }
        this.members.set(list);
        const present = new Set(this.offered().map((member) => member.userId));
        this.split.update((state) => ({
            ...state,
            marked: new Set([...state.marked].filter((id) => present.has(id))),
        }));
        this.model.update((value) =>
            value.paidBy !== "" && !present.has(value.paidBy) ? { ...value, paidBy: "" } : value,
        );
    }

    private async sendUpdate(current: Expense) {
        const amountInCents = this.total();
        if (amountInCents === null) {
            return undefined;
        }
        this.sentUserIds = markedMembers(this.editorMembers(), this.split().marked).map((member) => member.userId);
        const body = buildUpdateExpenseBody(this.model(), {
            amountInCents,
            originalDate: todayCivil(new Date(current.date), this.timeZone),
            originalIso: current.date,
            timeZone: this.timeZone,
            members: this.editorMembers(),
            split: this.split(),
        });
        return this.handleUpdate(await this.mutations.update(current.id, body), current);
    }

    private async handleUpdate(outcome: ExpenseOutcome, current: Expense) {
        switch (outcome.kind) {
            case "updated":
                this.toasts.show({ variant: "success", message: EXPENSE_TEXTS.updated });
                this.finished = true;
                await this.session.complete({ type: "expense-saved", id: current.id });
                return undefined;
            case "conflict":
                this.formError.set(EXPENSE_TEXTS.updateConflict);
                return undefined;
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                this.formError.set(EXPENSE_TEXTS.updateForbidden);
                return undefined;
            case "gone":
                this.toasts.show({ variant: "error", message: EXPENSE_TEXTS.deleteGone });
                this.gone.set(true);
                this.finished = true;
                await this.session.complete({ type: "expense-saved", id: current.id });
                return undefined;
            case "unprocessable":
                if (outcome.rejection !== null) {
                    return this.applyRejection(outcome.rejection, current.groupId);
                }
                this.formError.set(EXPENSE_TEXTS.updateUnprocessable);
                void this.refreshMembers(current.groupId);
                return undefined;
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.formError.set(EXPENSE_TEXTS.updateFailed);
                return undefined;
        }
    }

    private async send() {
        const current = this.loaded();
        if (this.editing) {
            return current === null ? undefined : this.sendUpdate(current);
        }
        const groupId = this.active.activeId();
        const amountInCents = this.total();
        if (groupId === null || amountInCents === null) {
            return undefined;
        }
        const value = this.model();
        const body = buildExpenseBody(value, {
            groupId,
            myId: this.myId(),
            amountInCents,
            today: todayCivil(this.now(), this.timeZone),
            timeZone: this.timeZone,
            members: this.editorMembers(),
            split: this.split(),
        });
        this.sentUserIds = markedMembers(this.editorMembers(), this.split().marked).map((member) => member.userId);
        const outcome = await this.mutations.create(body, this.scope);
        return this.handle(outcome, groupId, body.paidBy !== undefined);
    }

    private async handle(outcome: ExpenseOutcome, groupId: string, withPayer: boolean) {
        switch (outcome.kind) {
            case "created":
                this.toasts.show({ variant: "success", message: EXPENSE_TEXTS.registered });
                this.finished = true;
                await this.session.complete({ type: "expense-saved", id: outcome.expense.id });
                return undefined;
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                if (withPayer) {
                    this.formError.set(EXPENSE_TEXTS.forbiddenPayer);
                } else {
                    this.blocked.set({
                        title: EXPENSE_TEXTS.registerBlockedTitle,
                        message: EXPENSE_TEXTS.forbiddenRole,
                    });
                }
                return undefined;
            case "gone":
                this.toasts.show({ variant: "error", message: EXPENSE_TEXTS.householdGone });
                this.active.drop(groupId);
                return undefined;
            case "conflict":
                this.formError.set(EXPENSE_TEXTS.expenseReplayConflict);
                return undefined;
            case "unprocessable":
                if (outcome.rejection !== null) {
                    return this.applyRejection(outcome.rejection, groupId);
                }
                this.formError.set(EXPENSE_TEXTS.unprocessable);
                void this.refreshMembers(groupId);
                return undefined;
            case "limited":
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
        }
    }

    private async applyRejection(
        rejection: ExpenseRejection,
        groupId: string,
    ): Promise<ValidationError.WithFieldTree[] | undefined> {
        const view = viewOfRejection(rejection, {
            sentUserIds: this.sentUserIds,
            totalText: formatMoney(this.total() ?? 0),
            nameOf: (userId) => this.directory.nameOf(userId),
        });
        const { target } = view;
        if (view.refresh === "members") {
            await this.refreshMembers(groupId);
        } else if (view.refresh === "categories") {
            await this.refreshCategories();
        }
        switch (target.kind) {
            case "split":
                this.participantsIssue.set(view.text);
                this.focusSplit();
                return undefined;
            case "row":
                if ((this.members() ?? []).some((member) => member.userId === target.userId)) {
                    this.rowIssues.set(new Map([[target.userId, view.text]]));
                } else {
                    this.participantsIssue.set(view.text);
                }
                this.focusSplit();
                return undefined;
            case "category":
                return [{ kind: "server", fieldTree: this.expenseForm.categoryId, message: view.text }];
            case "payer":
                if (this.choosePayer()) {
                    return [{ kind: "server", fieldTree: this.expenseForm.paidBy, message: view.text }];
                }
                this.formError.set(view.text);
                return undefined;
            case "household":
                this.toasts.show({ variant: "error", message: view.text });
                this.active.drop(groupId);
                return undefined;
            case "general":
                this.formError.set(view.text);
                return undefined;
        }
    }

    private async refreshCategories(): Promise<void> {
        this.model.update((value) => ({ ...value, categoryId: "" }));
        const scope = this.categoryScope();
        if (scope !== null) {
            await this.categories.refresh(scope);
        }
    }

    protected loadCategories(): void {
        const scope = this.categoryScope();
        if (scope !== null) {
            this.categories.load(scope);
        }
    }

    private bindInvalid(error: ApiError) {
        const grouped = groupFieldErrors(error);
        const participantTexts: string[] = [];
        for (const [field, messages] of grouped) {
            if (splitFieldPath(field)?.[0] === "participants") {
                participantTexts.push(
                    ...messages.map((message) => translateValidationMessage(field, message, EXPENSE_MESSAGES)),
                );
            }
        }
        if (participantTexts.length > 0) {
            this.participantsIssue.set([...new Set(participantTexts)].join(" "));
        }
        const fields = this.expenseForm;
        const byApiName = {
            description: fields.description,
            amountInCents: fields.amount,
            categoryId: fields.categoryId,
            date: fields.date,
            notes: fields.notes,
            paidBy: fields.paidBy,
        } as unknown as FieldTree<unknown>;
        const bound = bindServerErrors(error, byApiName, EXPENSE_MESSAGES);
        const loose = bound.unbound.filter(({ field }) => splitFieldPath(field)?.[0] !== "participants");
        if (loose.length > 0) {
            this.formError.set(describeApiError(error));
        }
        return bound.errors;
    }
}
