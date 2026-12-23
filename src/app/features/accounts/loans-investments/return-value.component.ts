import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ValueFlashDirective } from "@app/shared";
import { formatReturn } from "./loans-investments-model";

@Component({
    selector: "zx-return-value",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ValueFlashDirective],
    host: {
        class: "inline-flex flex-wrap items-center gap-1 font-mono text-title-md font-medium tabular-nums",
        "[class.text-primary]": "view().sense === 'gain'",
        "[class.text-error]": "view().sense === 'loss'",
        "[class.text-on-surface]": "view().sense === 'zero'",
    },
    template: `
        @if (!plain() && view().icon !== "") {
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true" data-testid="return-icon">{{
                view().icon
            }}</span>
        }
        <span class="[overflow-wrap:anywhere]">
            <span data-testid="return-amount" [zxValueFlash]="amount()">{{ view().text }}</span>
            @if (!plain() && view().label; as label) {
                &ngsp;<span data-testid="return-label">{{ label }}</span>
            }
        </span>
    `,
})
export class ReturnValueComponent {
    readonly amount = input.required<number>();
    // Las filas del historial solo llevan el monto con signo.
    readonly plain = input(false);

    protected readonly view = computed(() => formatReturn(this.amount()));
}
