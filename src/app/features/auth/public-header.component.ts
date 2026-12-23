import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { jumpTo, toTop } from "./scroll";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-public-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: {
        class: "zx-below-banner-top block border-b border-outline-variant",
        "[class.zxa-bar-phone]": "phone()",
        "[class.bg-surface]": "!phone()",
    },
    styleUrl: "./public-header.component.css",
    template: `
        <header>
            <a
                class="brand rounded ${FOCUS}"
                [routerLink]="[]"
                [queryParams]="{ modo: null }"
                queryParamsHandling="merge"
                [replaceUrl]="true"
                (click)="top()"
            >
                <span class="mark bg-primary font-headline text-title-lg text-on-primary" aria-hidden="true">Z</span>
                @if (phone()) {
                    <span class="truncate font-headline text-title-lg text-on-surface">Zephyrus</span>
                } @else {
                    <span class="font-headline text-headline-md tracking-tight text-on-surface">Zephyrus</span>
                }
            </a>
            @if (register()) {
                <a
                    class="pill font-label text-label-lg text-on-surface ${FOCUS}"
                    [class]="
                        phone()
                            ? 'bg-surface-container'
                            : 'border border-outline-variant bg-surface hover:bg-surface-container'
                    "
                    [routerLink]="[]"
                    [queryParams]="{ modo: null }"
                    queryParamsHandling="merge"
                    [replaceUrl]="true"
                    (click)="top()"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>Volver a inicio</span>
                </a>
            } @else {
                <nav aria-label="Navegación pública">
                    @if (!phone()) {
                        <a
                            class="pill text font-label text-label-lg text-on-surface-variant hover:text-on-surface ${FOCUS}"
                            href="/acceso#como-funciona"
                            (click)="jump($event, 'como-funciona')"
                            >Cómo funciona</a
                        >
                        <a
                            class="pill text font-label text-label-lg text-on-surface-variant hover:text-on-surface ${FOCUS}"
                            href="/acceso#privacidad"
                            (click)="jump($event, 'privacidad')"
                            >Privacidad</a
                        >
                    }
                    <a
                        class="pill font-label text-label-lg ${FOCUS}"
                        [class]="
                            phone()
                                ? 'text text-on-surface-variant hover:text-on-surface'
                                : 'border border-outline-variant bg-surface text-on-surface hover:bg-surface-container'
                        "
                        [routerLink]="[]"
                        [queryParams]="{ modo: 'registro' }"
                        queryParamsHandling="merge"
                        [replaceUrl]="true"
                        (click)="top()"
                        >Crear cuenta</a
                    >
                    <a
                        class="pill bg-primary font-label text-label-lg text-on-primary hover:opacity-95 ${FOCUS}"
                        href="/acceso#acceso-card"
                        (click)="jump($event, 'acceso-card')"
                        >Iniciar sesión</a
                    >
                </nav>
            }
        </header>
    `,
})
export class PublicHeaderComponent {
    readonly register = input.required<boolean>();
    readonly phone = input.required<boolean>();

    protected readonly jump = jumpTo;
    protected readonly top = toTop;
}
