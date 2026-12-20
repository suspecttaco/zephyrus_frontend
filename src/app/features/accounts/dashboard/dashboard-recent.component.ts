import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, DisclosureComponent, EmptyStateComponent, type ChipOption } from "@app/shared";
import type { GlobalMovement } from "../movements/movement-model";
import { MovementRowComponent } from "../movements/movement-row.component";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import { originParams } from "../movements/return-target";
import { DashboardSegmentedComponent } from "./dashboard-segmented.component";
import { BLOCK, BLOCK_TITLE, DIVIDED_LIST, TEXT_LINK } from "./dashboard-styles";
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
    imports: [DashboardSegmentedComponent, DisclosureComponent, EmptyStateComponent, MovementRowComponent, RouterLink],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-recent-title">
            <div class="flex flex-wrap items-center justify-between gap-x-gutter-md gap-y-gutter-sm">
                <h2 id="dash-recent-title" [class]="title">{{ texts.recentTitle }}</h2>
                <a [class]="link" routerLink="/movimientos" data-testid="recent-view-all">{{ texts.viewAll }}</a>
            </div>
            @if (movements().length === 0) {
                <zx-empty-state
                    icon="receipt_long"
                    [title]="texts.recentEmpty"
                    [message]="canWrite() ? texts.recentEmptyMessage : texts.recentEmptyReader"
                >
                    @if (canWrite()) {
                        <a [class]="primaryClasses" routerLink="/movimientos/nuevo" [queryParams]="origin">{{
                            movementTexts.register
                        }}</a>
                    }
                </zx-empty-state>
            } @else {
                <zx-dashboard-segmented
                    [label]="texts.recentFilter"
                    [options]="filters"
                    [value]="filter()"
                    (valueChange)="setFilter($event)"
                />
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
                                    <zx-movement-row
                                        [movement]="movement"
                                        scope="global"
                                        density="compact"
                                        [index]="stagger(i)"
                                    />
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
                                            <zx-movement-row [movement]="movement" scope="global" density="compact" />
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

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly movementTexts = MOVEMENT_TEXTS;
    protected readonly origin = originParams("inicio");
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;
    protected readonly filters = FILTERS;
    protected readonly filter = signal<RecentFilter>("all");
    protected readonly filtered = computed(() =>
        this.movements().filter((movement) => matchesRecent(movement, this.filter())),
    );
    protected readonly shown = computed(() => this.filtered().slice(0, RECENT_VISIBLE));
    protected readonly rest = computed(() => this.filtered().slice(RECENT_VISIBLE));

    protected setFilter(value: string): void {
        this.filter.set((FILTERS.find((option) => option.value === value)?.value as RecentFilter | undefined) ?? "all");
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
