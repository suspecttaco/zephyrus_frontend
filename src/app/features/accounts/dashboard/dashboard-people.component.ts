import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import type { DashboardSummary } from "./dashboard-model";
import { BLOCK, BLOCK_TITLE, DIVIDED_LIST, TEXT_LINK, TEXT_LINK_LARGE } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-people",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, NgTemplateOutlet, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-owed-title">
            <div class="flex items-baseline justify-between gap-gutter-md md:gap-2">
                <h2 id="dash-owed-title" [class]="title">{{ texts.owedTitle }}</h2>
                <p
                    class="m-0 w-fit max-w-full rounded-sm font-mono text-title-lg tabular-nums text-primary md:text-lg md:font-medium"
                    [zxValueFlash]="owed().totalInCents"
                    data-testid="owed-total"
                >
                    {{ owed().totalInCents | zxMoney }}
                </p>
            </div>
            <dl
                class="m-0 flex flex-wrap items-baseline gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-on-surface-variant md:text-xs md:font-normal"
            >
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.owedTotalHouseholds }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-label text-label-md tabular-nums text-on-surface-variant md:font-mono md:text-xs md:font-normal md:text-on-surface"
                        [zxValueFlash]="owed().householdsInCents"
                    >
                        {{ owed().householdsInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.owedTotalPersonal }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-label text-label-md tabular-nums text-on-surface-variant md:font-mono md:text-xs md:font-normal md:text-on-surface"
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
                        <li
                            class="zx-item-in flex items-center justify-between gap-gutter-sm py-gutter-sm md:py-2.5"
                            [style.--zx-index]="stagger(i)"
                        >
                            <span class="flex min-w-0 flex-col">
                                <span
                                    class="break-words font-title text-title-md text-on-surface md:text-sm md:font-medium"
                                    >{{ house.name }}</span
                                >
                                <a
                                    [class]="link"
                                    routerLink="/deudas"
                                    [queryParams]="{ hogar: house.groupId }"
                                    [attr.aria-label]="texts.viewDebtsOf(house.name)"
                                    data-testid="house-debts-link"
                                    >{{ texts.houseViewDebts }}</a
                                >
                            </span>
                            <span class="shrink-0 font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm">{{
                                house.owedToMeInCents | zxMoney
                            }}</span>
                        </li>
                    }
                    @for (who of owed().persons; track who.kind + who.id; let i = $index) {
                        <li class="zx-item-in" [style.--zx-index]="stagger(owed().households.length + i)">
                            @if (who.kind === "CONTACT") {
                                <a
                                    class="flex items-center justify-between gap-gutter-sm rounded-md py-gutter-sm transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:-mx-gutter-sm md:px-gutter-sm md:py-2.5"
                                    [routerLink]="['/contactos', who.id]"
                                    [attr.aria-label]="texts.viewPersonOf(who.name ?? texts.exMember)"
                                    data-testid="person-link"
                                >
                                    <ng-container [ngTemplateOutlet]="personBody" [ngTemplateOutletContext]="{ who }" />
                                </a>
                            } @else {
                                <div class="flex items-center justify-between gap-gutter-sm py-gutter-sm md:py-2.5">
                                    <ng-container [ngTemplateOutlet]="personBody" [ngTemplateOutletContext]="{ who }" />
                                </div>
                            }
                        </li>
                    }
                </ul>
                @if (owed().householdsTruncated) {
                    <p class="m-0 font-label text-label-md text-on-surface-variant">{{ texts.owesTruncated }}</p>
                }
            }
            <a [class]="largeLink" routerLink="/balances" data-testid="balances-link">{{ texts.viewBalances }}</a>
        </section>

        <ng-template #personBody let-who="who">
            <span class="flex min-w-0 flex-col">
                <span class="break-words font-title text-title-md text-on-surface md:text-sm md:font-medium">{{
                    who.name ?? texts.exMember
                }}</span>
                <span class="font-body text-body-md text-on-surface-variant md:text-xs">{{
                    who.kind === "CONTACT" ? texts.contact : texts.householdMember
                }}</span>
            </span>
            <span class="shrink-0 font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm">{{
                who.owedToMeInCents | zxMoney
            }}</span>
        </ng-template>
    `,
})
export class DashboardPeopleComponent {
    readonly summary = input.required<DashboardSummary>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;
    protected readonly largeLink = TEXT_LINK_LARGE;
    protected readonly owed = computed(() => this.summary().owed);
    protected readonly empty = computed(() => this.owed().households.length === 0 && this.owed().persons.length === 0);

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
