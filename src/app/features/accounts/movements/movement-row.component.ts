import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { BadgeComponent, DatePipe, formatMoney, MoneyPipe } from "@app/shared";
import {
    CATEGORY_LABELS,
    describeGlobalMovement,
    describeMovement,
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

const ACCESSIBLE: Record<MovementKind, (amount: string) => string> = {
    income: MOVEMENT_TEXTS.incomeOf,
    expense: MOVEMENT_TEXTS.expenseOf,
    "transfer-out": MOVEMENT_TEXTS.transferSentOf,
    "transfer-in": MOVEMENT_TEXTS.transferReceivedOf,
};

@Component({
    selector: "zx-movement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, MoneyPipe],
    host: {
        role: "listitem",
        class: "zx-item-in flex items-start gap-gutter-md py-gutter-md",
        "[style.--zx-index]": "index()",
    },
    template: `
        <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded transition-colors duration-state-change"
            [class]="iconClasses()"
            aria-hidden="true"
        >
            <span class="material-symbols-outlined text-title-md">{{ view().icon }}</span>
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
            <span class="font-title text-title-md text-on-surface break-words">{{ view().title }}</span>
            @if (badges().length > 0) {
                <span class="flex flex-wrap gap-gutter-xs">
                    @for (badge of badges(); track badge.text) {
                        <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                    }
                </span>
            }
            <span class="font-label text-label-md text-on-surface-variant">
                @if (view().subtitle; as subtitle) {
                    {{ subtitle }} ·
                }
                {{ movement().date | zxDate: "short" }}
            </span>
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
            badges.push({
                text: MOVEMENT_TEXTS.receivableTo(movement.receivable[0]?.contactName ?? ""),
                tone: "info",
                icon: "person",
            });
        } else if (movement.receivable.length > 1) {
            badges.push({
                text: MOVEMENT_TEXTS.receivableToMany(movement.receivable.length),
                tone: "info",
                icon: "group",
            });
        }
        if (movement.reimbursement) {
            badges.push({ text: MOVEMENT_TEXTS.reimbursement, tone: "success", icon: "payments" });
        }
        if (movement.cashLoan) {
            badges.push({ text: MOVEMENT_TEXTS.cashLoan, tone: "warning", icon: "request_quote" });
        }
        return [...badges, ...this.extraBadges()];
    });
}
