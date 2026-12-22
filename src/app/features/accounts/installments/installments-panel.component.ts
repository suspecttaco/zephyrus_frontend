import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { ErrorStateComponent } from "@app/shared";
import { InstallmentsGlobalListComponent } from "./installments-global-list.component";
import type { InstallmentsSummaryView } from "./installments-summary";
import { InstallmentsSummaryComponent } from "./installments-summary.component";

// Panel de compras a plazos de /movimientos: resumen y lista de todas las tarjetas.
@Component({
    selector: "zx-installments-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, InstallmentsGlobalListComponent, InstallmentsSummaryComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        @if (summaryError() !== null) {
            <zx-error-state [error]="summaryError()" (retry)="retrySummary.emit()" />
        } @else if (summary() === null) {
            <div
                class="zx-item-in grid grid-cols-1 gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:grid-cols-2 lg:grid-cols-4"
                aria-hidden="true"
                data-testid="plans-summary-skeleton"
            >
                @for (tile of tiles; track tile) {
                    <div class="zx-skeleton-block h-[98px] rounded-md bg-surface-container-high"></div>
                }
            </div>
        } @else {
            <zx-installments-summary class="zx-item-in" [summary]="summary()" />
        }
        <zx-installments-global-list
            class="zx-item-in"
            style="--zx-index: 1"
            [summary]="summary()"
            (changed)="changed.emit()"
        />
    `,
})
export class InstallmentsPanelComponent {
    readonly summary = input<InstallmentsSummaryView | null>(null);
    readonly summaryError = input<unknown>(null);
    readonly changed = output();
    readonly retrySummary = output();

    protected readonly tiles = [0, 1, 2, 3];
}
