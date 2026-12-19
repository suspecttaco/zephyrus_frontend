import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BadgeComponent, DatePipe, formatMoney, MoneyPipe } from "@app/shared";
import {
    CATEGORY_LABELS,
    describeGlobalMovement,
    describeMovement,
    movementDeletePolicy,
    movementEditPolicy,
    type GlobalMovement,
    type Movement,
    type MovementKind,
    type MovementTone,
} from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

export interface RowBadge {
    text: string;
    tone: "neutral" | "info" | "warning" | "success";
    icon?: string;
    link?: readonly string[];
    linkLabel?: string;
}

const ICON_TONES: Record<MovementTone, string> = {
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
    neutral: "bg-surface-container text-on-surface",
};

const AMOUNT_TONES: Record<MovementTone, string> = {
    success: "text-success",
    error: "text-error",
    neutral: "text-on-surface",
};

const ACTION =
    "inline-flex min-h-11 items-center gap-gutter-xs rounded px-gutter-sm font-label text-label-lg text-on-surface-variant " +
    "transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none " +
    "focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent";

const ACCESSIBLE: Record<MovementKind, (amount: string) => string> = {
    income: MOVEMENT_TEXTS.incomeOf,
    expense: MOVEMENT_TEXTS.expenseOf,
    "transfer-out": MOVEMENT_TEXTS.transferSentOf,
    "transfer-in": MOVEMENT_TEXTS.transferReceivedOf,
};

@Component({
    selector: "zx-movement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, MoneyPipe, RouterLink],
    host: {
        role: "listitem",
        class: "zx-item-in flex items-start",
        "[class.zx-up]": "compact()",
        "[class.gap-gutter-md]": "!compact()",
        "[class.py-gutter-md]": "!compact()",
        "[class.gap-gutter-sm]": "compact()",
        "[class.py-gutter-xs]": "compact()",
        "[style.--zx-index]": "index()",
    },
    template: `
        <span
            class="flex shrink-0 items-center justify-center rounded transition-colors duration-state-change"
            [class]="iconClasses() + (compact() ? ' h-8 w-8' : ' h-10 w-10')"
            aria-hidden="true"
        >
            <span class="material-symbols-outlined text-title-md">{{ view().icon }}</span>
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
            <span class="font-title text-title-md text-on-surface break-words">{{ view().title }}</span>
            @if (badges().length > 0) {
                <span class="flex flex-wrap gap-gutter-xs">
                    @for (badge of badges(); track badge.text) {
                        @if (badge.link; as link) {
                            <a
                                class="inline-flex min-h-11 items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="link"
                                [attr.aria-label]="badge.linkLabel"
                                data-testid="debt-badge-link"
                            >
                                <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                            </a>
                        } @else {
                            <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                        }
                    }
                </span>
            }
            @if (movement().receivable.length > 1) {
                <ul
                    class="m-0 flex list-none flex-wrap gap-gutter-xs p-0"
                    [attr.aria-label]="texts.viewReceivableMany"
                    data-testid="receivable-links"
                >
                    @for (debt of movement().receivable; track debt.debtId) {
                        <li>
                            <a
                                class="inline-flex min-h-11 items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="['/personas/deudas', debt.debtId]"
                                [attr.aria-label]="texts.viewReceivableOf(debt.contactName)"
                                data-testid="receivable-link"
                                >{{ debt.contactName }}</a
                            >
                        </li>
                    }
                </ul>
            }
            <span class="font-label text-label-md text-on-surface-variant">
                @if (view().subtitle; as subtitle) {
                    {{ subtitle }} ·
                }
                {{ movement().date | zxDate: "short" }}
            </span>
            @if (canWrite()) {
                <div
                    class="flex flex-wrap items-center gap-gutter-xs"
                    role="group"
                    [attr.aria-label]="texts.rowActions"
                >
                    @if (editPolicy().canEdit) {
                        <a
                            [class]="actionClasses + ' hover:text-on-surface'"
                            [routerLink]="editPath()"
                            [queryParams]="editParams()"
                            [state]="editState()"
                            [attr.aria-label]="texts.editLabel + ': ' + view().title"
                            data-testid="edit-movement"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                            {{ texts.editAction }}
                        </a>
                    }
                    @if (canRegisterDebt()) {
                        <a
                            [class]="actionClasses + ' hover:text-on-surface'"
                            routerLink="/personas/deudas/nueva"
                            [queryParams]="registerDebtParams()"
                            [attr.aria-label]="texts.registerDebtLabel + ': ' + view().title"
                            data-testid="register-debt"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                >request_quote</span
                            >
                            {{ texts.registerDebtAction }}
                        </a>
                    }
                    <button
                        type="button"
                        [class]="actionClasses + ' enabled:hover:text-error'"
                        [disabled]="!deletePolicy().canDelete"
                        [attr.aria-label]="texts.deleteLabel + ': ' + view().title"
                        [attr.aria-describedby]="deleteReason() === null ? null : reasonId()"
                        data-testid="delete-movement"
                        (click)="removeRequested.emit(movement())"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                        {{ texts.deleteAction }}
                    </button>
                </div>
                @if (deleteReason(); as reason) {
                    <span
                        class="font-label text-label-md text-on-surface-variant"
                        [id]="reasonId()"
                        data-testid="delete-reason"
                        >{{ reason }}</span
                    >
                }
            }
        </div>
        <span class="shrink-0 text-right font-mono text-mono-md tabular-nums" [class]="amountClasses()">
            <span class="sr-only">{{ accessibleAmount() }}</span>
            <span aria-hidden="true">{{ sign() }}{{ movement().amountInCents | zxMoney }}</span>
        </span>
    `,
})
export class MovementRowComponent {
    readonly movement = input.required<Movement | GlobalMovement>();
    readonly accountId = input("");
    readonly scope = input<"account" | "global">("account");
    readonly names = input<ReadonlyMap<string, string> | null>(null);
    readonly index = input(0);
    readonly extraBadges = input<readonly RowBadge[]>([]);
    readonly canWrite = input(false);
    readonly density = input<"default" | "compact">("default");
    readonly editQuery = input<Readonly<Record<string, string>>>({});
    readonly removeRequested = output<Movement | GlobalMovement>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly actionClasses = ACTION;
    protected readonly compact = computed(() => this.density() === "compact");
    protected readonly editPolicy = computed(() => movementEditPolicy(this.movement()));
    protected readonly deletePolicy = computed(() => movementDeletePolicy(this.movement()));
    protected readonly deleteReason = computed(() => {
        const reason = this.deletePolicy().reason;
        return reason === null ? null : MOVEMENT_TEXTS.deleteBlocked[reason];
    });
    // Los egresos de compras a meses no traen marcador: la acción se ofrece y el servidor decide.
    protected readonly canRegisterDebt = computed(() => {
        const movement = this.movement();
        return movement.type === "EXPENSE" && movement.cashLoan === null && movement.destinationAccountId === null;
    });
    protected readonly registerDebtParams = computed(() => ({
        origen: "movimiento",
        movimiento: this.movement().id,
        cuenta: this.movement().accountId,
    }));
    protected readonly reasonId = computed(() => `movement-reason-${this.movement().id}`);
    protected readonly editPath = computed(() => ["/movimientos", this.movement().id, "editar"]);
    // La ruta del PUT lleva la cuenta dueña del movimiento, también al editarlo desde la cuenta destino de una transferencia.
    protected readonly editParams = computed(() => ({ cuenta: this.movement().accountId, ...this.editQuery() }));
    protected readonly editState = computed(() => ({ movement: this.movement() }));

    private readonly described = computed(() => {
        const movement = this.movement();
        if (this.scope() === "global" && "accountName" in movement) {
            const view = describeGlobalMovement(movement);
            return { view, accessible: view.accessible, signed: view.kind !== "transfer" };
        }
        const view = describeMovement(movement, this.accountId(), this.names());
        return { view, accessible: ACCESSIBLE[view.kind], signed: true };
    });
    protected readonly view = computed(() => this.described().view);
    protected readonly iconClasses = computed(() => ICON_TONES[this.view().tone]);
    protected readonly amountClasses = computed(() => AMOUNT_TONES[this.view().tone]);
    protected readonly sign = computed(() => (this.described().signed ? this.view().sign : ""));
    protected readonly accessibleAmount = computed(() =>
        this.described().accessible(formatMoney(this.movement().amountInCents)),
    );
    protected readonly badges = computed(() => {
        const movement = this.movement();
        const badges: RowBadge[] = [];
        if (movement.category) {
            badges.push({ text: CATEGORY_LABELS[movement.category], tone: "neutral" });
        }
        if (movement.receivable.length === 1) {
            const [only] = movement.receivable;
            badges.push({
                text: MOVEMENT_TEXTS.receivableTo(only.contactName),
                tone: "info",
                icon: "person",
                link: ["/personas/deudas", only.debtId],
                linkLabel: MOVEMENT_TEXTS.viewReceivable(only.contactName),
            });
        } else if (movement.receivable.length > 1) {
            badges.push({
                text: MOVEMENT_TEXTS.receivableToMany(movement.receivable.length),
                tone: "info",
                icon: "group",
            });
        }
        if (movement.reimbursement) {
            badges.push({
                text: MOVEMENT_TEXTS.reimbursement,
                tone: "success",
                icon: "payments",
                link: ["/personas/deudas", movement.reimbursement.debtId],
                linkLabel: MOVEMENT_TEXTS.viewReimbursement,
            });
        }
        if (movement.cashLoan) {
            badges.push({
                text: MOVEMENT_TEXTS.cashLoan,
                tone: "warning",
                icon: "request_quote",
                link: ["/personas/deudas", movement.cashLoan.debtId],
                linkLabel: MOVEMENT_TEXTS.viewCashLoan,
            });
        }
        return [...badges, ...this.extraBadges()];
    });
}
