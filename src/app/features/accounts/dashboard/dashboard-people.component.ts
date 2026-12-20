import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DisclosureComponent, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { DashboardBreakdownComponent } from "./dashboard-breakdown.component";
import { conceptsToShow, type DashboardHousehold, type DashboardSummary } from "./dashboard-model";
import { DashboardPersonRowComponent } from "./dashboard-person-row.component";
import { BLOCK, BLOCK_TITLE, DIVIDED_LIST, TEXT_LINK } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-people",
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
        <section [class]="block" aria-labelledby="dash-owed-title">
            <div class="flex items-baseline justify-between gap-gutter-md">
                <h2 id="dash-owed-title" [class]="title">{{ texts.owedTitle }}</h2>
                <p
                    class="m-0 w-fit max-w-full rounded-sm font-mono text-title-lg tabular-nums break-words text-primary"
                    [zxValueFlash]="owed().totalInCents"
                    data-testid="owed-total"
                >
                    {{ owed().totalInCents | zxMoney }}
                </p>
            </div>
            <dl
                class="m-0 flex flex-wrap items-baseline gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-on-surface-variant"
            >
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.owedTotalHouseholds }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                        [zxValueFlash]="owed().householdsInCents"
                    >
                        {{ owed().householdsInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.owedTotalPersonal }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                        [zxValueFlash]="owed().personalDebtsInCents"
                    >
                        {{ owed().personalDebtsInCents | zxMoney }}
                    </dd>
                </div>
            </dl>

            @if (empty()) {
                <p class="zx-content-in m-0 font-label text-label-md text-on-surface-variant">
                    {{ texts.owedEmpty }}
                </p>
            } @else {
                <ul role="list" [class]="list">
                    @for (house of owed().households; track house.groupId; let i = $index) {
                        <li class="zx-item-in flex flex-col py-gutter-xs" [style.--zx-index]="stagger(i)">
                            <div class="flex items-start justify-between gap-gutter-sm">
                                <span class="min-w-0 break-words font-title text-title-md text-on-surface">{{
                                    house.name
                                }}</span>
                                <span class="shrink-0 font-mono text-mono-md tabular-nums">{{
                                    house.owedToMeInCents | zxMoney
                                }}</span>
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
                                    <zx-dashboard-breakdown [members]="house.members" [concepts]="concepts(house)" />
                                </zx-disclosure>
                            </div>
                        </li>
                    }
                    @for (who of owed().persons; track who.kind + who.id; let i = $index) {
                        <li class="zx-item-in py-gutter-xs" [style.--zx-index]="stagger(owed().households.length + i)">
                            <zx-dashboard-person-row [person]="who" direction="owed" />
                        </li>
                    }
                </ul>
                @if (owed().householdsTruncated) {
                    <p class="m-0 font-label text-label-md text-on-surface-variant">{{ texts.owesTruncated }}</p>
                }
            }
            <a [class]="link" routerLink="/balances" data-testid="balances-link">{{ texts.viewBalances }}</a>
        </section>
    `,
})
export class DashboardPeopleComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;
    protected readonly owed = computed(() => this.summary().owed);
    protected readonly empty = computed(() => this.owed().households.length === 0 && this.owed().persons.length === 0);

    protected concepts(house: DashboardHousehold) {
        return conceptsToShow(house.byConcept, "owed");
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
