import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    DisclosureComponent,
    EmptyStateComponent,
    modalLink,
    TIME_ZONE,
    todayCivil,
    type ChipOption,
} from "@app/shared";
import type { GlobalMovement } from "../movements/movement-model";
import { injectPersonalCategories } from "@app/core/categories";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import { DashboardMovementRowComponent } from "./dashboard-movement-row.component";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import { DashboardSegmentedComponent } from "./dashboard-segmented.component";
import { BLOCK, BLOCK_TITLE, DIVIDED_LIST, PILL_ROW_FILLED, TEXT_LINK } from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

export const RECENT_VISIBLE = 5;

export type RecentFilter = "all" | "EXPENSE" | "INCOME" | "receivable";

const FILTERS: ChipOption[] = [
    { value: "all", label: DASHBOARD_TEXTS.recentFilterAll },
    { value: "EXPENSE", label: DASHBOARD_TEXTS.recentFilterExpense },
    { value: "INCOME", label: DASHBOARD_TEXTS.recentFilterIncome },
    { value: "receivable", label: DASHBOARD_TEXTS.recentFilterReceivable },
];

export function matchesRecent(movement: Pick<GlobalMovement, "type" | "receivable">, filter: RecentFilter): boolean {
    if (filter === "all") {
        return true;
    }
    return filter === "receivable" ? movement.receivable.length > 0 : movement.type === filter;
}

@Component({
    selector: "zx-dashboard-recent",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DashboardSegmentedComponent,
        DisclosureComponent,
        EmptyStateComponent,
        DashboardMovementRowComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-recent-title">
            <div class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-md md:gap-3">
                <h2 id="dash-recent-title" [class]="title + ' order-1 mr-auto'">{{ texts.recentTitle }}</h2>
                <a
                    [class]="link + ' order-2 md:order-3 md:ml-1'"
                    routerLink="/movimientos"
                    data-testid="recent-view-all"
                    >{{ texts.viewAll }}</a
                >
                @if (dated().length > 0) {
                    <zx-dashboard-segmented
                        class="order-3 w-full md:order-2 md:w-auto"
                        [tight]="true"
                        [label]="texts.recentFilter"
                        [options]="filters"
                        [value]="filter()"
                        (valueChange)="setFilter($event)"
                    />
                }
            </div>
            @if (dated().length === 0 && movements().length > 0) {
                <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="recent-none-today">
                    {{ texts.recentNoneToday }}
                </p>
            } @else if (movements().length === 0) {
                <zx-empty-state
                    icon="receipt_long"
                    [title]="texts.recentEmpty"
                    [message]="canWrite() ? texts.recentEmptyMessage : texts.recentEmptyReader"
                >
                    @if (canWrite()) {
                        <a
                            [class]="primaryClasses"
                            [routerLink]="registerLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            >{{ movementTexts.register }}</a
                        >
                    }
                </zx-empty-state>
            } @else {
                @for (key of [filter()]; track key) {
                    <div class="zx-content-in flex flex-col gap-gutter-xs">
                        @if (filtered().length === 0) {
                            <p
                                class="m-0 font-label text-label-md text-on-surface-variant"
                                data-testid="recent-no-match"
                            >
                                {{ texts.recentNoMatch }}
                            </p>
                        } @else {
                            <ul
                                role="list"
                                [class]="list"
                                [attr.aria-label]="movementTexts.listRegion"
                                data-testid="recent-list"
                            >
                                @for (movement of shown(); track movement.id; let i = $index) {
                                    <zx-dashboard-movement-row [movement]="movement" [style.--zx-index]="stagger(i)" />
                                }
                            </ul>
                            @if (rest().length > 0) {
                                <zx-disclosure [label]="texts.seeMore(rest().length)">
                                    <ul
                                        role="list"
                                        [class]="list"
                                        [attr.aria-label]="movementTexts.listRegion"
                                        data-testid="recent-rest"
                                    >
                                        @for (movement of rest(); track movement.id) {
                                            <zx-dashboard-movement-row [movement]="movement" />
                                        }
                                    </ul>
                                </zx-disclosure>
                            }
                        }
                    </div>
                }
            }
        </section>
    `,
})
export class DashboardRecentComponent {
    readonly movements = input.required<readonly GlobalMovement[]>();
    readonly canWrite = input(false);
    // Con fecha civil de hoy el bloque lista solo los movimientos de hoy, como el título; sin ella lista todos.
    readonly today = input<string | null>(null);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly movementTexts = MOVEMENT_TEXTS;
    protected readonly registerLink = modalLink("movimiento", "nuevo");
    protected readonly primaryClasses = PILL_ROW_FILLED;
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;
    protected readonly filters = FILTERS;
    protected readonly filter = signal<RecentFilter>("all");
    private readonly timeZone = inject(TIME_ZONE);
    private readonly phone = injectIsPhone();
    protected readonly categories = injectPersonalCategories("open");
    protected readonly dated = computed(() => {
        const today = this.today();
        return today === null
            ? this.movements()
            : this.movements().filter((movement) => todayCivil(new Date(movement.date), this.timeZone) === today);
    });
    protected readonly filtered = computed(() =>
        this.dated().filter((movement) => matchesRecent(movement, this.filter())),
    );
    // En móvil el mockup lista todas las filas de hoy sin «Ver N más».
    protected readonly shown = computed(() =>
        this.phone() ? this.filtered() : this.filtered().slice(0, RECENT_VISIBLE),
    );
    protected readonly rest = computed(() => (this.phone() ? [] : this.filtered().slice(RECENT_VISIBLE)));

    protected setFilter(value: string): void {
        this.filter.set((FILTERS.find((option) => option.value === value)?.value as RecentFilter | undefined) ?? "all");
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
