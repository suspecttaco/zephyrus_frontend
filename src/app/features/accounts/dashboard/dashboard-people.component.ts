import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AvatarComponent,
    BadgeComponent,
    CardDirective,
    formatMoney,
    MoneyPipe,
    ValueFlashDirective,
} from "@app/shared";
import {
    conceptsToShow,
    type DashboardHousehold,
    type DashboardPerson,
    type DashboardSummary,
    type Direction,
} from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-people",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, CardDirective, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section zxCard class="flex h-full flex-col gap-gutter-lg" [attr.aria-labelledby]="titleId()">
            <div class="flex flex-col gap-gutter-sm">
                <h2 [id]="titleId()" class="font-title text-title-lg text-on-surface">{{ title() }}</h2>
                @if (direction() === "owed") {
                    <p
                        class="w-fit max-w-full rounded-sm font-headline text-headline-md tabular-nums break-words text-on-surface"
                        [zxValueFlash]="owed().totalInCents"
                        data-testid="owed-total"
                    >
                        {{ owed().totalInCents | zxMoney }}
                    </p>
                    <dl class="m-0 grid grid-cols-2 gap-gutter-sm">
                        <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                            <dt class="font-label text-label-md text-on-surface-variant">
                                {{ texts.owedTotalHouseholds }}
                            </dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                [zxValueFlash]="owed().householdsInCents"
                            >
                                {{ owed().householdsInCents | zxMoney }}
                            </dd>
                        </div>
                        <div class="flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm">
                            <dt class="font-label text-label-md text-on-surface-variant">
                                {{ texts.owedTotalPersonal }}
                            </dt>
                            <dd
                                class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                                [zxValueFlash]="owed().personalDebtsInCents"
                            >
                                {{ owed().personalDebtsInCents | zxMoney }}
                            </dd>
                        </div>
                    </dl>
                }
            </div>

            @if (empty()) {
                <p
                    class="zx-content-in rounded bg-surface-container-low p-gutter-md text-body-md text-on-surface-variant"
                >
                    {{ emptyText() }}
                </p>
            } @else {
                @if (households().length > 0) {
                    <div class="flex flex-col gap-gutter-sm">
                        <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.households }}</h3>
                        <ul role="list" class="m-0 flex list-none flex-col gap-gutter-md p-0">
                            @for (house of households(); track house.groupId; let i = $index) {
                                <li
                                    class="zx-item-in flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    [style.--zx-index]="stagger(i)"
                                >
                                    <div class="flex items-start justify-between gap-gutter-md">
                                        <span class="font-title text-title-md text-on-surface break-words">{{
                                            house.name
                                        }}</span>
                                        <span class="shrink-0 font-mono text-mono-md tabular-nums">{{
                                            amount(house) | zxMoney
                                        }}</span>
                                    </div>
                                    @if (house.members.length > 0) {
                                        <ul role="list" class="m-0 flex list-none flex-col gap-gutter-xs p-0">
                                            @for (member of house.members; track member.userId) {
                                                <li
                                                    class="flex items-center justify-between gap-gutter-sm font-label text-label-md text-on-surface-variant"
                                                >
                                                    <span class="min-w-0 break-words">{{
                                                        member.name ?? texts.exMember
                                                    }}</span>
                                                    <span class="shrink-0">
                                                        {{
                                                            member.netInCents > 0
                                                                ? texts.memberOwesYou
                                                                : texts.youOweMember
                                                        }}
                                                        {{ abs(member.netInCents) | zxMoney }}
                                                    </span>
                                                </li>
                                            }
                                        </ul>
                                    }
                                    @if (concepts(house.byConcept).length > 0) {
                                        <ul role="list" class="m-0 flex list-none flex-wrap gap-gutter-xs p-0">
                                            @for (concept of concepts(house.byConcept); track concept.concept) {
                                                <li>
                                                    <zx-badge tone="info">
                                                        {{ concept.label }} {{ concept.cents | zxMoney }}
                                                        <span class="sr-only"
                                                            >({{ lines(concept.concept, concept.lineCount) }})</span
                                                        >
                                                    </zx-badge>
                                                </li>
                                            }
                                        </ul>
                                    }
                                    <a
                                        class="inline-flex min-h-11 w-fit items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        routerLink="/deudas"
                                        [queryParams]="{ hogar: house.groupId }"
                                        [attr.aria-label]="texts.viewDebtsOf(house.name)"
                                        data-testid="house-debts-link"
                                        >{{ texts.viewDebts }}</a
                                    >
                                </li>
                            }
                        </ul>
                        @if (truncated()) {
                            <p class="font-label text-label-md text-on-surface-variant">{{ texts.owesTruncated }}</p>
                        }
                    </div>
                }
                @if (persons().length > 0) {
                    <div class="flex flex-col gap-gutter-sm">
                        <h3 class="font-label text-label-lg text-on-surface-variant">{{ texts.persons }}</h3>
                        <ul role="list" class="m-0 flex list-none flex-col gap-gutter-md p-0">
                            @for (who of persons(); track who.kind + who.id; let i = $index) {
                                <li
                                    class="zx-item-in flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    [style.--zx-index]="stagger(i)"
                                >
                                    <div class="flex items-center justify-between gap-gutter-md">
                                        <span class="flex min-w-0 items-center gap-gutter-sm">
                                            <zx-avatar [name]="who.name" tone="neutral" />
                                            <span
                                                class="min-w-0 break-words font-title text-title-md text-on-surface"
                                                >{{ who.name ?? texts.exMember }}</span
                                            >
                                            @if (who.kind === "CONTACT") {
                                                <zx-badge icon="contacts">{{ texts.contact }}</zx-badge>
                                            }
                                        </span>
                                        <span class="shrink-0 font-mono text-mono-md tabular-nums">{{
                                            personAmount(who) | zxMoney
                                        }}</span>
                                    </div>
                                    @if (concepts(who.byConcept).length > 0) {
                                        <ul role="list" class="m-0 flex list-none flex-wrap gap-gutter-xs p-0">
                                            @for (concept of concepts(who.byConcept); track concept.concept) {
                                                <li>
                                                    <zx-badge tone="info">
                                                        {{ concept.label }} {{ concept.cents | zxMoney }}
                                                        <span class="sr-only"
                                                            >({{ lines(concept.concept, concept.lineCount) }})</span
                                                        >
                                                    </zx-badge>
                                                </li>
                                            }
                                        </ul>
                                    }
                                    @if (who.kind === "CONTACT") {
                                        <a
                                            class="inline-flex min-h-11 w-fit items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            [routerLink]="['/personas', who.id]"
                                            [attr.aria-label]="texts.viewPersonOf(who.name ?? texts.exMember)"
                                            data-testid="person-link"
                                            >{{ texts.viewPerson }}</a
                                        >
                                    }
                                    @if (direction() === "owes" && who.owedToMeInCents > 0) {
                                        <p class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.alsoOwesYou(money(who.owedToMeInCents)) }}
                                        </p>
                                    }
                                    @if (
                                        direction() === "owed" && who.kind === "CONTACT" && who.dueNowInCents !== null
                                    ) {
                                        <p class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.dueNow(money(who.dueNowInCents)) }}
                                        </p>
                                    }
                                </li>
                            }
                        </ul>
                        @if (direction() === "owes") {
                            <p class="font-label text-label-md text-on-surface-variant">{{ texts.owesNote }}</p>
                        }
                    </div>
                }
            }
        </section>
    `,
})
export class DashboardPeopleComponent {
    readonly summary = input.required<DashboardSummary>();
    readonly direction = input.required<Direction>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly owed = computed(() => this.summary().owed);
    private readonly side = computed(() => (this.direction() === "owes" ? this.summary().owes : this.summary().owed));
    protected readonly households = computed(() => this.side().households);
    protected readonly persons = computed(() => this.side().persons);
    protected readonly truncated = computed(() => this.side().householdsTruncated);
    protected readonly empty = computed(() => this.households().length === 0 && this.persons().length === 0);
    protected readonly title = computed(() =>
        this.direction() === "owes" ? DASHBOARD_TEXTS.owesTitle : DASHBOARD_TEXTS.owedTitle,
    );
    protected readonly titleId = computed(() => `dash-${this.direction()}-title`);
    protected readonly emptyText = computed(() =>
        this.direction() === "owes" ? DASHBOARD_TEXTS.owesEmpty : DASHBOARD_TEXTS.owedEmpty,
    );

    protected amount(house: DashboardHousehold): number {
        return this.direction() === "owes" ? house.iOweInCents : house.owedToMeInCents;
    }

    protected personAmount(who: DashboardPerson): number {
        return this.direction() === "owes" ? who.iOweInCents : who.owedToMeInCents;
    }

    protected concepts(byConcept: DashboardHousehold["byConcept"]) {
        return conceptsToShow(byConcept, this.direction());
    }

    protected lines(concept: string, count: number): string {
        return concept === "PERSONAL_DEBT" ? DASHBOARD_TEXTS.debts(count) : DASHBOARD_TEXTS.lines(count);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected abs(cents: number): number {
        return Math.abs(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
