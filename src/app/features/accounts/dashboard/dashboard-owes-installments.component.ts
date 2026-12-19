import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    DatePipe,
    DisclosureComponent,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import type { InstallmentsView } from "./owes-month";

@Component({
    selector: "zx-dashboard-owes-installments",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, DisclosureComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm"
            aria-labelledby="dash-owes-installments-title"
            data-testid="owes-installments"
        >
            <div class="flex items-baseline justify-between gap-gutter-sm">
                <h3 id="dash-owes-installments-title" class="font-label text-label-lg text-on-surface-variant">
                    {{ texts.installmentsTitle }}
                </h3>
                <span
                    class="w-fit rounded-sm font-mono text-mono-md tabular-nums"
                    [zxValueFlash]="view().totalInCents"
                    zxValueFlashKey="owes:installments"
                    data-testid="installments-total"
                    >{{ totalText() }}</span
                >
            </div>
            <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="installments-summary">
                {{ texts.installmentsCount(view().count) }} · {{ texts.installmentsNotIncluded }}
            </p>
            @if (!view().coverage.complete) {
                <p class="m-0 font-label text-label-md text-on-warning-container" data-testid="installments-coverage">
                    {{ coverageText() }}
                </p>
            }
            <zx-disclosure [label]="texts.installmentsDetail">
                <div class="flex flex-col gap-gutter-sm">
                    @for (group of view().byCard; track group.accountId) {
                        <div class="flex flex-col gap-gutter-xs" data-testid="installments-card">
                            <div class="flex items-baseline justify-between gap-gutter-sm">
                                @if (group.accountId; as card) {
                                    <a
                                        class="inline-flex min-h-11 items-center rounded font-title text-title-md text-primary break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [routerLink]="['/cortes', card]"
                                        >{{ group.accountName }}</a
                                    >
                                } @else {
                                    <span class="font-title text-title-md text-on-surface">{{
                                        group.accountName
                                    }}</span>
                                }
                                <span class="font-mono text-mono-md tabular-nums">{{
                                    group.subtotalInCents | zxMoney
                                }}</span>
                            </div>
                            <ul role="list" class="m-0 flex list-none flex-col gap-gutter-xs p-0">
                                @for (line of group.lines; track line.purchaseId + line.dueDate) {
                                    <li
                                        class="flex items-start justify-between gap-gutter-sm font-label text-label-md text-on-surface-variant"
                                        data-testid="installment-line"
                                    >
                                        <span class="min-w-0 break-words">
                                            {{ line.description }}
                                            @if (line.number !== null && line.total !== null) {
                                                · {{ texts.installmentNumber(line.number, line.total) }}
                                            }
                                            · {{ line.dueDate | zxDate: "day" }}
                                            @if (line.overdue) {
                                                <zx-badge tone="error">{{ texts.installmentOverdue }}</zx-badge>
                                            }
                                        </span>
                                        <span class="shrink-0 font-mono text-mono-md tabular-nums text-on-surface">{{
                                            line.amountInCents | zxMoney
                                        }}</span>
                                    </li>
                                }
                            </ul>
                        </div>
                    }
                </div>
            </zx-disclosure>
        </section>
    `,
})
export class DashboardOwesInstallmentsComponent {
    readonly view = input.required<InstallmentsView>();

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly totalText = computed(() => {
        const money = formatMoney(this.view().totalInCents);
        return this.view().coverage.complete ? money : DASHBOARD_TEXTS.installmentsAtLeast(money);
    });
    protected readonly coverageText = computed(() => {
        const through = this.view().coverage.throughDate;
        return through === null
            ? ""
            : DASHBOARD_TEXTS.installmentsCoverage(
                  formatDate(through, { now: this.now(), timeZone: this.timeZone }, "day"),
              );
    });
}
