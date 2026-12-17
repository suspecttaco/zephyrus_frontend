import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ValueFlashDirective } from "@app/shared";
import { formatReturn } from "./loans-investments-model";

@Component({
    selector: "zx-return-value",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: { class: "inline-flex flex-wrap items-center gap-gutter-xs" },
    template: `
        @if (view().icon !== "") {
            <span
                class="material-symbols-outlined text-title-md"
                [class.text-success]="view().sense === 'gain'"
                [class.text-error]="view().sense === 'loss'"
                aria-hidden="true"
                data-testid="return-icon"
                >{{ view().icon }}</span
            >
        }
        <span
            class="font-mono tabular-nums"
            [class.text-success]="view().sense === 'gain'"
            [class.text-error]="view().sense === 'loss'"
            [class.text-on-surface]="view().sense === 'zero'"
            data-testid="return-amount"
            [zxValueFlash]="amount()"
            >{{ view().text }}</span
        >
        @if (view().label; as label) {
            <span
                class="font-label text-label-md"
                [class.text-success]="view().sense === 'gain'"
                [class.text-error]="view().sense === 'loss'"
                data-testid="return-label"
                >{{ label }}</span
            >
        }
    `,
})
export class ReturnValueComponent {
    readonly amount = input.required<number>();

    protected readonly view = computed(() => formatReturn(this.amount()));
}
