import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    signal,
    type WritableSignal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { Router, RouterLink } from "@angular/router";
import {
    ApiError,
    describeApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    ActiveGroup,
    canManage,
    GroupsApi,
    MemberDirectory,
    roleOf,
    type Member,
    withEmailOnDuplicates,
} from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    leavePane,
    ModalFrameComponent,
    MoneyFieldComponent,
    SelectFieldComponent,
    SkeletonComponent,
    TextFieldComponent,
    SHARED_TEXTS,
    ToastService,
    type ModalData,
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
} from "./loans-investments-model";
import { LI_MESSAGES, LI_TEXTS } from "./loans-investments-texts";
import { personOf } from "./person";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

type FieldKey = "lender" | "borrower" | "amount" | "description";

const SERVER_FIELDS: Record<string, FieldKey> = {
    lenderId: "lender",
    borrowerId: "borrower",
    amountInCents: "amount",
    description: "description",
};

type DialogState = "active-error" | "no-house" | "blocked" | "load-error" | "loading" | "form";

@Component({
    selector: "zx-loan-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        ModalFrameComponent,
        MoneyFieldComponent,
        RouterLink,
        SelectFieldComponent,
        SkeletonComponent,
        TextFieldComponent,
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
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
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
                @case ("load-error") {
                    <zx-error-state [error]="loadError()" (retry)="reload()" />
                }
                @case ("loading") {
                    <zx-skeleton kind="card" [rows]="4" />
                }
                @default {
                    <form
                        [id]="formId"
                        class="zx-content-in flex flex-col gap-gutter-md"
                        novalidate
                        (submit)="onSubmit($event)"
                    >
                        <p
                            class="m-0 flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                            data-testid="loan-notice"
                        >
                            <span
                                class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                                aria-hidden="true"
                                >balance</span
                            >
                            <span class="font-label text-label-md text-on-surface-variant">{{ texts.notice }}</span>
                        </p>

                        @if (singleMember()) {
                            <zx-alert variant="warning" icon="group" data-testid="single-member">
                                {{ texts.singleMember }}
                            </zx-alert>
                            <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
                        }

                        <div class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
                            <zx-select-field
                                [label]="texts.lenderLabel"
                                [options]="lenderOptions()"
                                [value]="lenderId()"
                                [invalid]="issue('lender') !== null"
                                [touched]="attempted() || issue('lender') !== null"
                                [errors]="errorsOf('lender')"
                                (valueChange)="pickLender($event)"
                            />
                            <zx-select-field
                                [label]="texts.borrowerLabel"
                                [options]="borrowerOptions()"
                                [value]="borrowerId()"
                                [invalid]="issue('borrower') !== null"
                                [touched]="attempted() || issue('borrower') !== null"
                                [errors]="errorsOf('borrower')"
                                (valueChange)="pickBorrower($event)"
                            />
                        </div>
                        <zx-money-field
                            [label]="texts.amountLabel"
                            [value]="amount()"
                            [invalid]="issue('amount') !== null"
                            [touched]="attempted() || issue('amount') !== null"
                            [errors]="errorsOf('amount')"
                            (valueChange)="amount.set($event)"
                        />
                        <zx-text-field
                            [label]="texts.descriptionLabel"
                            [placeholder]="texts.descriptionHint"
                            autocomplete="off"
                            [value]="description()"
                            [invalid]="issue('description') !== null"
                            [touched]="attempted() || issue('description') !== null"
                            [errors]="errorsOf('description')"
                            (valueChange)="description.set($event)"
                        />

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
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ shared.backToLoans }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="sending()"
                        [loadingLabel]="shared.working"
                        [blocked]="singleMember() || limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class LoanFormDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly groupsApi = inject(GroupsApi);
    private readonly mutations = inject(LoanMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private attempt = 0;
    private loadedGroup: string | null = null;
    private finished = false;
    private initial: string | null = null;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = LI_TEXTS.loanForm;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly shared = LI_TEXTS;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly unknownText = LI_TEXTS.unknown.message(LI_TEXTS.unknown.loanList);
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly formId = "zx-loan-form";

    protected readonly members = signal<readonly Member[] | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    protected readonly sending = signal(false);
    protected readonly attempted = signal(false);
    protected readonly lenderId = signal("");
    protected readonly borrowerId = signal("");
    protected readonly amount = signal("");
    protected readonly description = signal("");
    private readonly serverErrors = signal<Partial<Record<FieldKey, string[]>>>({});

    private readonly me = computed(() => this.auth.user()?.id ?? null);
    private readonly myRole = computed(() => roleOf(this.members() ?? [], this.me()));
    protected readonly manager = computed(() => canManage(this.auth.role(), this.myRole()));
    private readonly living = computed(() => (this.members() ?? []).filter((member) => !member.deleted));
    protected readonly singleMember = computed(() => this.living().length < 2);
    protected readonly state = computed<DialogState>(() => {
        const status = this.active.status();
        if (status === "error") {
            return "active-error";
        }
        if (this.auth.role() === "READER") {
            return "blocked";
        }
        if (status === "ready" && this.active.activeId() === null) {
            return "no-house";
        }
        if (this.loadError() !== null) {
            return "load-error";
        }
        if (this.members() === null) {
            return "loading";
        }
        return canWriteIn(this.auth.role(), this.myRole()) ? "form" : "blocked";
    });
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

    protected readonly limit = limitUsage({
        resources: ["loans"],
        groupId: () => this.active.activeId(),
        writes: true,
    });

    constructor() {
        effect(() => {
            const status = this.active.status();
            const activeId = this.active.activeId();
            untracked(() => {
                if (status !== "ready" || activeId === null || this.auth.role() === "READER") {
                    return;
                }
                this.syncGroup(activeId);
            });
        });
        let focused = false;
        effect(() => {
            if (this.state() === "form" && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        document.querySelector<HTMLElement>("zx-loan-form-dialog select")?.focus();
                    },
                    { injector: this.injector },
                );
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && this.initial !== null && this.signature() !== this.initial;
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

    protected pickLender(id: string): void {
        this.lenderId.set(id);
        this.keepMeInPair(id, this.borrowerId);
    }

    protected pickBorrower(id: string): void {
        this.borrowerId.set(id);
        this.keepMeInPair(id, this.lenderId);
    }

    protected reload(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.loadedGroup = null;
            this.syncGroup(id);
        }
    }

    protected async review(): Promise<void> {
        this.finished = true;
        await this.session.complete({ type: "loan-saved", id: "" });
        await this.router.navigate(["/prestamos"], { queryParamsHandling: "preserve" });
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
        const groupId = this.loadedGroup;
        const body = groupId === null ? null : buildLoanBody(this.draft(), groupId);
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

    // Quien no administra solo puede registrar préstamos en los que participa: elegir a otra persona en un lado lo pone en el otro.
    private keepMeInPair(picked: string, other: WritableSignal<string>): void {
        const me = this.me();
        if (this.manager() || picked === "" || me === null) {
            return;
        }
        if (picked !== me) {
            other.set(me);
        } else if (other() === me) {
            other.set("");
        }
    }

    private optionsFor(excluded: string): SelectOption[] {
        const me = this.me();
        const own = this.auth.user()?.name ?? "";
        const list = this.living().map((member) => ({
            value: member.userId,
            label: member.userId === me ? this.texts.me(own) : personOf(member.userId, me, this.directory).name,
            disabled: this.manager() && excluded !== "" && member.userId === excluded,
        }));
        return [
            { value: "", label: this.texts.placeholder },
            ...withEmailOnDuplicates(list, (userId) => this.directory.emailOf(userId)),
        ];
    }

    private signature(): string {
        return JSON.stringify([this.lenderId(), this.borrowerId(), this.amount(), this.description()]);
    }

    private focusFirstInvalid(): void {
        afterNextRender(
            () => {
                document.querySelector<HTMLElement>("zx-loan-form-dialog [aria-invalid='true']")?.focus();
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
        this.members.set(list);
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
        const present = new Set(this.living().map((member) => member.userId));
        if (!present.has(this.lenderId())) {
            this.lenderId.set("");
        }
        if (!present.has(this.borrowerId())) {
            this.borrowerId.set("");
        }
    }

    private async handle(outcome: LiOutcome<Loan>, body: CreateLoanBody): Promise<void> {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({
                    variant: "success",
                    message: this.texts.created,
                    action: { label: this.texts.viewCreated, link: ["/prestamos", outcome.value.id] },
                });
                this.finished = true;
                await this.session.complete({ type: "loan-saved", id: outcome.value.id });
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
            case "limited":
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
