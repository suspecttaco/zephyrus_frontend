import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    isSettlementLine,
    labelOf,
    lineSentence,
    ORIGIN_ICONS,
    statusBadge,
    TYPE_LABELS,
    type MyShareLine,
} from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { BadgeComponent, DatePipe, formatMoney, ValueFlashDirective } from "@app/shared";
import { BALANCE_TEXTS } from "./balances-texts";

const ROW =
    "flex flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md lg:flex-row lg:items-center lg:justify-between";
const LINK =
    "transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-my-share-line-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, NgTemplateOutlet, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (isExpense()) {
            <a [class]="linkClasses" [routerLink]="['/gastos-grupo', line().refId]">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else if (isDebt()) {
            <a [class]="linkClasses" [routerLink]="['/deudas', line().refId]" data-testid="debt-line-link">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else if (isLoan()) {
            <a [class]="linkClasses" [routerLink]="['/prestamos', line().refId]" data-testid="loan-line-link">
                <ng-container [ngTemplateOutlet]="content" />
            </a>
        } @else {
            <div [class]="rowClasses">
                <ng-container [ngTemplateOutlet]="content" />
            </div>
        }

        <ng-template #content>
            <span class="flex min-w-0 items-start gap-gutter-md">
                <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-title-md">{{ icon() }}</span>
                </span>
                <span class="flex min-w-0 flex-col gap-gutter-xs">
                    <span
                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="line-description"
                        >{{ description() }}</span
                    >
                    <span class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]">
                        {{ typeLabel() }} · {{ line().date | zxDate: "short" }}
                        @if (line().shoppingListName; as list) {
                            · {{ texts.listName(list) }}
                        }
                    </span>
                    @if (badge(); as status) {
                        <zx-badge [tone]="status.tone" data-testid="line-status">{{ status.label }}</zx-badge>
                    }
                </span>
            </span>
            <span class="flex flex-col gap-gutter-xs pl-[3.25rem] lg:shrink-0 lg:items-end lg:pl-0 lg:text-right">
                <span
                    class="font-mono text-mono-md tabular-nums"
                    [class]="amountClass()"
                    data-testid="line-amount"
                    [zxValueFlash]="amountText()"
                    >{{ amountText() }}</span
                >
                <span
                    class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                    data-testid="line-sentence"
                    >{{ sentence().text }}</span
                >
            </span>
        </ng-template>
    `,
})
export class MyShareLineRowComponent {
    private readonly directory = inject(MemberDirectory);

    readonly line = input.required<MyShareLine>();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly rowClasses = ROW;
    protected readonly linkClasses = `${ROW} ${LINK}`;
    protected readonly isExpense = computed(() => this.line().type === "expense");
    protected readonly isLoan = computed(() => this.line().type === "loan");
    protected readonly isDebt = computed(() => this.line().type === "household_debt");
    protected readonly icon = computed(() => labelOf(ORIGIN_ICONS, this.line().origin, "sell"));
    protected readonly typeLabel = computed(() => labelOf(TYPE_LABELS, this.line().type));
    protected readonly description = computed(() => {
        const line = this.line();
        if (isSettlementLine(line)) {
            return this.texts.settlementDescription;
        }
        return line.description === "" ? this.typeLabel() : line.description;
    });
    protected readonly sentence = computed(() =>
        lineSentence(this.line(), this.directory.nameOf(this.line().counterpartyUserId)),
    );
    protected readonly amountText = computed(() => {
        const { amountInCents } = this.line();
        const { sign } = this.sentence();
        if (sign === "") {
            return formatMoney(amountInCents);
        }
        return formatMoney(sign === "+" ? amountInCents : -amountInCents, { sign: "always" });
    });
    protected readonly amountClass = computed(() => {
        const { tone } = this.sentence();
        if (tone === "neutral") {
            return "text-on-surface";
        }
        return tone === "credit" ? "text-success" : "text-error";
    });
    protected readonly badge = computed(() => {
        const { status } = this.line();
        return status === null ? null : statusBadge(status);
    });
}
