import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { statusMeta } from "@app/core/settlements";

type Tone = ReturnType<typeof statusMeta>["tone"];

export const ROW_CHIP =
    "zx-surface-in inline-flex w-fit items-center gap-1 rounded-full px-gutter-sm py-0.5 font-label text-label-sm transition-colors duration-state-change";
export const ROW_CHIP_WARNING = `${ROW_CHIP} bg-warning-container text-on-warning-container`;

// El mockup pinta «Notificada» en `primary-container` en la fila y en `secondary-container` en el detalle.
const ROW_TONES: Record<Tone, string> = {
    neutral: "bg-surface-container text-on-surface-variant",
    info: "bg-primary-container text-on-primary-container",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

const DETAIL_TONES: Record<Tone, string> = {
    neutral: "bg-surface-container text-on-surface",
    info: "bg-secondary-container text-on-secondary-container",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
};

const DETAIL =
    "zx-surface-in inline-flex items-center rounded-full px-gutter-sm py-1 font-label text-label-md transition-colors duration-state-change";

@Component({
    selector: "zx-settlement-status",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "inline-block" },
    template: `
        @if (variant() === "row") {
            <span [class]="rowClasses()" data-testid="status-badge">
                <span class="material-symbols-outlined text-[14px]" aria-hidden="true">{{ meta().icon }}</span>
                <span>{{ meta().label }}</span>
            </span>
        } @else {
            <span [class]="detailClasses()" data-testid="status-badge">{{ meta().label }}</span>
        }
    `,
})
export class SettlementStatusComponent {
    readonly status = input.required<string>();
    readonly variant = input<"row" | "detail">("row");

    protected readonly meta = computed(() => statusMeta(this.status()));
    protected readonly rowClasses = computed(() => `${ROW_CHIP} ${ROW_TONES[this.meta().tone]}`);
    protected readonly detailClasses = computed(() => `${DETAIL} ${DETAIL_TONES[this.meta().tone]}`);
}
