import { ChangeDetectionStrategy, Component, input } from "@angular/core";

export const PATTERN_KINDS = ["stripes", "dots", "grid", "stripes-reverse", "waves", "diamonds"] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];

export const PATTERNS = PATTERN_KINDS.map((kind, index) => ({ kind, index, color: index + 1 }));

export function patternId(prefix: string, index: number): string {
    return `${prefix}-p${String(index)}`;
}

export function patternFill(prefix: string, index: number): string {
    return `url(#${patternId(prefix, index)})`;
}

// Cada serie lleva color y marca: quien no distingue el color distingue la trama.
@Component({
    // eslint-disable-next-line @angular-eslint/component-selector -- se pinta dentro de un <svg>: debe ser atributo
    selector: "[zxChartPatterns]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @for (pattern of patterns; track pattern.index) {
            <svg:pattern
                [attr.id]="idOf(pattern.index)"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                [attr.patternTransform]="
                    pattern.kind === 'stripes'
                        ? 'rotate(45)'
                        : pattern.kind === 'stripes-reverse'
                          ? 'rotate(-45)'
                          : null
                "
            >
                <svg:rect width="8" height="8" [style.fill]="'var(--zx-chart-' + pattern.color + ')'" />
                @switch (pattern.kind) {
                    @case ("stripes") {
                        <svg:rect width="2.5" height="8" style="fill: var(--zx-surface)" />
                    }
                    @case ("stripes-reverse") {
                        <svg:rect width="2.5" height="8" style="fill: var(--zx-surface)" />
                    }
                    @case ("dots") {
                        <svg:circle cx="4" cy="4" r="1.6" style="fill: var(--zx-surface)" />
                    }
                    @case ("grid") {
                        <svg:path d="M0 0H8M0 0V8" style="stroke: var(--zx-surface); stroke-width: 1.6; fill: none" />
                    }
                    @case ("waves") {
                        <svg:path
                            d="M0 4Q2 1 4 4T8 4"
                            style="stroke: var(--zx-surface); stroke-width: 1.4; fill: none"
                        />
                    }
                    @case ("diamonds") {
                        <svg:path d="M4 1L7 4L4 7L1 4Z" style="fill: var(--zx-surface)" />
                    }
                }
            </svg:pattern>
        }
    `,
})
export class ChartPatternsComponent {
    readonly prefix = input.required<string>();
    protected readonly patterns = PATTERNS;

    protected idOf(index: number): string {
        return patternId(this.prefix(), index);
    }
}
