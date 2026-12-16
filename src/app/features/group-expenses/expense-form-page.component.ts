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
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, GroupsApi, isUuid, MemberDirectory, roleOf, type Member } from "@app/core/groups";
import {
    AlertComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    DateFieldComponent,
    ErrorStateComponent,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    NOW,
    PageHeaderComponent,
    parseMoney,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { ExpenseCategories } from "@app/core/expense-categories";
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
import { ExpenseMutations, type ExpenseOutcome } from "./expense-mutations.service";
import { ExpensesApi } from "./expenses-api.service";
import { validateSplit, type SplitState } from "./expense-split";
import { EXPENSE_MESSAGES, EXPENSE_TEXTS } from "./expenses-texts";
import { SplitEditorComponent, type EditorMember } from "./split-editor.component";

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

@Component({
    selector: "zx-expense-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        DateFieldComponent,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        PageHeaderComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
        SplitEditorComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()" />

        @if (gone()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/gastos-grupo">{{ texts.backToList }}</a>
            </zx-error-state>
        } @else if (!editing && active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="reload()" />
        } @else if (categories.status() === "error") {
            <zx-error-state icon="category" [message]="texts.categoriesFailed" (retry)="categories.load()" />
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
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
                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.description"
                        autocomplete="off"
                        [formField]="expenseForm.description"
                    />
                    <zx-money-field [label]="texts.amount" placeholder="0.00" [formField]="expenseForm.amount" />
                    <zx-select-field
                        [label]="texts.categoryField"
                        [options]="categoryOptions()"
                        [formField]="expenseForm.categoryId"
                    />
                    <zx-date-field [label]="texts.date" [formField]="expenseForm.date" />
                    @if (editing) {
                        <div class="flex flex-col gap-gutter-xs">
                            <span class="font-label text-label-lg text-on-surface">{{ texts.payer }}</span>
                            <p
                                class="m-0 flex min-h-11 items-center text-body-md text-on-surface"
                                data-testid="fixed-payer"
                            >
                                {{ payerName() }}
                            </p>
                            <span class="font-label text-label-md text-on-surface-variant">{{
                                texts.payerFixedHint
                            }}</span>
                        </div>
                    } @else if (choosePayer()) {
                        <zx-select-field
                            [label]="texts.payer"
                            [options]="payerOptions()"
                            [formField]="expenseForm.paidBy"
                        />
                    } @else {
                        <div class="flex flex-col gap-gutter-xs">
                            <span class="font-label text-label-lg text-on-surface">{{ texts.payer }}</span>
                            <p
                                class="m-0 flex min-h-11 items-center text-body-md text-on-surface"
                                data-testid="fixed-payer"
                            >
                                {{ texts.youPay }}
                            </p>
                        </div>
                    }
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.notes"
                        [hint]="texts.notesHint"
                        autocomplete="off"
                        [formField]="expenseForm.notes"
                    />
                </div>
                <zx-split-editor
                    [members]="editorMembers()"
                    [total]="total()"
                    [(state)]="split"
                    [submitted]="splitSubmitted()"
                    [serverIssue]="participantsIssue()"
                />
                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" [routerLink]="cancelLink()">{{ texts.cancel }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="expenseForm().submitting()"
                        [loadingLabel]="texts.submitting"
                    >
                        {{ editing ? texts.saveChanges : texts.submit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class ExpenseFormPageComponent {
    private readonly auth = inject(AuthService);
    private readonly groupsApi = inject(GroupsApi);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(ExpenseMutations);
    private readonly expensesApi = inject(ExpensesApi);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly editor = viewChild(SplitEditorComponent);
    private attempt = 0;
    private loadedGroup: string | null = null;
    private leaving = false;
    private sending = false;
    private initial: string | null = null;

    protected readonly editId = this.route.snapshot.paramMap.get("id");
    protected readonly editing = this.editId !== null;
    protected readonly active = inject(ActiveGroup);
    protected readonly categories = inject(ExpenseCategories);
    protected readonly texts = EXPENSE_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly gone = signal(this.editing && !isUuid(this.editId ?? ""));
    private readonly loaded = signal<Expense | null>(null);
    protected readonly splitSubmitted = signal(false);
    protected readonly participantsIssue = signal<string | null>(null);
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

    protected readonly ready = computed(() => this.members() !== null && this.categories.status() === "ready");
    protected readonly choosePayer = computed(() => !this.editing && canChoosePayer(this.auth.role(), this.myRole()));
    protected readonly payerName = computed(() => {
        const paidBy = this.loaded()?.paidBy;
        if (paidBy === undefined) {
            return "";
        }
        return paidBy === this.myId() ? EXPENSE_TEXTS.you : this.directory.nameOf(paidBy);
    });
    protected readonly title = computed(() => (this.editing ? EXPENSE_TEXTS.editTitle : EXPENSE_TEXTS.formTitle));
    protected readonly cancelLink = computed(() =>
        this.editing ? ["/gastos-grupo", this.editId ?? ""] : ["/gastos-grupo"],
    );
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
        ...(this.categories.categories() ?? []).map((category) => ({ value: category.id, label: category.name })),
    ]);
    protected readonly payerOptions = computed<SelectOption[]>(() => {
        const list = (this.members() ?? []).map((member) => ({
            value: member.userId,
            label: member.userId === this.myId() ? EXPENSE_TEXTS.you : this.directory.nameOf(member.userId),
        }));
        return this.myRole() === null ? [{ value: "", label: EXPENSE_TEXTS.payerPlaceholder }, ...list] : list;
    });
    protected readonly editorMembers = computed<EditorMember[]>(() =>
        (this.members() ?? []).map((member) => {
            const mine = member.userId === this.myId();
            const name = this.directory.nameOf(member.userId);
            return {
                userId: member.userId,
                name: mine ? EXPENSE_TEXTS.you : name,
                avatarName: name,
                known: this.directory.knownName(member.userId) !== null,
                mine,
            };
        }),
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

    constructor() {
        this.categories.load();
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
                if (status === "idle" || status === "loading" || status === "error") {
                    return;
                }
                if (id === null) {
                    this.leave();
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
        return !this.leaving && this.initial !== null && signatureOf(this.model(), this.split()) !== this.initial;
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
        if (this.sending) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.participantsIssue.set(null);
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
            // Tras el 201 se mantiene cerrado hasta que la navegación termine de salir de la página.
            if (!this.leaving) {
                this.sending = false;
            }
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

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/gastos-grupo"], { replaceUrl: true });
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
            this.toasts.show({ variant: "warning", message: EXPENSE_TEXTS.readOnlyNotice });
            this.leave();
            return;
        }
        const wasDirty = this.hasUnsavedChanges();
        this.members.set(list);
        this.split.set(allMarked(list));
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
                this.toasts.show({ variant: "warning", message: EXPENSE_TEXTS.editReadOnlyNotice });
                this.leaving = true;
                void this.router.navigate(["/gastos-grupo", expense.id], { replaceUrl: true });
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
        const present = new Set(list.map((member) => member.userId));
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

    private handleUpdate(outcome: ExpenseOutcome, current: Expense) {
        switch (outcome.kind) {
            case "updated":
                this.toasts.show({ variant: "success", message: EXPENSE_TEXTS.updated });
                this.leaving = true;
                void this.router.navigate(["/gastos-grupo", current.id], { replaceUrl: true });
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
                this.leaving = true;
                void this.router.navigate(["/gastos-grupo"], { replaceUrl: true });
                return undefined;
            case "unprocessable":
                this.formError.set(EXPENSE_TEXTS.updateUnprocessable);
                void this.refreshMembers(current.groupId);
                return undefined;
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
        const outcome = await this.mutations.create(body);
        return this.handle(outcome, groupId, body.paidBy !== undefined);
    }

    private handle(outcome: ExpenseOutcome, groupId: string, withPayer: boolean) {
        switch (outcome.kind) {
            case "created":
                this.toasts.show({ variant: "success", message: EXPENSE_TEXTS.registered });
                this.leaving = true;
                void this.router.navigate(["/gastos-grupo", outcome.expense.id], { replaceUrl: true });
                return undefined;
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                if (withPayer) {
                    this.formError.set(EXPENSE_TEXTS.forbiddenPayer);
                } else {
                    this.toasts.show({ variant: "error", message: EXPENSE_TEXTS.forbiddenRole });
                    this.leave();
                }
                return undefined;
            case "gone":
                this.toasts.show({ variant: "error", message: EXPENSE_TEXTS.householdGone });
                this.active.drop(groupId);
                this.leave();
                return undefined;
            case "unprocessable":
                this.formError.set(EXPENSE_TEXTS.unprocessable);
                void this.refreshMembers(groupId);
                return undefined;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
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
