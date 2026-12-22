import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { modalLink } from "@app/shared";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const BASE =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs rounded-full px-gutter-md font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ACTIVE = `${BASE} bg-primary text-on-primary hover:opacity-95`;
const INACTIVE = `${BASE} bg-surface-container text-on-surface-variant cursor-not-allowed`;

@Component({
    selector: "zx-pay-link",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "inline-flex" },
    template: `
        <a
            role="link"
            [class]="classes()"
            [routerLink]="enabled() ? payLink() : null"
            [relativeTo]="null"
            queryParamsHandling="preserve"
            [attr.aria-disabled]="enabled() ? null : 'true'"
            [attr.aria-describedby]="enabled() ? null : legendId()"
            (click)="block($event)"
        >
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
            {{ label() }}<span class="sr-only"> de {{ cardName() }}</span>
        </a>
    `,
})
export class PayLinkComponent {
    readonly cardId = input.required<string>();
    readonly cardName = input.required<string>();
    readonly enabled = input(true);
    // Id de la leyenda «Sin deuda cargada» que pinta quien aloja el enlace; describe el enlace deshabilitado.
    readonly legendId = input<string | null>(null);
    readonly label = input<string>(CUTOFF_TEXTS.pay);

    protected readonly payLink = computed(() => modalLink("tarjeta", this.cardId(), "pagar"));
    protected readonly classes = computed(() => (this.enabled() ? ACTIVE : INACTIVE));

    protected block(event: Event): void {
        if (!this.enabled()) {
            event.preventDefault();
        }
    }
}
