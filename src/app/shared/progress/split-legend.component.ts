import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    selector: "zx-split-legend",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <ul class="m-0 flex list-none flex-wrap gap-x-gutter-md gap-y-gutter-xs p-0">
            <li class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                <span class="h-2.5 w-4 shrink-0 rounded-full bg-primary" aria-hidden="true"></span>
                <span data-testid="legend-own">{{ own() }}</span>
            </li>
            <li class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                <span
                    class="zx-reserved-stripes h-2.5 w-4 shrink-0 rounded-full bg-surface-container"
                    aria-hidden="true"
                ></span>
                <span data-testid="legend-owed">{{ owed() }}</span>
            </li>
        </ul>
    `,
})
export class SplitLegendComponent {
    readonly own = input.required<string>();
    readonly owed = input.required<string>();
}
