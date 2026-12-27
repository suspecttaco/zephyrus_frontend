import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { BrandMarkComponent } from "@app/shared/brand/brand-mark.component";
import { jumpTo, showCard, toTop } from "./scroll";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const LINK = `pill font-label text-label-lg text-on-surface-variant hover:text-on-surface ${FOCUS}`;

@Component({
    selector: "zx-public-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BrandMarkComponent, RouterLink],
    host: { class: "zx-below-banner-top block border-b border-outline-variant bg-surface" },
    styleUrl: "./public-header.component.css",
    template: `
        <header>
            <a
                class="brand rounded ${FOCUS}"
                aria-label="Zaldeo Inicio"
                [routerLink]="[]"
                [queryParams]="{ modo: null }"
                queryParamsHandling="merge"
                [replaceUrl]="true"
                (click)="top()"
            >
                <zx-brand-mark [size]="30" />
                <span class="font-headline text-headline-md tracking-tight text-on-surface">Zaldeo</span>
            </a>
            <nav aria-label="Navegación pública">
                <a class="section ${LINK}" href="/acceso#como-funciona" (click)="jump($event, 'como-funciona')"
                    >Cómo funciona</a
                >
                <a class="section wide ${LINK}" href="/acceso#equilibrio" (click)="jump($event, 'equilibrio')"
                    >Equilibrio</a
                >
                <a class="section ${LINK}" href="/acceso#privacidad" (click)="jump($event, 'privacidad')">Privacidad</a>
                <a
                    class="access ${LINK}"
                    [routerLink]="[]"
                    [queryParams]="{ modo: 'registro' }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    (click)="card()"
                    >Crear cuenta</a
                >
                <a
                    class="access filled pill bg-primary font-label text-label-lg text-on-primary hover:opacity-95 ${FOCUS}"
                    [routerLink]="[]"
                    [queryParams]="{ modo: null }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    (click)="card()"
                    >Iniciar sesión</a
                >
            </nav>
        </header>
    `,
})
export class PublicHeaderComponent {
    protected readonly jump = jumpTo;
    protected readonly top = toTop;
    protected readonly card = showCard;
}
