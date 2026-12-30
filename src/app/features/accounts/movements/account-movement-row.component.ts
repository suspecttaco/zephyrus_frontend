import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, formatMoney, modalLink, MoneyPipe } from "@app/shared";
import {
    describeGlobalMovement,
    describeMovement,
    movementDeletePolicy,
    movementEditPolicy,
    type GlobalMovement,
    type Movement,
    type MovementKind,
    type MovementTone,
} from "./movement-model";
import { injectPersonalCategories } from "@app/core/categories";
import { MOVEMENT_TEXTS } from "./movements-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const ICON_TONES: Record<MovementTone, string> = {
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
    neutral: "bg-surface-container text-on-surface-variant",
};

const AMOUNT_TONES: Record<MovementTone, string> = {
    success: "text-success",
    error: "text-error",
    neutral: "text-on-surface",
};

const ACCESSIBLE: Record<MovementKind, (amount: string) => string> = {
    income: MOVEMENT_TEXTS.incomeOf,
    expense: MOVEMENT_TEXTS.expenseOf,
    "transfer-out": MOVEMENT_TEXTS.transferSentOf,
    "transfer-in": MOVEMENT_TEXTS.transferReceivedOf,
};

interface RowChip {
    id: string;
    text: string;
    classes: string;
    icon: string | null;
    link: readonly string[] | null;
    label: string | null;
}

const IN_FAVOR_CHIP = "bg-success-container text-on-success-container";

const ACTION = `inline-flex items-center gap-gutter-xs font-label text-label-md ${FOCUS}`;
const CHIP = "items-center rounded-full px-gutter-sm py-0.5 font-label text-label-sm";

@Component({
    selector: "zx-account-movement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, RouterLink],
    host: {
        role: "listitem",
        class: "zx-item-in block transition-colors duration-state-change md:hover:bg-surface-container-low",
        "[style.--zx-index]": "index()",
    },
    template: `
        <article class="flex flex-col gap-gutter-xs p-gutter-md md:gap-gutter-sm md:px-gutter-lg md:py-gutter-md">
            <div class="flex items-start justify-between gap-gutter-sm md:gap-gutter-md">
                <div class="flex min-w-0 items-start md:gap-gutter-md">
                    <span
                        class="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full md:flex"
                        [class]="iconClasses()"
                        aria-hidden="true"
                    >
                        <span class="material-symbols-outlined text-[18px]">{{ view().icon }}</span>
                    </span>
                    <div class="min-w-0 md:flex md:flex-col md:gap-gutter-xs">
                        <div class="md:flex md:flex-wrap md:items-center md:gap-gutter-sm">
                            <h3 class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">
                                {{ view().title }}
                            </h3>
                            @for (item of chips(); track item.id) {
                                @if (item.link; as link) {
                                    <a
                                        class="hidden md:inline-flex md:gap-gutter-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [class]="chip + ' ' + item.classes"
                                        [routerLink]="link"
                                        [attr.aria-label]="item.label"
                                        [attr.data-testid]="item.id"
                                    >
                                        @if (item.icon; as icon) {
                                            <span class="material-symbols-outlined text-[13px]" aria-hidden="true">{{
                                                icon
                                            }}</span>
                                        }
                                        {{ item.text }}
                                    </a>
                                } @else {
                                    <span
                                        class="hidden md:inline-flex md:gap-gutter-xs"
                                        [class]="chip + ' ' + item.classes"
                                        [attr.data-testid]="item.id"
                                    >
                                        @if (item.icon; as icon) {
                                            <span class="material-symbols-outlined text-[13px]" aria-hidden="true">{{
                                                icon
                                            }}</span>
                                        }
                                        {{ item.text }}
                                    </span>
                                }
                            }
                        </div>
                        <span class="block font-body text-body-md text-on-surface-variant"
                            ><span class="md:hidden">{{ mobilePrefix() }}</span
                            >{{ subtitle() }}<span class="md:hidden">{{ mobileInfix() }}</span
                            >{{ movement().date | zxDate: "short" }}</span
                        >
                        @if (mobileChip(); as text) {
                            <span
                                class="mt-gutter-xs inline-flex md:hidden"
                                [class]="chip + ' ' + mobileChipTone()"
                                data-testid="debt-chip-compact"
                                >{{ text }}</span
                            >
                        }
                        @if (receivable().length > 1 && global()) {
                            <ul
                                class="m-0 mt-gutter-xs flex list-none flex-wrap gap-gutter-sm p-0 font-label text-label-md"
                                [attr.aria-label]="texts.viewReceivableMany"
                                data-testid="receivable-links"
                            >
                                @for (debt of receivable(); track debt.debtId) {
                                    <li>
                                        <a
                                            class="text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            [routerLink]="['/contactos/deudas', debt.debtId]"
                                            [attr.aria-label]="texts.viewReceivableOf(debt.contactName)"
                                            data-testid="receivable-link"
                                            >{{ debt.contactName }}</a
                                        >
                                    </li>
                                }
                            </ul>
                        }
                    </div>
                </div>
                <span
                    class="shrink-0 font-mono text-title-md tabular-nums whitespace-nowrap md:text-title-lg"
                    [class]="amountClasses()"
                >
                    <span class="sr-only">{{ accessibleAmount() }}</span>
                    <span aria-hidden="true">{{ view().sign }}{{ movement().amountInCents | zxMoney }}</span>
                </span>
            </div>
            @if (canWrite()) {
                <div
                    class="flex flex-col gap-gutter-xs md:pl-14"
                    [class.max-md:hidden]="!mobileActions() || (!editPolicy().canEdit && !canRegisterDebt())"
                >
                    <div
                        class="flex items-center gap-gutter-md md:flex-wrap"
                        role="group"
                        [attr.aria-label]="texts.rowActions"
                    >
                        @if (editPolicy().canEdit) {
                            <a
                                class="min-h-11 text-primary underline md:min-h-0 md:text-on-surface md:no-underline md:hover:text-primary"
                                [class]="action"
                                [routerLink]="editLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                [attr.aria-label]="texts.editLabel + ': ' + view().title"
                                data-testid="edit-movement"
                            >
                                <span class="hidden md:flex"
                                    ><span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                        >edit</span
                                    ></span
                                >
                                {{ texts.editAction }}
                            </a>
                        }
                        @if (canRegisterDebt()) {
                            <a
                                class="min-h-11 text-on-surface md:min-h-0 md:hover:text-primary"
                                [class]="action"
                                [routerLink]="registerDebtLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                [attr.aria-label]="texts.registerDebtLabel + ': ' + view().title"
                                data-testid="register-debt"
                            >
                                <span class="hidden md:flex"
                                    ><span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                        >receipt_long</span
                                    ></span
                                >
                                {{ texts.registerDebtAction }}
                            </a>
                        }
                        <button
                            type="button"
                            class="hidden disabled:cursor-not-allowed disabled:text-outline disabled:opacity-60 enabled:text-error enabled:hover:underline md:inline-flex"
                            [class]="action"
                            [disabled]="!deletePolicy().canDelete"
                            [attr.aria-label]="texts.deleteLabel + ': ' + view().title"
                            [attr.aria-describedby]="deleteReason() === null ? null : reasonId()"
                            data-testid="delete-movement"
                            (click)="removeRequested.emit(movement())"
                        >
                            <span class="flex"
                                ><span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                    >delete</span
                                ></span
                            >
                            {{ texts.deleteAction }}
                        </button>
                    </div>
                    @if (deleteReason(); as reason) {
                        <p
                            class="hidden font-label text-label-sm text-on-surface-variant md:block"
                            [id]="reasonId()"
                            data-testid="delete-reason"
                        >
                            {{ reason }}
                        </p>
                    }
                </div>
            }
        </article>
    `,
})
export class AccountMovementRowComponent {
    readonly movement = input.required<Movement | GlobalMovement>();
    readonly accountId = input("");
    readonly scope = input<"account" | "global">("account");
    readonly names = input<ReadonlyMap<string, string> | null>(null);
    readonly index = input(0);
    readonly canWrite = input(false);
    // El mockup móvil del ciclo de la tarjeta dibuja filas sin acciones.
    readonly mobileActions = input(true);
    // En el ciclo de una tarjeta el abono que llega por transferencia se pinta como ingreso.
    readonly incomingAsIncome = input(false);
    readonly removeRequested = output<Movement | GlobalMovement>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly action = ACTION;
    protected readonly chip = CHIP;
    protected readonly global = computed(() => this.scope() === "global");
    protected readonly receivable = computed(() => this.movement().receivable);
    private readonly described = computed(() => {
        const movement = this.movement();
        if (this.global() && "accountName" in movement) {
            const view = describeGlobalMovement(movement, this.categories.nameOf);
            return { view: { ...view, sign: view.kind === "transfer" ? "" : view.sign }, accessible: view.accessible };
        }
        const view = describeMovement(movement, this.accountId(), this.names(), this.categories.nameOf);
        const accessible = ACCESSIBLE[view.kind];
        return { view, accessible };
    });
    protected readonly view = computed(() => this.described().view);
    protected readonly iconClasses = computed(() => ICON_TONES[this.view().tone]);
    protected readonly amountClasses = computed(() => {
        const view = this.view();
        return AMOUNT_TONES[this.incomingAsIncome() && view.kind === "transfer-in" ? "success" : view.tone];
    });
    protected readonly editPolicy = computed(() => movementEditPolicy(this.movement()));
    protected readonly deletePolicy = computed(() => movementDeletePolicy(this.movement()));
    protected readonly deleteReason = computed(() => {
        const reason = this.deletePolicy().reason;
        return reason === null ? null : MOVEMENT_TEXTS.deleteBlocked[reason];
    });
    private readonly categories = injectPersonalCategories("row");
    protected readonly category = computed(() => this.categories.nameOf(this.movement().category));
    protected readonly debtText = computed(() => {
        const receivable = this.receivable();
        if (receivable.length === 0) {
            return null;
        }
        return receivable.length === 1
            ? MOVEMENT_TEXTS.receivableTo(receivable[0].contactName)
            : MOVEMENT_TEXTS.receivableToMany(receivable.length);
    });
    protected readonly chips = computed<RowChip[]>(() => {
        const movement = this.movement();
        const global = this.global();
        const chips: RowChip[] = [];
        const debt = this.debtText();
        if (debt !== null) {
            const [only] = movement.receivable;
            const link = global && movement.receivable.length === 1;
            chips.push({
                id: "debt-chip",
                text: debt,
                classes: IN_FAVOR_CHIP,
                icon: "person",
                link: link ? ["/contactos/deudas", only.debtId] : null,
                label: link ? MOVEMENT_TEXTS.viewReceivable(only.contactName) : null,
            });
        }
        if (global && movement.reimbursement) {
            chips.push({
                id: "reimbursement-chip",
                text: MOVEMENT_TEXTS.reimbursement,
                classes: IN_FAVOR_CHIP,
                icon: "payments",
                link: ["/contactos/deudas", movement.reimbursement.debtId],
                label: MOVEMENT_TEXTS.viewReimbursement,
            });
        }
        if (global && movement.cashLoan) {
            chips.push({
                id: "cash-loan-chip",
                text: MOVEMENT_TEXTS.cashLoan,
                classes: "bg-warning-container text-on-warning-container",
                icon: null,
                link: ["/contactos/deudas", movement.cashLoan.debtId],
                label: MOVEMENT_TEXTS.viewCashLoan,
            });
        }
        const category = this.category();
        if (category !== null) {
            chips.push({
                id: "category-chip",
                text: category,
                classes: "bg-surface-container text-on-surface-variant",
                icon: null,
                link: null,
                label: null,
            });
        }
        return chips;
    });
    // El móvil dibuja una sola insignia bajo la línea de cuenta: la de más peso.
    protected readonly mobileChip = computed(() => {
        if (!this.global()) {
            return this.debtText();
        }
        const movement = this.movement();
        if (movement.cashLoan) {
            return MOVEMENT_TEXTS.cashLoan;
        }
        return movement.reimbursement ? MOVEMENT_TEXTS.reimbursement : this.debtText();
    });
    // El préstamo en efectivo no es dinero a favor: conserva el color de la marca.
    protected readonly mobileChipTone = computed(() =>
        this.global() && this.movement().cashLoan ? "bg-primary-container text-on-primary-container" : IN_FAVOR_CHIP,
    );
    protected readonly mobilePrefix = computed(() => {
        const label = this.category();
        return this.global() || label === null ? "" : `${label} · `;
    });
    protected readonly mobileInfix = computed(() => {
        const label = this.category();
        return this.global() && label !== null ? `${label} · ` : "";
    });
    protected readonly subtitle = computed(() => {
        const text = this.view().subtitle;
        return text === null ? "" : `${text} · `;
    });
    protected readonly accessibleAmount = computed(() =>
        this.described().accessible(formatMoney(this.movement().amountInCents)),
    );
    // Los egresos de compras a meses no traen marcador: la acción se ofrece y el servidor decide.
    protected readonly canRegisterDebt = computed(() => {
        const movement = this.movement();
        return movement.type === "EXPENSE" && movement.cashLoan === null && movement.destinationAccountId === null;
    });
    protected readonly registerDebtLink = computed(() =>
        modalLink("deuda-personal", "nueva", {
            origen: "movimiento",
            movimiento: this.movement().id,
            cuenta: this.movement().accountId,
        }),
    );
    protected readonly reasonId = computed(() => `movement-reason-${this.movement().id}`);
    // La ruta del PUT lleva la cuenta dueña del movimiento, también al editarlo desde la cuenta destino de una transferencia.
    protected readonly editLink = computed(() =>
        modalLink("movimiento", this.movement().id, "editar", { cuenta: this.movement().accountId }),
    );
}
