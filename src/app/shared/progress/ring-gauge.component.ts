import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type RingTone = "primary" | "success" | "warning" | "error";

export interface RingSegment {
    tone: RingTone;
    value: number;
}

interface DrawnSegment {
    tone: RingTone;
    length: number;
    rest: number;
    offset: number;
}

// Proporciones del anillo del mockup móvil: radio 15 y trazo 3,5 sobre un lienzo de 36.
const RADIUS = 41.67;
const STROKE = 9.72;
const GAP = 1.2;

@Component({
    selector: "zx-ring-gauge",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        role: "img",
        class: "relative inline-flex shrink-0 items-center justify-center",
        "[attr.aria-label]": "label()",
        "[style.width.px]": "size()",
        "[style.height.px]": "size()",
    },
    template: `
        <svg viewBox="0 0 100 100" class="h-full w-full -rotate-90" aria-hidden="true" focusable="false">
            <circle
                cx="50"
                cy="50"
                [attr.r]="radius"
                fill="none"
                [attr.stroke-width]="stroke"
                style="stroke: var(--zx-surface-container)"
            />
            @for (segment of drawn(); track segment.tone) {
                <circle
                    data-testid="ring-segment"
                    class="zx-ring-fill transition-[stroke-dasharray,stroke-dashoffset] duration-state-change motion-reduce:transition-none"
                    cx="50"
                    cy="50"
                    [attr.r]="radius"
                    pathLength="100"
                    fill="none"
                    stroke-linecap="round"
                    [attr.stroke-width]="stroke"
                    [attr.stroke-dasharray]="segment.length + ' ' + segment.rest"
                    [attr.stroke-dashoffset]="-segment.offset"
                    [style.stroke]="'var(--zx-' + segment.tone + ')'"
                />
            }
        </svg>
        <span class="absolute inset-0 flex items-center justify-center text-center" aria-hidden="true">
            <ng-content />
        </span>
    `,
})
export class RingGaugeComponent {
    readonly label = input.required<string>();
    readonly segments = input.required<readonly RingSegment[]>();
    readonly size = input(80);
    readonly total = input<number>();

    protected readonly radius = RADIUS;
    protected readonly stroke = STROKE;
    protected readonly drawn = computed((): DrawnSegment[] => {
        const values = this.segments().map((segment) =>
            Number.isFinite(segment.value) ? Math.max(0, segment.value) : 0,
        );
        const base = this.total() ?? values.reduce((sum, value) => sum + value, 0);
        if (base <= 0) {
            return [];
        }
        const several = values.filter((value) => value > 0).length > 1;
        const result: DrawnSegment[] = [];
        let offset = 0;
        this.segments().forEach((segment, index) => {
            const share = Math.min(100 - offset, (values[index] / base) * 100);
            if (share > 0) {
                const length = round(Math.max(0, share - (several ? GAP : 0)));
                result.push({ tone: segment.tone, length, rest: round(100 - length), offset: round(offset) });
                offset += share;
            }
        });
        return result;
    });
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}
