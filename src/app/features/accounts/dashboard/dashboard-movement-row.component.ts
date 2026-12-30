import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { DatePipe, formatMoney, MoneyPipe } from "@app/shared";
import { describeGlobalMovement, type GlobalMovement, type MovementTone } from "../movements/movement-model";
import { injectPersonalCategories } from "@app/core/categories";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";

interface Chip {
    text: string;
    classes: string;
}

const NEUTRAL = "bg-surface-container text-on-surface";
const SUCCESS = "bg-success-container text-success";
const WARNING = "bg-warning-container text-warning";

const AMOUNT_TONES: Record<MovementTone, string> = {
    success: "text-success",
    error: "text-error",
    neutral: "text-on-surface",
};

@Component({
    selector: "zx-dashboard-movement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe],
    host: {
        role: "listitem",
        class: "zx-item-in flex items-start justify-between gap-gutter-sm py-gutter-sm md:items-center md:gap-4 md:py-3",
    },
    template: `
        <div class="flex min-w-0 flex-col">
            <span class="break-words font-title text-title-md text-on-surface md:text-sm md:font-medium">{{
                view().title
            }}</span>
            <span class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs md:mt-1 md:gap-1.5">
                <span class="font-body text-body-md text-on-surface-variant md:text-xs">
                    @if (view().subtitle; as subtitle) {
                        {{ subtitle }} ·
                    }
                    {{ movement().date | zxDate: "short" }}
                    @if (category(); as label) {
                        · {{ label }}
                    }
                </span>
                @for (chip of chips(); track chip.text) {
                    <span
                        class="inline-flex rounded-full px-gutter-sm py-0.5 font-label text-label-sm md:px-2 md:text-[11px] md:font-medium"
                        [class]="chip.classes"
                        >{{ chip.text }}</span
                    >
                }
            </span>
        </div>
        <span
            class="shrink-0 text-right font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm md:font-medium"
            [class]="amountClass()"
        >
            <span class="sr-only">{{ accessibleAmount() }}</span>
            <span aria-hidden="true">{{ sign() }}{{ movement().amountInCents | zxMoney }}</span>
        </span>
    `,
})
export class DashboardMovementRowComponent {
    readonly movement = input.required<GlobalMovement>();

    private readonly categories = injectPersonalCategories("row");
    protected readonly view = computed(() => describeGlobalMovement(this.movement(), this.categories.nameOf));
    protected readonly amountClass = computed(() => AMOUNT_TONES[this.view().tone]);
    protected readonly sign = computed(() => {
        const view = this.view();
        if (view.kind === "transfer") {
            return "";
        }
        return view.sign === "−" ? "-" : view.sign;
    });
    protected readonly accessibleAmount = computed(() =>
        this.view().accessible(formatMoney(this.movement().amountInCents)),
    );
    protected readonly category = computed(() => this.categories.nameOf(this.movement().category));
    protected readonly chips = computed((): Chip[] => {
        const movement = this.movement();
        const chips: Chip[] = [];
        if (movement.receivable.length === 1) {
            chips.push({ text: MOVEMENT_TEXTS.receivableTo(movement.receivable[0].contactName), classes: NEUTRAL });
        } else if (movement.receivable.length > 1) {
            chips.push({ text: MOVEMENT_TEXTS.receivableToMany(movement.receivable.length), classes: NEUTRAL });
        }
        if (movement.reimbursement) {
            chips.push({ text: MOVEMENT_TEXTS.reimbursement, classes: SUCCESS });
        }
        if (movement.cashLoan) {
            chips.push({ text: MOVEMENT_TEXTS.cashLoan, classes: `${WARNING} max-md:hidden` });
        }
        return chips;
    });
}
