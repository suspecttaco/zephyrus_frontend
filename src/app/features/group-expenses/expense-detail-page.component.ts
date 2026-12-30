import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { isUuid, MemberDirectory } from "@app/core/groups";
import { statusMeta } from "@app/core/household-debts";
import {
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    buttonClasses,
    ConfirmDialogService,
    ErrorStateComponent,
    formatDate,
    formatMoney,
    HeaderContext,
    modalLink,
    MoneyPipe,
    onModalOutcome,
    NOW,
    TIME_ZONE,
    ToastService,
    ValueFlashDirective,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { categoryIcon } from "@app/core/categories";
import { canManageExpense, categoryLabel, type Expense } from "./expense-model";
import { myShareOf } from "@app/core/group-expenses";
import { ExpenseMutations } from "./expense-mutations.service";
import { ExpensesApi } from "./expenses-api.service";
import { ExpensesSkeletonComponent } from "./expenses-skeleton.component";
import { EXPENSE_TEXTS } from "./expenses-texts";

const BACK_LINK =
    "inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ACTION =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60";
const ACTION_SECONDARY = `${ACTION} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
const ACTION_PRIMARY = `${ACTION} bg-primary-container text-on-primary-container hover:opacity-90`;
const ACTION_DESTRUCTIVE = `${ACTION} border border-error/40 bg-surface text-error hover:bg-error-container`;
const SECTION = "min-w-0 overflow-hidden rounded-lg border border-outline-variant bg-surface";
const SECTION_HEAD = "border-b border-outline-variant px-gutter-lg py-gutter-md";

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
        ErrorStateComponent,
        ExpensesSkeletonComponent,
        MoneyPipe,
        RouterLink,
        ValueFlashDirective,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div class="max-md:hidden">
                <a [class]="backClasses" routerLink="/gastos-grupo" data-testid="back-to-expenses">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.backToList }}</span>
                </a>
            </div>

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
                <section
                    class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl lg:flex-row lg:items-center lg:justify-between"
                    data-testid="expense-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs lg:flex-1">
                        <span
                            class="font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                            data-testid="expense-folio"
                            >{{ subtitle() }}</span
                        >
                        <h1
                            class="font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                        >
                            {{ data.description }}
                        </h1>
                    </div>
                    @if (canManage()) {
                        <div
                            class="flex min-w-0 flex-wrap items-center gap-gutter-sm lg:shrink-0"
                            role="group"
                            [attr.aria-label]="texts.actionsRegion"
                        >
                            <a
                                [class]="secondaryActionClasses"
                                [routerLink]="editLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="edit-expense"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                                <span>{{ texts.editAction }}</span>
                            </a>
                            <a
                                [class]="primaryActionClasses"
                                [routerLink]="debtLink"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="register-debt"
                            >
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                    >account_balance_wallet</span
                                >
                                <span>{{ texts.registerDebtAction }}</span>
                            </a>
                            <button
                                type="button"
                                [class]="destructiveActionClasses"
                                [disabled]="removing()"
                                [attr.aria-busy]="removing() ? 'true' : null"
                                data-testid="delete-expense"
                                (click)="confirmRemove(data)"
                            >
                                <span
                                    class="material-symbols-outlined text-[18px]"
                                    [class.animate-spin]="removing()"
                                    [class.motion-reduce:animate-none]="removing()"
                                    aria-hidden="true"
                                    >{{ removing() ? "progress_activity" : "delete" }}</span
                                >
                                <span>{{ removing() ? texts.deleting : texts.deleteAction }}</span>
                            </button>
                        </div>
                    }
                </section>
                @if (actionError(); as message) {
                    <zx-alert variant="error" data-testid="action-error">{{ message }}</zx-alert>
                }

                <section
                    class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:flex-row sm:items-center sm:justify-between"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.summaryRegion"
                >
                    <div class="flex min-w-0 items-center gap-gutter-md">
                        <span
                            class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                            aria-hidden="true"
                        >
                            <span class="material-symbols-outlined text-[24px]">{{ icon() }}</span>
                        </span>
                        <div class="flex min-w-0 flex-col gap-0.5">
                            <span
                                class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="expense-category"
                                >{{ categoryName() }}</span
                            >
                            <span
                                class="font-mono text-headline-md font-medium tabular-nums text-on-surface"
                                data-testid="expense-amount"
                                >{{ data.amountInCents | zxMoney }}</span
                            >
                        </div>
                    </div>
                    <div class="flex min-w-0 flex-wrap items-center gap-gutter-lg sm:text-right">
                        <div class="flex min-w-0 flex-col gap-0.5">
                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                texts.paidByLabel
                            }}</span>
                            <span
                                class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                data-testid="payer"
                                >{{ payerName() }}</span
                            >
                        </div>
                        <div class="flex min-w-0 flex-col gap-0.5">
                            <span class="font-label text-label-sm text-on-surface-variant">{{
                                texts.yourShareLabel
                            }}</span>
                            <span class="font-label text-label-lg text-on-surface" data-testid="my-share">
                                @if (share() !== null) {
                                    <span
                                        class="font-mono text-title-md font-medium tabular-nums text-primary"
                                        [zxValueFlash]="share()"
                                        >{{ share() | zxMoney }}</span
                                    >
                                } @else {
                                    {{ texts.notParticipatingHere }}
                                }
                            </span>
                        </div>
                    </div>
                </section>

                <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-2">
                    <section
                        [class]="sectionClasses + ' zx-item-in'"
                        style="--zx-index: 2"
                        [attr.aria-label]="texts.participationsRegion"
                    >
                        <div [class]="sectionHead">
                            <h2 class="font-headline text-title-lg text-on-surface">
                                {{ texts.participationsTitle }}
                            </h2>
                        </div>
                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                            @for (row of rows(); track row.id; let index = $index) {
                                <li
                                    class="zx-item-in flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md"
                                    [style.--zx-index]="index"
                                    data-testid="participation-row"
                                >
                                    <div class="flex min-w-0 items-center gap-gutter-sm">
                                        <zx-avatar
                                            size="md"
                                            [name]="row.name"
                                            [tone]="row.mine ? 'container' : 'muted'"
                                        />
                                        <span
                                            class="min-w-0 font-body text-body-md text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="participation-name"
                                            >{{ row.label }}</span
                                        >
                                    </div>
                                    <span class="shrink-0 font-mono text-body-md tabular-nums text-on-surface">{{
                                        row.amountInCents | zxMoney
                                    }}</span>
                                </li>
                            }
                        </ul>
                        <div
                            class="flex items-center justify-between border-t border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md"
                            data-testid="participations-total"
                        >
                            <span class="font-label text-label-lg text-on-surface">{{ texts.total }}</span>
                            <span class="font-mono text-title-md font-medium tabular-nums text-on-surface">{{
                                partsTotal() | zxMoney
                            }}</span>
                        </div>
                    </section>

                    @if (debtRows().length > 0) {
                        <section
                            [class]="sectionClasses + ' zx-item-in'"
                            style="--zx-index: 3"
                            [attr.aria-label]="texts.debtsRegion"
                            data-testid="expense-debts"
                        >
                            <div [class]="sectionHead">
                                <h2 class="font-headline text-title-lg text-on-surface">{{ texts.debtsTitle }}</h2>
                            </div>
                            <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                                @for (row of debtRows(); track row.id; let index = $index) {
                                    <li class="zx-item-in" [style.--zx-index]="index">
                                        <a
                                            class="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                                            [routerLink]="['/deudas', row.id]"
                                            data-testid="expense-debt-link"
                                        >
                                            <div class="flex min-w-0 items-center gap-gutter-sm">
                                                <zx-avatar size="md" [name]="row.name" tone="muted" />
                                                <div class="flex min-w-0 flex-col gap-0.5">
                                                    <span
                                                        class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                                        >{{ row.name }}</span
                                                    >
                                                    <span
                                                        class="font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                                                        >{{ row.amountInCents | zxMoney }}</span
                                                    >
                                                </div>
                                            </div>
                                            <zx-badge class="shrink-0" [tone]="row.meta.tone" [icon]="row.meta.icon">{{
                                                row.meta.label
                                            }}</zx-badge>
                                        </a>
                                    </li>
                                }
                            </ul>
                        </section>
                    }
                </div>
            } @else {
                <zx-expenses-skeleton kind="detail" />
            }
        </div>
    `,
})
export class ExpenseDetailPageComponent {
    private readonly api = inject(ExpensesApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(ExpenseMutations);
    private readonly dialog = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly router = inject(Router);
    private readonly headerContext = inject(HeaderContext);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly expenseId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private attempt = 0;

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly secondaryActionClasses = ACTION_SECONDARY;
    protected readonly primaryActionClasses = ACTION_PRIMARY;
    protected readonly destructiveActionClasses = ACTION_DESTRUCTIVE;
    protected readonly sectionClasses = SECTION;
    protected readonly sectionHead = SECTION_HEAD;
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
        return data === null ? "" : (categoryLabel(data) ?? "");
    });
    protected readonly icon = computed(() => categoryIcon(this.expense()?.categoryId));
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
    protected readonly rows = computed(() => {
        const data = this.expense();
        return (data?.participations ?? []).map((part) => {
            const name = this.directory.nameOf(part.userId);
            const paid = part.userId === data?.paidBy;
            const mine = part.userId === this.myId();
            return {
                id: part.id,
                name,
                label: `${name}${paid ? ` ${this.texts.paidTag}` : ""}${mine ? ` ${this.texts.youTag}` : ""}`,
                mine,
                amountInCents: part.amountInCents,
            };
        });
    });
    protected readonly debtRows = computed(() =>
        (this.expense()?.debts ?? []).map((debt) => ({
            id: debt.id,
            name: debt.debtorUserId === this.myId() ? this.texts.you : this.directory.nameOf(debt.debtorUserId),
            amountInCents: debt.amountInCents,
            meta: statusMeta(debt.status),
        })),
    );
    protected readonly editLink = modalLink("gasto-grupo", this.expenseId, "editar");
    protected readonly debtLink = modalLink("deuda-hogar", "nueva", { gasto: this.expenseId });
    protected readonly partsTotal = computed(() =>
        (this.expense()?.participations ?? []).reduce((sum, part) => sum + part.amountInCents, 0),
    );

    constructor() {
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: EXPENSE_TEXTS.detailShellTitle,
                    backLabel: EXPENSE_TEXTS.backToList,
                    backLink: "/gastos-grupo",
                }),
            );
        });
        onModalOutcome(["expense-saved"], (event) => {
            if (event.id === this.expenseId && !this.gone()) {
                void this.fetch(true);
            }
        });
        onModalOutcome(["household-debt-saved"], () => {
            if (!this.gone()) {
                void this.fetch(true);
            }
        });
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
            case "limited":
                this.actionError.set(describeApiError(outcome.error));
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

    private async fetch(silent = false): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        if (!silent) {
            this.expense.set(null);
        }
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
