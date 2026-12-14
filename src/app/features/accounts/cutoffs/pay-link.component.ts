import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, type ButtonVariant } from "@app/shared";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const INACTIVE =
    "min-h-11 inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded font-label text-label-lg " +
    "bg-surface-container text-on-surface-variant cursor-not-allowed border border-outline-variant " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

let nextId = 0;

@Component({
    selector: "zx-pay-link",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "inline-flex flex-col items-start gap-gutter-xs" },
    template: `
        <a
            role="link"
            [class]="classes()"
            [routerLink]="enabled() ? ['/cortes', cardId(), 'pagar'] : null"
            [queryParams]="enabled() ? queryParams() : null"
            [attr.aria-disabled]="enabled() ? null : 'true'"
            [attr.aria-describedby]="enabled() ? null : legendId"
            (click)="block($event)"
        >
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">payments</span>
            {{ label() }}<span class="sr-only"> de {{ cardName() }}</span>
        </a>
        @if (!enabled()) {
            <span [id]="legendId" class="zx-content-in font-label text-label-md text-on-surface-variant">{{
                texts.noDebtLegend
            }}</span>
        }
    `,
})
export class PayLinkComponent {
    readonly cardId = input.required<string>();
    readonly cardName = input.required<string>();
    readonly enabled = input(true);
    readonly label = input<string>(CUTOFF_TEXTS.pay);
    readonly variant = input<ButtonVariant>("primary");
    readonly origin = input<string | null>(null);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly legendId = `zx-pay-legend-${String(nextId++)}`;
    protected readonly queryParams = computed(() => (this.origin() === null ? null : { origen: this.origin() }));
    protected readonly classes = computed(() => (this.enabled() ? buttonClasses(this.variant()) : INACTIVE));

    protected block(event: Event): void {
        if (!this.enabled()) {
            event.preventDefault();
        }
    }
}
