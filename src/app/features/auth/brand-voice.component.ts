import { ChangeDetectionStrategy, Component } from "@angular/core";
import { BrandMarkComponent } from "@app/shared/brand/brand-mark.component";

const FIGURES = [
    { value: "100%", label: "Privacidad individual" },
    { value: "2 vías", label: "Saldo en equilibrio" },
    { value: "1 clic", label: "Para quedar a mano" },
] as const;

@Component({
    selector: "zx-brand-voice",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BrandMarkComponent],
    host: { class: "block" },
    styleUrl: "./brand-voice.component.css",
    template: `
        <section id="equilibrio" tabindex="-1" class="zx-content-in focus:outline-none">
            <div class="wide">
                <div class="voice">
                    <div class="kicker">
                        <zx-brand-mark [size]="28" [inverted]="true" />
                        <span class="font-label text-label-md">Voz de marca · Clara, serena, justa</span>
                    </div>
                    <h2 class="font-headline text-headline-md text-balance">
                        Sin jerga bancaria ni alarmas estridentes.
                    </h2>
                    <p class="text-body-md text-pretty">
                        Zaldeo traduce los movimientos de cada semana en un lenguaje tranquilo y transparente para que
                        hablar de dinero en casa deje de ser incómodo.
                    </p>
                </div>
                <ul>
                    @for (figure of figures; track figure.value) {
                        <li class="rounded-lg">
                            <span class="value font-mono text-title-lg tabular-nums">{{ figure.value }}</span>
                            <span class="label font-label text-label-sm">{{ figure.label }}</span>
                        </li>
                    }
                </ul>
            </div>
        </section>
    `,
})
export class BrandVoiceComponent {
    protected readonly figures = FIGURES;
}
