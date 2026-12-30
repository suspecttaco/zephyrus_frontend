import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { describeApiError } from "@app/core/api";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";

// Estados de una cifra: el aviso grande de error no cabe en una tarjeta de cuatro columnas.
@Component({
    selector: "zx-figure-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        @if (failed()) {
            <div class="zx-content-in flex flex-col items-start gap-gutter-xs" role="alert">
                <p class="font-body text-body-md text-on-surface-variant">{{ text() }}</p>
                @if (retryable()) {
                    <button
                        type="button"
                        class="min-h-11 rounded-full font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        (click)="retry.emit()"
                    >
                        {{ texts.retry }}
                    </button>
                }
            </div>
        } @else {
            <div class="flex flex-col gap-gutter-xs" role="status" aria-busy="true">
                <span class="sr-only">{{ texts.loading }}</span>
                <div class="zx-skeleton-block h-7 w-2/3 rounded-sm bg-surface-container-high" aria-hidden="true"></div>
                <div class="zx-skeleton-block h-4 w-1/2 rounded-sm bg-surface-container" aria-hidden="true"></div>
            </div>
        }
    `,
})
export class FigureStatusComponent {
    readonly failed = input(false);
    readonly error = input<unknown>(null);
    readonly message = input<string>();
    readonly retryable = input(true);
    readonly retry = output();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly text = computed(() => this.message() ?? describeApiError(this.error()));
}
