import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LegalLinksComponent } from "@app/shared/legal-links/legal-links.component";
import { showCard } from "./scroll";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const DESKTOP_STEPS = [
    {
        kicker: "01 · PRIVADO",
        title: "Cuentas, tarjetas y pagos",
        text: "Controla tus cuentas de débito, fechas de corte, compras a plazos y pagos recurrentes con total discreción.",
    },
    {
        kicker: "02 · COMPARTIDO",
        title: "Grupos, balances y listas",
        text: "Divide gastos por partes iguales o porcentajes, revisa quién debe a quién y coordina listas de compras.",
    },
    {
        kicker: "03 · VISIÓN",
        title: "Presupuestos e inversiones",
        text: "Define límites mensuales por categoría, sigue las inversiones del hogar y consulta reportes claros.",
    },
] as const;

const PHONE_STEPS = [
    {
        kicker: "01 · PRIVADO",
        title: "Tu espacio personal primero",
        text: "Registra tus cuentas de débito, crédito y efectivo con total independencia.",
    },
    {
        kicker: "02 · COMPARTIDO",
        title: "Gastos del hogar sin fricción",
        text: "Comparte solo lo que decidas con tu grupo familiar y mantén balances transparentes.",
    },
    {
        kicker: "03 · VISIÓN",
        title: "Reportes y presupuestos claros",
        text: "Visualiza en qué se va el dinero cada mes con categorías y alertas oportunas.",
    },
] as const;

@Component({
    selector: "zx-landing-sections",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [LegalLinksComponent, RouterLink],
    host: { class: "block", "[class.zxa-more-phone]": "phone()" },
    styleUrl: "./landing-sections.component.css",
    template: `
        @if (phone()) {
            <section id="como-funciona" tabindex="-1" class="focus:outline-none stack">
                <div>
                    <p class="text-label-md uppercase tracking-wider text-primary">Cómo funciona</p>
                    <h2 class="mt-1 font-headline text-headline-md text-on-surface">
                        Pensado para la vida real del hogar
                    </h2>
                </div>
                @for (step of steps(); track step.kicker) {
                    <article class="rounded-lg border border-outline-variant bg-surface">
                        <span class="font-mono text-label-md text-primary">{{ step.kicker }}</span>
                        <h3 class="font-headline text-title-md text-on-surface">{{ step.title }}</h3>
                        <p class="text-body-md text-on-surface-variant">{{ step.text }}</p>
                    </article>
                }
            </section>
            <section
                id="privacidad"
                tabindex="-1"
                class="focus:outline-none banner stack rounded-lg border bg-primary-container"
            >
                <p class="text-label-md uppercase tracking-wider text-on-primary-container">Privacidad</p>
                <h2 class="font-headline text-headline-md text-on-primary-container">
                    Tu información financiera permanece tuya
                </h2>
                <a
                    class="cta rounded-lg bg-primary font-label text-label-lg text-on-primary ${FOCUS}"
                    [routerLink]="[]"
                    [queryParams]="{ modo: 'registro' }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    (click)="card()"
                    >Crear cuenta gratis</a
                >
            </section>
            <footer class="mini border-t border-outline-variant text-body-md text-on-surface-variant">
                <p class="font-medium text-on-surface">Zephyrus · Finanzas personales y del hogar</p>
                <div class="links">
                    <a
                        class="rounded font-semibold text-primary ${FOCUS}"
                        [routerLink]="[]"
                        [queryParams]="{ modo: null }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        (click)="card()"
                        >Iniciar sesión</a
                    >
                    <a
                        class="rounded font-semibold text-on-surface-variant ${FOCUS}"
                        [routerLink]="[]"
                        [queryParams]="{ modo: 'registro' }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        (click)="card()"
                        >Crear cuenta</a
                    >
                </div>
                <zx-legal-links />
            </footer>
        } @else {
            <section
                id="como-funciona"
                tabindex="-1"
                class="focus:outline-none border-t border-outline-variant bg-surface"
            >
                <div class="wide">
                    <div class="intro">
                        <h2 class="font-headline text-headline-md text-on-surface">
                            Pensado para la vida real del hogar
                        </h2>
                        <p class="text-body-md text-on-surface-variant text-pretty">
                            Separa con naturalidad tus finanzas personales de las cuentas que compartes con tu familia o
                            roomies.
                        </p>
                    </div>
                    <div class="steps">
                        @for (step of steps(); track step.kicker) {
                            <article class="rounded-lg border border-outline-variant bg-background">
                                <span class="font-mono text-label-md text-primary tabular-nums">{{ step.kicker }}</span>
                                <h3 class="font-label text-title-md text-on-surface">{{ step.title }}</h3>
                                <p class="text-body-md text-on-surface-variant text-pretty">{{ step.text }}</p>
                            </article>
                        }
                    </div>
                </div>
            </section>
            <section id="privacidad" tabindex="-1" class="focus:outline-none border-t border-outline-variant">
                <div class="wide privacy">
                    <div class="intro">
                        <h2 class="font-headline text-headline-md text-on-surface">
                            Tu información financiera permanece tuya
                        </h2>
                        <p class="text-body-md text-on-surface-variant text-pretty">
                            Solo tú decides qué gastos compartes en un grupo. Cada cuenta nueva inicia con rol de
                            Miembro y tú decides si tu sesión se mantiene.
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
                    <span class="font-label text-label-md text-on-surface-variant"
                        >Zephyrus · Finanzas personales y del hogar</span
                    >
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
        }
    `,
})
export class LandingSectionsComponent {
    readonly phone = input.required<boolean>();

    protected readonly steps = computed(() => (this.phone() ? PHONE_STEPS : DESKTOP_STEPS));
    protected readonly card = showCard;
}
