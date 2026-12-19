import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DisclosureComponent, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DashboardBreakdownComponent } from "./dashboard-breakdown.component";
import type { DashboardPerson } from "./dashboard-model";
import { DashboardPersonRowComponent } from "./dashboard-person-row.component";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import type { HouseholdMonthRow } from "./owes-month";

@Component({
    selector: "zx-dashboard-owes-households",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DashboardBreakdownComponent,
        DashboardPersonRowComponent,
        DisclosureComponent,
        MoneyPipe,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section class="flex flex-col" aria-labelledby="dash-owes-households-title" data-testid="owes-households">
            <div class="flex items-baseline justify-between gap-gutter-sm">
                <h3 id="dash-owes-households-title" class="font-label text-label-lg text-on-surface-variant">
                    {{ texts.owesMonthHouseholds }}
                </h3>
                <span
                    class="w-fit rounded-sm font-mono text-mono-md tabular-nums"
                    [zxValueFlash]="subtotal()"
                    zxValueFlashKey="owes:households"
                    data-testid="owes-households-subtotal"
                    >{{ subtotal() | zxMoney }}</span
                >
            </div>
            @if (empty()) {
                <p class="zx-content-in m-0 font-label text-label-md text-on-surface-variant">{{ texts.owesEmpty }}</p>
            }
            @if (rows().length > 0) {
                <ul role="list" class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                    @for (house of rows(); track house.groupId; let i = $index) {
                        <li class="zx-item-in flex flex-col py-gutter-xs" [style.--zx-index]="stagger(i)">
                            <div class="flex items-start justify-between gap-gutter-sm">
                                <span
                                    class="min-w-0 break-words pt-gutter-sm font-title text-title-md text-on-surface"
                                    >{{ house.name }}</span
                                >
                                <span
                                    class="w-fit shrink-0 rounded-sm pt-gutter-sm text-right font-mono text-mono-md tabular-nums"
                                    [zxValueFlash]="house.amountInCents"
                                    [zxValueFlashKey]="'owes:household:' + house.groupId"
                                    data-testid="owes-household-amount"
                                    >{{ house.amountInCents | zxMoney }}</span
                                >
                            </div>
                            <div class="flex flex-wrap items-center gap-x-gutter-md">
                                <a
                                    class="inline-flex min-h-11 items-center rounded font-label text-label-md text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    routerLink="/deudas"
                                    [queryParams]="{ hogar: house.groupId }"
                                    [attr.aria-label]="texts.viewDebtsOf(house.name)"
                                    data-testid="house-debts-link"
                                    >{{ texts.viewDebts }}</a
                                >
                                <zx-disclosure [label]="texts.viewBreakdown">
                                    <zx-dashboard-breakdown [members]="house.members" [concepts]="house.byConcept" />
                                </zx-disclosure>
                            </div>
                        </li>
                    }
                </ul>
                @if (truncated()) {
                    <p class="m-0 font-label text-label-md text-on-surface-variant">{{ texts.owesTruncated }}</p>
                }
            }
            @if (persons().length > 0) {
                <zx-disclosure [label]="texts.byPerson(persons().length)">
                    <ul role="list" class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                        @for (who of persons(); track who.kind + who.id) {
                            <li class="py-gutter-xs">
                                <zx-dashboard-person-row [person]="who" direction="owes" [inline]="true" />
                            </li>
                        }
                    </ul>
                </zx-disclosure>
            }
        </section>
    `,
})
export class DashboardOwesHouseholdsComponent {
    readonly rows = input.required<readonly HouseholdMonthRow[]>();
    readonly subtotal = input.required<number>();
    readonly truncated = input(false);
    readonly persons = input<readonly DashboardPerson[]>([]);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly empty = computed(() => this.rows().length === 0 && this.persons().length === 0);

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
