import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BrandMarkComponent } from "@app/shared/brand/brand-mark.component";
import { LegalLinksComponent } from "@app/shared/legal-links/legal-links.component";
import { BrandVoiceComponent } from "./brand-voice.component";
import { showCard } from "./scroll";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const STEPS = [
    {
        kicker: "01 · PRIVADO",
        tone: "text-primary",
        title: "Cuentas, tarjetas y pagos",
        text: "Controla tus cuentas de débito, fechas de corte, compras a plazos y pagos recurrentes con total discreción.",
    },
    {
        kicker: "02 · BALANZA DUAL",
        tone: "text-secondary",
        title: "Grupos, saldos y listas",
        text: "Registra gastos compartidos, calcula quién debe a quién en tiempo real y coordina listas de compras del hogar.",
    },
    {
        kicker: "03 · VISIÓN",
        tone: "text-primary",
        title: "Presupuestos e inversiones",
        text: "Define límites mensuales por categoría, sigue las inversiones del hogar y consulta reportes editoriales claros.",
    },
] as const;

@Component({
    selector: "zx-landing-sections",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BrandMarkComponent, BrandVoiceComponent, LegalLinksComponent, RouterLink],
    host: { class: "block" },
    styleUrl: "./landing-sections.component.css",
    template: `
        <section
            id="como-funciona"
            tabindex="-1"
            class="zx-content-in focus:outline-none border-t border-outline-variant bg-surface"
        >
            <div class="wide">
                <div class="intro">
                    <h2 class="font-headline text-headline-md text-on-surface">Diseñado para la convivencia real</h2>
                    <p class="text-body-md text-on-surface-variant text-pretty">
                        Separa con naturalidad tus finanzas individuales de los gastos compartidos con tu pareja,
                        familia o roomies.
                    </p>
                </div>
                <div class="steps">
                    @for (step of steps; track step.kicker) {
                        <article class="rounded-lg border border-outline-variant bg-background">
                            <span class="font-mono text-label-md tabular-nums" [class]="step.tone">{{
                                step.kicker
                            }}</span>
                            <h3 class="font-label text-title-md text-on-surface">{{ step.title }}</h3>
                            <p class="text-body-md text-on-surface-variant text-pretty">{{ step.text }}</p>
                        </article>
                    }
                </div>
            </div>
        </section>
        <zx-brand-voice />
        <section id="privacidad" tabindex="-1" class="zx-content-in focus:outline-none border-t border-outline-variant">
            <div class="wide privacy">
                <div class="intro">
                    <h2 class="font-headline text-headline-md text-on-surface">
                        Tu información financiera permanece tuya
                    </h2>
                    <p class="text-body-md text-on-surface-variant text-pretty">
                        Solo tú decides qué gastos compartes en un grupo. Cada cuenta nueva inicia con rol de Miembro y
                        tú decides si tu sesión se mantiene.
                    </p>
                </div>
                <a
                    class="cta rounded-full bg-primary-container font-label text-label-lg text-on-primary-container hover:opacity-90 ${FOCUS}"
                    [routerLink]="[]"
                    [queryParams]="{ modo: 'registro' }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    (click)="card()"
                    >Crear cuenta gratis</a
                >
            </div>
        </section>
        <footer class="border-t border-outline-variant bg-surface">
            <div class="wide foot">
                <div class="signature">
                    <zx-brand-mark [size]="20" />
                    <span class="font-label text-label-md text-on-surface-variant"
                        >Zaldeo · Dos partes en equilibrio</span
                    >
                </div>
                <div class="links">
                    <a
                        class="rounded font-label text-label-md text-on-surface-variant hover:text-on-surface ${FOCUS}"
                        [routerLink]="[]"
                        [queryParams]="{ modo: null }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        (click)="card()"
                        >Iniciar sesión</a
                    >
                    <a
                        class="rounded font-label text-label-md text-primary hover:underline ${FOCUS}"
                        [routerLink]="[]"
                        [queryParams]="{ modo: 'registro' }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        (click)="card()"
                        >Crear cuenta</a
                    >
                </div>
            </div>
            <zx-legal-links />
        </footer>
    `,
})
export class LandingSectionsComponent {
    protected readonly steps = STEPS;
    protected readonly card = showCard;
}
