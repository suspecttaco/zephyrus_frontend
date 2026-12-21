import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, formatMoney, MoneyPipe } from "@app/shared";
import {
    CATEGORY_LABELS,
    describeMovement,
    movementDeletePolicy,
    movementEditPolicy,
    type Movement,
    type MovementKind,
    type MovementTone,
} from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const ICON_TONES: Record<MovementTone, string> = {
    success: "bg-primary-container text-on-primary-container",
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
                            @if (debtChip(); as text) {
                                <span
                                    class="hidden bg-primary-container text-on-primary-container md:inline-flex md:gap-gutter-xs"
                                    [class]="chip"
                                    data-testid="debt-chip"
                                >
                                    <span class="material-symbols-outlined text-[13px]" aria-hidden="true">person</span>
                                    {{ text }}
                                </span>
                            }
                            @if (category(); as label) {
                                <span
                                    class="hidden bg-surface-container text-on-surface-variant md:inline-flex"
                                    [class]="chip"
                                    data-testid="category-chip"
                                    >{{ label }}</span
                                >
                            }
                        </div>
                        <span class="block font-body text-body-md text-on-surface-variant"
                            ><span class="md:hidden">{{ mobilePrefix() }}</span
                            >{{ subtitle() }}{{ movement().date | zxDate: "short" }}</span
                        >
                        @if (debtChip(); as text) {
                            <span
                                class="mt-gutter-xs inline-flex bg-primary-container text-on-primary-container md:hidden"
                                [class]="chip"
                                data-testid="debt-chip-compact"
                                >{{ text }}</span
                            >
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
                                [routerLink]="editPath()"
                                [queryParams]="editParams()"
                                [state]="editState()"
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
                                routerLink="/personas/deudas/nueva"
                                [queryParams]="registerDebtParams()"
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
    readonly movement = input.required<Movement>();
    readonly accountId = input.required<string>();
    readonly names = input<ReadonlyMap<string, string> | null>(null);
    readonly index = input(0);
    readonly canWrite = input(false);
    // El mockup móvil del ciclo de la tarjeta dibuja filas sin acciones.
    readonly mobileActions = input(true);
    // En el ciclo de una tarjeta el abono que llega por transferencia se pinta como ingreso.
    readonly incomingAsIncome = input(false);
    readonly removeRequested = output<Movement>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly action = ACTION;
    protected readonly chip = CHIP;
    protected readonly view = computed(() => describeMovement(this.movement(), this.accountId(), this.names()));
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
    protected readonly category = computed(() => {
        const value = this.movement().category;
        return value === null ? null : CATEGORY_LABELS[value];
    });
    protected readonly debtChip = computed(() => {
        const { receivable } = this.movement();
        if (receivable.length === 0) {
            return null;
        }
        return receivable.length === 1
            ? MOVEMENT_TEXTS.receivableTo(receivable[0].contactName)
            : MOVEMENT_TEXTS.receivableToMany(receivable.length);
    });
    protected readonly mobilePrefix = computed(() => {
        const label = this.category();
        return label === null ? "" : `${label} · `;
    });
    protected readonly subtitle = computed(() => {
        const text = this.view().subtitle;
        return text === null ? "" : `${text} · `;
    });
    protected readonly accessibleAmount = computed(() =>
        ACCESSIBLE[this.view().kind](formatMoney(this.movement().amountInCents)),
    );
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
    protected readonly editParams = computed(() => ({ cuenta: this.movement().accountId }));
    protected readonly editState = computed(() => ({ movement: this.movement() }));
}
