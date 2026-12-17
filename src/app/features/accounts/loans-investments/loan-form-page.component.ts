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
import { Router, RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, canManage, GroupsApi, MemberDirectory, roleOf, type Member } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ErrorStateComponent,
    leavePane,
    MoneyFieldComponent,
    PageHeaderComponent,
    SegmentedControlComponent,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type HasUnsavedChanges,
    type SegmentedOption,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { canWriteIn } from "./group-context";
import type { LiOutcome } from "./li-outcome";
import { LoanMutations } from "./loans-mutations.service";
import {
    buildLoanBody,
    validateLoanForm,
    type CreateLoanBody,
    type Loan,
    type LoanDraft,
    type LoanMode,
} from "./loans-investments-model";
import { LI_MESSAGES, LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";

type FieldKey = "lender" | "borrower" | "amount" | "description";

const SERVER_FIELDS: Record<string, FieldKey> = {
    lenderId: "lender",
    borrowerId: "borrower",
    amountInCents: "amount",
    description: "description",
};

@Component({
    selector: "zx-loan-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        MoneyFieldComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="subtitle()" />

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (loadError() !== null) {
            <zx-error-state [error]="loadError()" (retry)="reload()" />
        } @else if (members() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <zx-alert variant="info" icon="balance" data-testid="loan-notice">{{ texts.notice }}</zx-alert>

                @if (singleMember()) {
                    <zx-alert variant="warning" icon="group" data-testid="single-member">
                        {{ texts.singleMember }}
                    </zx-alert>
                    <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
                }

                @if (!manager()) {
                    <zx-segmented-control
                        [label]="texts.modeLabel"
                        [options]="modeOptions"
                        [value]="mode()"
                        (valueChange)="changeMode($event)"
                    />
                }

                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                    @if (showLender()) {
                        <zx-select-field
                            [label]="texts.lenderLabel"
                            [options]="lenderOptions()"
                            [value]="lenderId()"
                            [invalid]="issue('lender') !== null"
                            [touched]="attempted() || issue('lender') !== null"
                            [errors]="errorsOf('lender')"
                            (valueChange)="lenderId.set($event)"
                        />
                    }
                    @if (showBorrower()) {
                        <zx-select-field
                            [label]="texts.borrowerLabel"
                            [options]="borrowerOptions()"
                            [value]="borrowerId()"
                            [invalid]="issue('borrower') !== null"
                            [touched]="attempted() || issue('borrower') !== null"
                            [errors]="errorsOf('borrower')"
                            (valueChange)="borrowerId.set($event)"
                        />
                    }
                    <zx-money-field
                        [label]="texts.amountLabel"
                        placeholder="0.00"
                        [value]="amount()"
                        [invalid]="issue('amount') !== null"
                        [touched]="attempted() || issue('amount') !== null"
                        [errors]="errorsOf('amount')"
                        (valueChange)="amount.set($event)"
                    />
                    <zx-text-field
                        class="sm:col-span-2"
                        [label]="texts.descriptionLabel"
                        autocomplete="off"
                        [value]="description()"
                        [invalid]="issue('description') !== null"
                        [touched]="attempted() || issue('description') !== null"
                        [errors]="errorsOf('description')"
                        (valueChange)="description.set($event)"
                    />
                </div>

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/prestamos">{{ shared.backToLoans }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="sending()"
                        [loadingLabel]="shared.working"
                        [blocked]="singleMember()"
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
                            <div class="min-h-0 flex flex-col gap-gutter-sm">
                                <zx-alert variant="warning" icon="help">{{ unknownText }}</zx-alert>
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
export class LoanFormPageComponent implements HasUnsavedChanges {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly mutations = inject(LoanMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private loadedGroup: string | null = null;
    private leaving = false;
    private initial: string | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = LI_TEXTS.loanForm;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly shared = LI_TEXTS;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly unknownText = LI_TEXTS.unknown.message(LI_TEXTS.unknown.loanList);
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly modeOptions: readonly SegmentedOption[] = [
        { value: "lend", label: LI_TEXTS.loanForm.modeLend },
        { value: "borrow", label: LI_TEXTS.loanForm.modeBorrow },
    ];

    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly sending = signal(false);
    protected readonly attempted = signal(false);
    protected readonly mode = signal<LoanMode>("lend");
    protected readonly lenderId = signal("");
    protected readonly borrowerId = signal("");
    protected readonly amount = signal("");
    protected readonly description = signal("");
    private readonly serverErrors = signal<Partial<Record<FieldKey, string[]>>>({});

    private readonly me = computed(() => this.auth.user()?.id ?? null);
    private readonly myRole = computed(() => roleOf(this.members() ?? [], this.me()));
    protected readonly manager = computed(() => canManage(this.auth.role(), this.myRole()));
    protected readonly singleMember = computed(() => (this.members()?.length ?? 0) < 2);
    protected readonly showLender = computed(() => this.manager() || this.mode() === "borrow");
    protected readonly showBorrower = computed(() => this.manager() || this.mode() === "lend");
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : LI_TEXTS.household(name);
    });
    private readonly draft = computed<LoanDraft>(() => ({
        lenderId: this.lenderId(),
        borrowerId: this.borrowerId(),
        amount: this.amount(),
        description: this.description(),
    }));
    // «Distintas» se avisa en cuanto coinciden; el resto de reglas al intentar enviar.
    private readonly errors = computed(() => {
        const found = validateLoanForm(this.draft());
        if (this.attempted()) {
            return found;
        }
        const draft = this.draft();
        return draft.lenderId !== "" && draft.lenderId === draft.borrowerId ? { borrower: found.borrower } : {};
    });
    protected readonly lenderOptions = computed<SelectOption[]>(() => this.optionsFor(this.borrowerId()));
    protected readonly borrowerOptions = computed<SelectOption[]>(() => this.optionsFor(this.lenderId()));

    constructor() {
        effect(() => {
            const status = this.active.status();
            const activeId = this.active.activeId();
            untracked(() => {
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
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && this.signature() !== this.initial;
    }

    protected issue(field: FieldKey): string | null {
        const own = this.errors()[field];
        if (own !== undefined) {
            return own;
        }
        return this.serverErrors()[field]?.[0] ?? null;
    }

    protected errorsOf(field: FieldKey) {
        const server = this.serverErrors()[field] ?? [];
        const own = this.errors()[field];
        return [...(own === undefined ? [] : [own]), ...server].map((message) => ({ kind: field, message }));
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected changeMode(value: string): void {
        const next: LoanMode = value === "borrow" ? "borrow" : "lend";
        this.mode.set(next);
        const me = this.me() ?? "";
        if (next === "lend") {
            this.lenderId.set(me);
            this.borrowerId.set("");
        } else {
            this.borrowerId.set(me);
            this.lenderId.set("");
        }
    }

    protected reload(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.loadedGroup = null;
            this.syncGroup(id);
        }
    }

    protected review(): void {
        this.unknownResult.set(false);
        this.leaving = true;
        void this.router.navigate(["/prestamos"]);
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
        const groupId = this.loadedGroup;
        const body = groupId === null ? null : buildLoanBody(this.draft(), groupId);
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

    private optionsFor(excluded: string): SelectOption[] {
        const me = this.me();
        const list = (this.members() ?? [])
            .filter((member) => this.manager() || member.userId !== me)
            .map((member) => ({
                value: member.userId,
                label: personOf(member.userId, me, this.directory).name,
                disabled: excluded !== "" && member.userId === excluded,
            }));
        return [{ value: "", label: this.texts.placeholder }, ...list];
    }

    private signature(): string {
        return JSON.stringify([this.mode(), this.lenderId(), this.borrowerId(), this.amount(), this.description()]);
    }

    private focusFirstInvalid(): void {
        afterNextRender(
            () => {
                document.querySelector<HTMLElement>("zx-loan-form-page [aria-invalid='true']")?.focus();
            },
            { injector: this.injector },
        );
    }

    private syncGroup(id: string): void {
        if (id === this.loadedGroup) {
            return;
        }
        const changed = this.loadedGroup !== null;
        this.loadedGroup = id;
        if (changed) {
            this.members.set(null);
            this.lenderId.set("");
            this.borrowerId.set("");
            this.initial = null;
        }
        void this.loadHousehold(id);
    }

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/prestamos"], { replaceUrl: true });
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

    private async loadHousehold(groupId: string): Promise<void> {
        this.loadError.set(null);
        this.directory.requestRosters([groupId]);
        const list = await this.fetchMembers(groupId);
        if (list === null) {
            return;
        }
        if (!canWriteIn(this.auth.role(), roleOf(list, this.me()))) {
            this.toasts.show({ variant: "warning", message: this.texts.readOnly });
            this.leave();
            return;
        }
        this.members.set(list);
        if (!canManage(this.auth.role(), roleOf(list, this.me()))) {
            this.mode.set("lend");
            this.lenderId.set(this.me() ?? "");
        }
        this.initial ??= this.signature();
    }

    private async refreshMembers(groupId: string): Promise<void> {
        this.directory.invalidateRoster(groupId);
        this.directory.requestRosters([groupId]);
        const list = await this.fetchMembers(groupId);
        if (list === null || groupId !== this.loadedGroup) {
            return;
        }
        this.members.set(list);
        const present = new Set(list.map((member) => member.userId));
        if (!present.has(this.lenderId())) {
            this.lenderId.set("");
        }
        if (!present.has(this.borrowerId())) {
            this.borrowerId.set("");
        }
    }

    private handle(outcome: LiOutcome<Loan>, body: CreateLoanBody): void {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: this.texts.created });
                this.leaving = true;
                void this.router.navigate(["/prestamos", outcome.value.id], { replaceUrl: true });
                return;
            case "validation":
                this.bindInvalid(outcome.error);
                return;
            case "forbidden":
                this.formError.set(this.texts.forbidden);
                void this.refreshMembers(body.groupId);
                return;
            case "conflict":
                this.formError.set(this.texts.generic);
                return;
            case "unprocessable":
                this.formError.set(this.texts.unprocessable);
                void this.refreshMembers(body.groupId);
                return;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return;
            default:
                this.unknownResult.set(true);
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
            found[target] = [...new Set(messages.map((text) => translateValidationMessage(key, text, LI_MESSAGES)))];
        }
        this.serverErrors.set(found);
        if (unbound) {
            this.formError.set(describeApiError(error));
        }
    }
}
