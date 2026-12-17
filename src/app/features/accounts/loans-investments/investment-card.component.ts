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
            class="flex min-h-11 flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="['/inversiones', investment().id]"
            data-testid="investment-link"
        >
            <span class="flex flex-wrap items-start justify-between gap-gutter-sm">
                <h2
                    class="m-0 min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="investment-name"
                >
                    {{ investment().name }}
                </h2>
                <zx-investment-status [status]="investment().status" />
            </span>
            <span class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-2">
                <span class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.invested }}</span>
                    <span
                        class="font-mono text-mono-md tabular-nums text-on-surface"
                        data-testid="investment-invested"
                        [zxValueFlash]="investment().investedInCents"
                        >{{ investment().investedInCents | zxMoney }}</span
                    >
                </span>
                <span class="flex flex-col gap-gutter-xs">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.returns }}</span>
                    <zx-return-value [amount]="investment().totalReturnInCents" />
                </span>
            </span>
            @if (investment().expectedReturn; as rate) {
                <span class="font-label text-label-md text-on-surface-variant" data-testid="investment-rate">{{
                    texts.expected(format(rate))
                }}</span>
            } @else if (investment().expectedReturn === 0) {
                <span class="font-label text-label-md text-on-surface-variant" data-testid="investment-rate">{{
                    texts.expected(format(0))
                }}</span>
            }
            <span class="font-label text-label-md text-on-surface-variant" data-testid="investment-date">{{
                investment().date | zxDate
            }}</span>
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
