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
import { form, FormField, submit, validate, type FieldTree, type ValidationError } from "@angular/forms/signals";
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
import { ActiveGroup, canManage, isUuid, MemberDirectory, roleOf, GroupsApi, type Member } from "@app/core/groups";
import {
    canUseExpense,
    canWriteDebts,
    HouseholdDebtsApi,
    type CreateDebtBody,
    type DebtExpense,
} from "@app/core/household-debts";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    civilNoonIso,
    DateFieldComponent,
    ErrorStateComponent,
    isCivilDate,
    leavePane,
    MoneyFieldComponent,
    NOW,
    PageHeaderComponent,
    parseMoney,
    SegmentedControlComponent,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    TIME_ZONE,
    todayCivil,
    ToastService,
    type HasUnsavedChanges,
    type SegmentedOption,
    type SelectOption,
    DatePipe,
    MoneyPipe,
    BadgeComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { DebtMutations, type CreateOutcome } from "./debt-mutations.service";
import type { DebtsContext } from "./debts-context";
import { parseFormParams } from "./debts-params";
import { DEBT_MESSAGES, DEBT_TEXTS } from "./debts-texts";
import { ExpensePickerComponent } from "./expense-picker.component";
import { personOf } from "./people";
import { statusMeta } from "@app/core/household-debts";

const CONCEPT_LIMIT = 200;
const NOTES_LIMIT = 500;

type Origin = "new" | "existing";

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
}

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-debt-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        ButtonComponent,
        CardDirective,
        DateFieldComponent,
        DatePipe,
        ErrorStateComponent,
        ExpensePickerComponent,
        FormField,
        MoneyFieldComponent,
        MoneyPipe,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.formTitle" [subtitle]="subtitle()" />

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="reload()" />
        } @else if (categories.status() === "error" && origin() === "new") {
            <zx-error-state (retry)="categories.load()" />
        } @else if (expenseGone()) {
            <zx-alert variant="warning" data-testid="expense-gone">{{ texts.expenseGone }}</zx-alert>
            <a [class]="secondaryClasses" routerLink="/deudas">{{ texts.backToList }}</a>
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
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
                    [label]="texts.originLabel"
                    [options]="originOptions"
                    [value]="origin()"
                    [disabled]="originLocked"
                    (valueChange)="changeOrigin($event)"
                />
                <div aria-live="polite">
                    @for (key of [origin()]; track key) {
                        <p class="zx-content-in m-0 text-body-md text-on-surface-variant" data-testid="origin-help">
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
                                <span class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                    chosen.description
                                }}</span>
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
                                <ul class="m-0 flex list-none flex-col gap-gutter-xs p-0" data-testid="expense-debts">
                                    @for (item of chosen.debts; track item.id) {
                                        <li class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                            <span class="[overflow-wrap:anywhere]">{{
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
                            @if (!pickedFromUrl) {
                                <button
                                    type="button"
                                    class="w-fit"
                                    [class]="secondaryClasses"
                                    data-testid="change-expense"
                                    (click)="clearExpense()"
                                >
                                    {{ texts.changeExpense }}
                                </button>
                            }
                        </div>
                        @if (!usable()) {
                            <zx-alert variant="warning" icon="lock" data-testid="not-usable">{{
                                texts.registersBy(payerName(chosen.paidBy))
                            }}</zx-alert>
                        }
                    } @else {
                        <zx-debt-expense-picker
                            [groupId]="groupId() ?? ''"
                            [ctx]="ctx()"
                            (chosen)="expense.set($event)"
                        />
                        @if (expenseIssue()) {
                            <zx-alert variant="error" data-testid="expense-issue">{{ texts.expenseRequired }}</zx-alert>
                        }
                    }
                }

                @if (origin() === "new" && choosePayer()) {
                    <zx-select-field
                        [label]="texts.payerLabel"
                        [options]="payerOptions()"
                        [formField]="debtForm.payerId"
                    />
                    @if (onBehalf()) {
                        <zx-alert variant="info" icon="manage_accounts" data-testid="on-behalf">{{
                            texts.onBehalf(payer())
                        }}</zx-alert>
                    }
                }

                @if (debtorOptions().length <= 1) {
                    <zx-alert variant="warning" data-testid="no-debtors">{{ texts.noDebtors }}</zx-alert>
                }

                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                    <zx-select-field
                        class="sm:col-span-2"
                        [label]="texts.debtorLabel"
                        [options]="debtorOptions()"
                        [formField]="debtForm.debtorId"
                    />
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.conceptLabel"
                        autocomplete="off"
                        [formField]="debtForm.concept"
                    />
                    <zx-money-field [label]="texts.amountLabel" placeholder="0.00" [formField]="debtForm.amount" />
                    @if (origin() === "new") {
                        <zx-money-field [label]="texts.spentLabel" placeholder="0.00" [formField]="debtForm.spent" />
                        <zx-select-field
                            [label]="texts.categoryLabel"
                            [options]="categoryOptions()"
                            [formField]="debtForm.categoryId"
                        />
                        <zx-date-field [label]="texts.dateLabel" [formField]="debtForm.date" />
                        <zx-text-field
                            class="sm:col-span-2"
                            [label]="texts.descriptionLabel"
                            autocomplete="off"
                            [formField]="debtForm.description"
                        />
                    }
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.notesLabel"
                        [hint]="texts.notesHint"
                        autocomplete="off"
                        [formField]="debtForm.notes"
                    />
                </div>

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/deudas">{{ texts.backToList }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="debtForm().submitting()"
                        [loadingLabel]="texts.submitting"
                        [blocked]="origin() === 'existing' && expense() !== null && !usable()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class DebtFormPageComponent implements HasUnsavedChanges {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly debtsApi = inject(HouseholdDebtsApi);
    private readonly mutations = inject(DebtMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
    private readonly params = parseFormParams(this.query());
    private attempt = 0;
    private loadedGroup: string | null = null;
    private leaving = false;
    private sending = false;
    private initial: string | null = null;
    private autoDescription = "";

    protected readonly active = inject(ActiveGroup);
    protected readonly categories = inject(ExpenseCategories);
    protected readonly texts = DEBT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly pickedFromUrl = this.params.expenseId !== null;
    protected readonly originLocked = this.pickedFromUrl;
    protected readonly originOptions: readonly SegmentedOption[] = [
        { value: "new", label: DEBT_TEXTS.originNew },
        { value: "existing", label: DEBT_TEXTS.originExisting },
    ];
    protected readonly origin = signal<Origin>(this.pickedFromUrl ? "existing" : "new");
    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly expense = signal<DebtExpense | null>(null);
    protected readonly expenseGone = signal(false);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly expenseIssue = signal(false);
    protected readonly backToList = DEBT_TEXTS.backToList;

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
    });
    private readonly me = computed(() => this.auth.user()?.id ?? null);
    private readonly concept = computed(() => this.model().concept);
    private readonly myRole = computed(() => roleOf(this.members() ?? [], this.me()));

    protected readonly groupId = computed(() =>
        this.pickedFromUrl ? (this.expense()?.groupId ?? null) : this.active.activeId(),
    );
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
            (this.origin() === "existing" || this.categories.status() === "ready"),
    );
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
        return chosen === null || canUseExpense(chosen, me, manager, canWrite);
    });
    protected readonly subtitle = computed(() => {
        const id = this.groupId();
        const name = this.active.groups()?.find((group) => group.id === id)?.name;
        return name === undefined ? undefined : DEBT_TEXTS.formSubtitle(name);
    });
    protected readonly debtorOptions = computed<SelectOption[]>(() => [
        { value: "", label: DEBT_TEXTS.debtorPlaceholder },
        ...(this.members() ?? [])
            .filter((member) => member.userId !== this.creditorId())
            .map((member) => ({ value: member.userId, label: this.nameOf(member.userId) })),
    ]);
    protected readonly payerOptions = computed<SelectOption[]>(() => {
        const list = (this.members() ?? []).map((member) => ({
            value: member.userId,
            label: this.nameOf(member.userId),
        }));
        return this.myRole() === null ? [{ value: "", label: DEBT_TEXTS.payerPlaceholder }, ...list] : list;
    });
    protected readonly categoryOptions = computed<SelectOption[]>(() => [
        { value: "", label: DEBT_TEXTS.categoryPlaceholder },
        ...(this.categories.categories() ?? []).map((category) => ({ value: category.id, label: category.name })),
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
        validate(path.date, ({ value }) =>
            this.origin() === "new" && !isCivilDate(value())
                ? { kind: "date", message: DEBT_TEXTS.dateInvalid }
                : undefined,
        );
    });

    constructor() {
        this.categories.load();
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
                if (status === "idle" || status === "loading" || status === "error") {
                    return;
                }
                if (activeId === null) {
                    this.leave();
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
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && this.signature() !== this.initial;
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
        if (this.sending) {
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
            // Tras el 201 se mantiene cerrado hasta que la navegación termine de salir de la página.
            if (!this.leaving) {
                this.sending = false;
            }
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

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/deudas"], { replaceUrl: true });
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
            this.toasts.show({ variant: "warning", message: DEBT_TEXTS.readOnlyForm });
            this.leave();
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
        const present = new Set(list.map((member) => member.userId));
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
        return this.handle(await this.mutations.create(body), body);
    }

    private handle(outcome: CreateOutcome, body: CreateDebtBody) {
        switch (outcome.kind) {
            case "done":
                this.toasts.show({ variant: "success", message: DEBT_TEXTS.created });
                this.leaving = true;
                void this.router.navigate(["/deudas", outcome.debt.id], { replaceUrl: true });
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
                this.leave();
                return undefined;
            case "conflict":
                this.formError.set(
                    body.source.type === "EXPENSE" ? DEBT_TEXTS.createConflictExisting : DEBT_TEXTS.createConflictNew,
                );
                return undefined;
            case "unprocessable":
                this.formError.set(DEBT_TEXTS.createUnprocessable);
                void this.refreshMembers(body.groupId);
                return undefined;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                return undefined;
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
