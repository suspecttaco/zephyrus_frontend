import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

const DESKTOP_CARDS = [
    {
        icon: "lock",
        tone: "",
        title: "Cuentas privadas",
        text: "Tus tarjetas y saldos personales nunca son visibles para el grupo.",
    },
    {
        icon: "balance",
        tone: "",
        title: "Balances claros",
        text: "Registra gastos del hogar, calcula quién debe a quién y liquida sin enredos.",
    },
    {
        icon: "event_note",
        tone: "",
        title: "Cortes y límites",
        text: "Anticipa fechas de pago, plazos y presupuestos antes del cierre.",
    },
] as const;

const PHONE_CARDS = [
    {
        icon: "lock",
        tone: "bg-primary-container text-on-primary-container",
        title: "Cuentas privadas",
        text: "Tus saldos, movimientos e inversiones personales permanecen solo para ti.",
    },
    {
        icon: "balance",
        tone: "bg-secondary-container text-on-secondary-container",
        title: "Balances claros",
        text: "Divide gastos del hogar por porcentajes o montos y liquida con un plan simple.",
    },
    {
        icon: "credit_card",
        tone: "bg-surface-container text-on-surface",
        title: "Cortes y límites",
        text: "Anticipa fechas de corte, meses sin intereses y pagos recurrentes sin sorpresas.",
    },
] as const;

@Component({
    selector: "zx-feature-cards",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", "[class.zxa-cards-phone]": "phone()" },
    styleUrl: "./feature-cards.component.css",
    template: `
        <ul>
            @for (card of cards(); track card.title) {
                <li class="rounded-lg border border-outline-variant bg-surface">
                    @if (phone()) {
                        <span class="box" [class]="card.tone" aria-hidden="true">
                            <span class="material-symbols-outlined text-[20px]" data-testid="feature-icon">{{
                                card.icon
                            }}</span>
                        </span>
                        <div class="min-w-0">
                            <h3 class="font-headline text-title-md text-on-surface">{{ card.title }}</h3>
                            <p class="text-body-md text-on-surface-variant">{{ card.text }}</p>
                        </div>
                    } @else {
                        <span
                            class="material-symbols-outlined text-[20px] text-primary"
                            data-testid="feature-icon"
                            aria-hidden="true"
                            >{{ card.icon }}</span
                        >
                        <h2 class="font-label text-title-md text-on-surface">{{ card.title }}</h2>
                        <p class="text-body-md text-on-surface-variant text-pretty">{{ card.text }}</p>
                    }
                </li>
            }
        </ul>
    `,
})
export class FeatureCardsComponent {
    readonly phone = input.required<boolean>();

    protected readonly cards = computed(() => (this.phone() ? PHONE_CARDS : DESKTOP_CARDS));
}
