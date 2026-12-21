import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { formatDate, formatMoney, NOW, TIME_ZONE, ValueFlashDirective } from "@app/shared";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import type { InstallmentsView } from "./owes-month";

@Component({
    selector: "zx-dashboard-owes-installments",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="flex items-center justify-between gap-gutter-sm"
            aria-labelledby="dash-owes-installments-title"
            data-testid="owes-installments"
        >
            <div class="min-w-0">
                <span
                    id="dash-owes-installments-title"
                    class="block font-body text-body-md text-on-surface md:text-sm"
                    >{{ texts.installmentsTitle }}</span
                >
                <span
                    class="block font-label text-label-md text-on-surface-variant md:text-xs md:font-normal"
                    data-testid="installments-summary"
                    >{{ texts.installmentsCount(view().count) }} · {{ texts.installmentsNotIncluded }}</span
                >
                @if (!view().coverage.complete) {
                    <span
                        class="block font-label text-label-md text-on-warning-container md:text-xs"
                        data-testid="installments-coverage"
                        >{{ coverageText() }}</span
                    >
                }
            </div>
            <span
                class="w-fit shrink-0 rounded-sm font-mono text-mono-md tabular-nums whitespace-nowrap text-on-surface md:text-sm md:font-medium"
                [zxValueFlash]="view().totalInCents"
                zxValueFlashKey="owes:installments"
                data-testid="installments-total"
                >{{ totalText() }}</span
            >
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
