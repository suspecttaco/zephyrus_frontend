import { ChangeDetectionStrategy, Component } from "@angular/core";

const CARDS = [
    {
        icon: "lock",
        tone: "text-primary",
        title: "Cuentas privadas",
        text: "Tus saldos y tarjetas personales nunca se mezclan ni se muestran al grupo.",
    },
    {
        icon: "balance",
        tone: "text-secondary",
        title: "Balanza justa",
        text: "Divide por partes iguales o porcentajes y liquida diferencias en un paso.",
    },
    {
        icon: "event_note",
        tone: "text-primary",
        title: "Cortes serenos",
        text: "Anticipa fechas de corte, compras a plazos y límites antes de fin de mes.",
    },
] as const;

@Component({
    selector: "zx-feature-cards",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    styleUrl: "./feature-cards.component.css",
    template: `
        <ul>
            @for (card of cards; track card.title) {
                <li class="rounded-lg border border-outline-variant bg-surface">
                    <span
                        class="material-symbols-outlined text-[20px]"
                        [class]="card.tone"
                        data-testid="feature-icon"
                        aria-hidden="true"
                        >{{ card.icon }}</span
                    >
                    <h2 class="font-label text-title-md text-on-surface">{{ card.title }}</h2>
                    <p class="text-body-md text-on-surface-variant text-pretty">{{ card.text }}</p>
                </li>
            }
        </ul>
    `,
})
export class FeatureCardsComponent {
    protected readonly cards = CARDS;
}
