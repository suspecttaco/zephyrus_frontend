import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, isUuid, MemberDirectory } from "@app/core/groups";
import { statusMeta } from "@app/core/household-debts";
import {
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ConfirmDialogService,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    PageHeaderComponent,
    SkeletonComponent,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { categoryIcon, ExpenseCategories } from "@app/core/expense-categories";
import { canManageExpense, myShareOf, type Expense } from "./expense-model";
import { ExpenseMutations } from "./expense-mutations.service";
import { ExpensesApi } from "./expenses-api.service";
import { EXPENSE_TEXTS } from "./expenses-texts";

const BACK_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Component({
    selector: "zx-expense-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        BadgeComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        MoneyPipe,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/gastos-grupo">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (missing()) {
            <zx-error-state
                icon="search_off"
                [title]="texts.notFoundTitle"
                [message]="texts.notFoundMessage"
                [retryable]="false"
            >
                <a [class]="secondaryClasses" routerLink="/gastos-grupo">{{ texts.backToList }}</a>
            </zx-error-state>
        } @else if (error() !== null) {
            <zx-error-state [error]="error()" (retry)="load()" />
        } @else if (expense(); as data) {
            <div class="zx-item-in flex flex-col gap-gutter-xs">
                <zx-page-header [title]="data.description" [subtitle]="subtitle()" />
                @if (canManage()) {
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm"
                        role="group"
                        [attr.aria-label]="texts.actionsRegion"
                    >
                        <a
                            [class]="secondaryClasses"
                            [routerLink]="['/gastos-grupo', data.id, 'editar']"
                            data-testid="edit-expense"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                            {{ texts.editAction }}
                        </a>
                        <a
                            [class]="secondaryClasses"
                            routerLink="/deudas/nueva"
                            [queryParams]="{ gasto: data.id }"
                            data-testid="register-debt"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                >request_quote</span
                            >
                            {{ texts.registerDebtAction }}
                        </a>
                        <button
                            zxButton
                            type="button"
                            variant="destructive"
                            [loading]="removing()"
                            [loadingLabel]="texts.deleting"
                            data-testid="delete-expense"
                            (click)="confirmRemove(data)"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                            {{ texts.deleteAction }}
                        </button>
                    </div>
                }
                @if (actionError(); as message) {
                    <zx-alert variant="error" data-testid="action-error">{{ message }}</zx-alert>
                }
                @if (otherHousehold(); as name) {
                    <p class="font-label text-label-md text-on-surface-variant" data-testid="household">
                        {{ texts.household(name) }}
                    </p>
                }
            </div>

            <section
                zxCard
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 1"
                [attr.aria-label]="data.description"
            >
                <div class="flex flex-wrap items-center justify-between gap-gutter-md">
                    <span class="flex min-w-0 items-center gap-gutter-sm">
                        <span
                            class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                            aria-hidden="true"
                        >
                            <span class="material-symbols-outlined text-title-md">{{ icon() }}</span>
                        </span>
                        <span class="font-label text-label-lg text-on-surface-variant">{{ categoryName() }}</span>
                    </span>
                    <span class="font-mono text-headline-md tabular-nums text-on-surface">{{
                        data.amountInCents | zxMoney
                    }}</span>
                </div>
                <dl class="m-0 grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.paidByLabel }}</dt>
                        <dd class="m-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">
                            {{ payerName() }}
                        </dd>
                    </div>
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.yourShareLabel }}</dt>
                        <dd class="m-0 font-title text-title-md text-on-surface" data-testid="my-share">
                            @if (share() !== null) {
                                <span class="font-mono tabular-nums" [zxValueFlash]="share()">{{
                                    share() | zxMoney
                                }}</span>
                            } @else {
                                {{ texts.notParticipatingHere }}
                            }
                        </dd>
                    </div>
                </dl>
                @if (data.notes; as notes) {
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.notesLabel }}</span>
                        <p class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]" data-testid="notes">
                            {{ notes }}
                        </p>
                    </div>
                }
            </section>

            <section
                aria-labelledby="participations-heading"
                class="zx-item-in flex flex-col gap-gutter-md"
                style="--zx-index: 2"
            >
                <h2 id="participations-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.participationsTitle }}
                </h2>
                <ul
                    class="m-0 flex list-none flex-col gap-gutter-sm p-0"
                    [attr.aria-label]="texts.participationsRegion"
                >
                    @for (row of rows(); track row.id; let index = $index) {
                        <li
                            class="zx-item-in flex items-center justify-between gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md"
                            [style.--zx-index]="index"
                        >
                            <span class="flex min-w-0 items-center gap-gutter-md">
                                @if (row.known) {
                                    <zx-avatar size="lg" [name]="row.name" />
                                } @else {
                                    <span
                                        class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
                                        aria-hidden="true"
                                        data-testid="neutral-avatar"
                                    >
                                        <span class="material-symbols-outlined text-title-lg">person</span>
                                    </span>
                                }
                                <span
                                    class="min-w-0 truncate font-title text-title-md text-on-surface"
                                    [title]="row.name"
                                >
                                    {{ row.name }}
                                    @if (row.paid) {
                                        <span class="ml-gutter-xs font-label text-label-md text-on-surface-variant">{{
                                            texts.paidTag
                                        }}</span>
                                    }
                                    @if (row.mine) {
                                        <span class="ml-gutter-xs font-label text-label-md text-on-surface-variant">{{
                                            texts.youTag
                                        }}</span>
                                    }
                                </span>
                            </span>
                            <span class="shrink-0 font-mono text-mono-md tabular-nums text-on-surface">{{
                                row.amountInCents | zxMoney
                            }}</span>
                        </li>
                    }
                </ul>
                <p
                    class="m-0 flex items-center justify-between gap-gutter-md border-t border-outline-variant pt-gutter-md font-title text-title-md text-on-surface"
                    data-testid="participations-total"
                >
                    <span>{{ texts.total }}</span>
                    <span class="font-mono tabular-nums">{{ partsTotal() | zxMoney }}</span>
                </p>
            </section>

            @if (debtRows().length > 0) {
                <section
                    aria-labelledby="expense-debts-heading"
                    class="zx-item-in flex flex-col gap-gutter-md"
                    style="--zx-index: 3"
                    data-testid="expense-debts"
                >
                    <h2 id="expense-debts-heading" class="font-headline text-title-lg text-on-surface">
                        {{ texts.debtsTitle }}
                    </h2>
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.debtsRegion">
                        @for (row of debtRows(); track row.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="index">
                                <a
                                    class="flex min-h-11 flex-wrap items-center justify-between gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [routerLink]="['/deudas', row.id]"
                                    data-testid="expense-debt-link"
                                >
                                    <span
                                        class="min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        >{{ row.name }}</span
                                    >
                                    <span class="flex items-center gap-gutter-sm">
                                        <span class="font-mono text-mono-md tabular-nums text-on-surface">{{
                                            row.amountInCents | zxMoney
                                        }}</span>
                                        <zx-badge [tone]="row.meta.tone" [icon]="row.meta.icon">{{
                                            row.meta.label
                                        }}</zx-badge>
                                    </span>
                                </a>
                            </li>
                        }
                    </ul>
                </section>
            }
        } @else {
            <zx-skeleton kind="card" [rows]="3" />
        }
    `,
})
export class ExpenseDetailPageComponent {
    private readonly api = inject(ExpensesApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly categories = inject(ExpenseCategories);
    private readonly mutations = inject(ExpenseMutations);
    private readonly dialog = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly expenseId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private attempt = 0;

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly expense = signal<Expense | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly gone = signal(!isUuid(this.expenseId));
    protected readonly removing = signal(false);
    protected readonly actionError = signal<string | null>(null);

    protected readonly missing = computed(() => this.gone() || isMissing(this.error()));
    private readonly myId = computed(() => this.auth.user()?.id ?? null);
    protected readonly canManage = computed(() => {
        const data = this.expense();
        if (data === null) {
            return false;
        }
        const roster = this.directory.rosterOf(data.groupId);
        return canManageExpense(data, this.myId(), this.auth.role(), roster?.status === "ready" ? roster.role : null);
    });
    protected readonly categoryName = computed(() => {
        const data = this.expense();
        return data === null ? "" : (this.categories.byId(data.categoryId)?.name ?? "");
    });
    protected readonly icon = computed(() => categoryIcon(this.categoryName() || undefined));
    protected readonly share = computed(() => {
        const data = this.expense();
        return data === null ? null : myShareOf(data, this.myId());
    });
    protected readonly payerName = computed(() => {
        const data = this.expense();
        if (data === null) {
            return "";
        }
        return data.paidBy === this.myId() ? this.texts.you : this.directory.nameOf(data.paidBy);
    });
    protected readonly subtitle = computed(() => {
        const data = this.expense();
        return data === null ? undefined : `${data.folio} · ${this.date(data.date)}`;
    });
    protected readonly otherHousehold = computed(() => {
        const data = this.expense();
        if (data === null || data.groupId === this.active.activeId()) {
            return null;
        }
        return this.active.groups()?.find((group) => group.id === data.groupId)?.name ?? null;
    });
    protected readonly rows = computed(() => {
        const data = this.expense();
        return (data?.participations ?? []).map((part) => ({
            id: part.id,
            name: this.directory.nameOf(part.userId),
            known: this.directory.knownName(part.userId) !== null,
            paid: part.userId === data?.paidBy,
            mine: part.userId === this.myId(),
            amountInCents: part.amountInCents,
        }));
    });
    protected readonly debtRows = computed(() =>
        (this.expense()?.debts ?? []).map((debt) => ({
            id: debt.id,
            name: debt.debtorUserId === this.myId() ? this.texts.you : this.directory.nameOf(debt.debtorUserId),
            amountInCents: debt.amountInCents,
            meta: statusMeta(debt.status),
        })),
    );
    protected readonly partsTotal = computed(() =>
        (this.expense()?.participations ?? []).reduce((sum, part) => sum + part.amountInCents, 0),
    );

    constructor() {
        this.categories.load();
        if (!this.gone()) {
            this.load();
        }
    }

    protected load(): void {
        void this.fetch();
    }

    protected async confirmRemove(data: Expense): Promise<void> {
        if (this.removing()) {
            return;
        }
        this.actionError.set(null);
        const confirmed = await this.dialog.confirm({
            title: EXPENSE_TEXTS.deleteTitle,
            message: EXPENSE_TEXTS.deleteMessage(data.description, formatMoney(data.amountInCents)),
            confirmLabel: EXPENSE_TEXTS.deleteConfirm,
            cancelLabel: EXPENSE_TEXTS.deleteCancel,
            destructive: true,
        });
        if (!confirmed) {
            return;
        }
        this.removing.set(true);
        const outcome = await this.mutations.remove(data.id);
        this.removing.set(false);
        switch (outcome.kind) {
            case "removed":
                this.toasts.show({ variant: "success", message: EXPENSE_TEXTS.deleted });
                void this.router.navigate(["/gastos-grupo"], { replaceUrl: true });
                return;
            case "conflict":
                this.actionError.set(EXPENSE_TEXTS.deleteConflict);
                return;
            case "forbidden":
                this.actionError.set(EXPENSE_TEXTS.deleteForbidden);
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: EXPENSE_TEXTS.deleteGone });
                void this.router.navigate(["/gastos-grupo"], { replaceUrl: true });
                return;
            default:
                this.actionError.set(EXPENSE_TEXTS.deleteFailed);
        }
    }

    private date(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    private async fetch(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.expense.set(null);
        try {
            const expense = await firstValueFrom(this.api.get(this.expenseId));
            if (current === this.attempt) {
                this.expense.set(expense);
                this.directory.requestRosters([expense.groupId]);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }
}
