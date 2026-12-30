import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    model,
    output,
    viewChildren,
    type AnimationCallbackEvent,
} from "@angular/core";
import { statusMeta } from "@app/core/household-debts";
import { AlertComponent, buttonClasses, formatMoney, leavePane, MoneyFieldComponent, centsToInput } from "@app/shared";
import { debtFloor, debtProblem, type DebtTexts, type EditedDebt } from "./installment-edit-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

@Component({
    selector: "zx-installment-edit-debts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, MoneyFieldComponent],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <h3 class="font-label text-label-lg text-on-surface">{{ texts.debtsTitle }}</h3>
        @if (floor(); as limit) {
            <zx-alert variant="error">
                <span class="flex flex-col gap-gutter-xs">
                    <span>{{ texts.debtFloor(money(limit.minimumInCents)) }}</span>
                    @for (item of limit.blocking; track item.debt.debtId) {
                        <span data-testid="blocking-debt">{{
                            texts.blockingDebt(
                                name(item.debt),
                                item.debt.concept,
                                money(item.amountInCents),
                                item.debt.status !== "ACTIVE"
                            )
                        }}</span>
                    }
                    @if (limit.cancellable) {
                        <span>{{ texts.cancelFromContacts }}</span>
                    }
                </span>
            </zx-alert>
        } @else if (excessInCents() > 0) {
            <zx-alert variant="error">{{ texts.debtExcess(money(excessInCents())) }}</zx-alert>
        }
        <ul class="m-0 flex list-none flex-col gap-gutter-xs p-0" [attr.aria-label]="texts.debtsTitle">
            @for (debt of debts(); track debt.debtId) {
                <li
                    class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    data-testid="edit-debt"
                >
                    <span class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                        >{{ name(debt) }} · {{ debt.concept }}</span
                    >
                    <span class="font-body text-body-md tabular-nums text-on-surface-variant">{{
                        texts.debtFigures(money(debt.fromInCents), money(debt.collectedInCents), status(debt))
                    }}</span>
                </li>
            }
        </ul>
        @if (adjustable()) {
            <button
                type="button"
                [class]="toggleClasses"
                data-testid="adjust-debts"
                [attr.aria-expanded]="open() ? 'true' : 'false'"
                aria-controls="zx-installment-debt-fields"
                (click)="open.set(!open())"
            >
                {{ texts.adjustDebts }}
            </button>
            <div class="grid empty:hidden">
                @if (open()) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <div id="zx-installment-debt-fields" class="flex flex-col gap-gutter-sm p-gutter-xs">
                                @for (row of rows(); track row.debt.debtId) {
                                    <zx-money-field
                                        [attr.data-debt]="row.debt.debtId"
                                        [label]="texts.debtAmount(name(row.debt), row.debt.concept)"
                                        [value]="row.value"
                                        [hint]="row.hint"
                                        [errors]="row.errors"
                                        [invalid]="row.errors.length > 0"
                                        [touched]="true"
                                        (valueChange)="amountChange.emit({ id: row.debt.debtId, value: $event })"
                                    />
                                }
                            </div>
                        </div>
                    </div>
                }
            </div>
        }
    `,
})
export class InstallmentEditDebtsComponent {
    readonly debts = input.required<readonly EditedDebt[]>();
    readonly names = input.required<DebtTexts>();
    readonly values = input.required<DebtTexts>();
    readonly serverErrors = input<DebtTexts>({});
    readonly totalInCents = input.required<number>();
    readonly excessInCents = input.required<number>();
    readonly open = model(false);
    readonly amountChange = output<{ id: string; value: string }>();

    private readonly fields = viewChildren(MoneyFieldComponent);

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly toggleClasses = `${buttonClasses("secondary")} self-start rounded-full!`;
    protected readonly floor = computed(() => debtFloor(this.debts(), this.totalInCents()));
    private readonly active = computed(() => this.debts().filter((debt) => debt.status === "ACTIVE"));
    // Bajo el mínimo posible ningún importe resuelve: no se ofrecen campos.
    protected readonly adjustable = computed(() => this.floor() === null && this.active().length > 0);
    protected readonly rows = computed(() =>
        this.active().map((debt) => {
            const typed = this.values()[debt.debtId];
            const problem = typed === undefined ? null : debtProblem(typed, debt);
            const message =
                problem === "invalid"
                    ? INSTALLMENT_TEXTS.amountInvalid
                    : problem === "below"
                      ? INSTALLMENT_TEXTS.debtBelowCollected(formatMoney(debt.collectedInCents))
                      : this.serverErrors()[debt.debtId];
            const value = typed ?? centsToInput(debt.fromInCents);
            const settles =
                message === undefined &&
                debt.collectedInCents > 0 &&
                typed !== undefined &&
                debtProblem(typed, { collectedInCents: debt.collectedInCents + 1 }) === "below";
            return {
                debt,
                value,
                hint: settles ? INSTALLMENT_TEXTS.debtWillSettle : undefined,
                errors: message === undefined ? [] : [{ kind: "debt", message }],
            };
        }),
    );

    focusInvalid(): boolean {
        const index = this.rows().findIndex((row) => row.errors.length > 0);
        if (index < 0) {
            return false;
        }
        this.fields().at(index)?.focus();
        return true;
    }

    protected name(debt: EditedDebt): string {
        return this.names()[debt.contactId] ?? INSTALLMENT_TEXTS.contactFallback;
    }

    protected status(debt: EditedDebt): string {
        return statusMeta(debt.status).label;
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
