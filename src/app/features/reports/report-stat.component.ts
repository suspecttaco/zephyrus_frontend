import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ValueFlashDirective } from "@app/shared";

@Component({
    selector: "zx-stat",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: { class: "flex min-w-0 flex-col gap-gutter-xs", role: "group", "[attr.aria-label]": "label()" },
    template: `
        <span class="font-label text-label-md text-on-surface-variant" aria-hidden="true">{{ label() }}</span>
        <span
            class="font-title text-title-lg text-on-surface [overflow-wrap:anywhere]"
            data-testid="stat-value"
            [zxValueFlash]="value()"
            >{{ value() }}</span
        >
        @if (hint(); as text) {
            <span class="text-body-md text-on-surface-variant" data-testid="stat-hint">{{ text }}</span>
        }
    `,
})
export class StatComponent {
    readonly label = input.required<string>();
    readonly value = input.required<string>();
    readonly hint = input<string>();
}
