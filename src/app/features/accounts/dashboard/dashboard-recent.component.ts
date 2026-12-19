import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, CardDirective, DisclosureComponent, EmptyStateComponent } from "@app/shared";
import type { GlobalMovement, MovementTotals } from "../movements/movement-model";
import { MovementRowComponent } from "../movements/movement-row.component";
import { MovementTotalsComponent } from "../movements/movement-totals.component";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import { originParams } from "../movements/return-target";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

export const RECENT_VISIBLE = 5;

@Component({
    selector: "zx-dashboard-recent",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardDirective,
        DisclosureComponent,
        EmptyStateComponent,
        MovementRowComponent,
        MovementTotalsComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section zxCard density="compact" class="flex flex-col gap-gutter-sm" aria-labelledby="dash-recent-title">
            <div class="flex flex-wrap items-center justify-between gap-x-gutter-md">
                <h2 id="dash-recent-title" class="font-title text-title-lg text-on-surface">
                    {{ texts.recentTitle }}
                </h2>
                <a [class]="linkClasses" routerLink="/movimientos">{{ texts.viewAll }}</a>
            </div>
            <zx-movement-totals [totals]="totals()" period="month" density="compact" />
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
                <ul
                    role="list"
                    class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                    [attr.aria-label]="movementTexts.listRegion"
                    data-testid="recent-list"
                >
                    @for (movement of shown(); track movement.id; let i = $index) {
                        <zx-movement-row [movement]="movement" scope="global" density="compact" [index]="stagger(i)" />
                    }
                </ul>
                @if (rest().length > 0) {
                    <zx-disclosure [label]="texts.seeMore(rest().length)">
                        <ul
                            role="list"
                            class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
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
        </section>
    `,
})
export class DashboardRecentComponent {
    readonly movements = input.required<readonly GlobalMovement[]>();
    readonly totals = input.required<MovementTotals>();
    readonly canWrite = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly movementTexts = MOVEMENT_TEXTS;
    protected readonly origin = originParams("inicio");
    protected readonly linkClasses = buttonClasses("secondary");
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly shown = computed(() => this.movements().slice(0, RECENT_VISIBLE));
    protected readonly rest = computed(() => this.movements().slice(RECENT_VISIBLE));

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
