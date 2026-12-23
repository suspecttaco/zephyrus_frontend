import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { InvestmentStatusComponent } from "./loan-status.component";
import { formatRate, type Investment } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";
import { ReturnValueComponent } from "./return-value.component";

@Component({
    selector: "zx-investment-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, InvestmentStatusComponent, MoneyPipe, ReturnValueComponent, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <a
            class="-mx-gutter-sm flex min-h-11 flex-col gap-gutter-sm rounded-md px-gutter-sm py-gutter-md transition duration-state-change group-first/row:pt-0 group-last/row:pb-0 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="['/inversiones', investment().id]"
            data-testid="investment-link"
        >
            <span class="flex items-center justify-between gap-gutter-md">
                <h3
                    class="m-0 min-w-0 font-label text-title-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="investment-name"
                >
                    {{ investment().name }}
                </h3>
                <zx-investment-status class="shrink-0" [status]="investment().status" />
            </span>
            <span class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                <span class="flex min-w-0 flex-col gap-0.5">
                    <span class="font-label text-label-sm text-on-surface-variant">{{ texts.invested }}</span>
                    <span
                        class="font-mono text-title-md font-medium tabular-nums text-on-surface [overflow-wrap:anywhere]"
                        data-testid="investment-invested"
                        [zxValueFlash]="investment().investedInCents"
                        >{{ investment().investedInCents | zxMoney }}</span
                    >
                    @if (investment().expectedReturn !== null) {
                        <span
                            class="font-label text-label-sm text-on-surface-variant tabular-nums"
                            data-testid="investment-rate"
                            >{{ texts.expected(format(investment().expectedReturn ?? 0)) }}</span
                        >
                    }
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="investment-date">{{
                        investment().date | zxDate
                    }}</span>
                </span>
                <span class="flex min-w-0 flex-col gap-0.5">
                    <span class="font-label text-label-sm text-on-surface-variant">{{ texts.returns }}</span>
                    <zx-return-value [amount]="investment().totalReturnInCents" />
                </span>
            </span>
        </a>
    `,
})
export class InvestmentCardComponent {
    readonly investment = input.required<Investment>();

    protected readonly texts = LI_TEXTS.investments;

    protected format(rate: number): string {
        return formatRate(rate);
    }
}
