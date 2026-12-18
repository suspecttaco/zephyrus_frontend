import { ChangeDetectionStrategy, Component, output } from "@angular/core";
import { IconButtonComponent } from "@app/shared";
import { NotificationBellComponent } from "./notification-bell.component";
import { SHELL_TEXTS } from "./shell-texts";

// En móvil no hay barra: el botón de menú y la campana flotan sobre el contenido. En escritorio es la barra de siempre.
@Component({
    selector: "zx-app-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [IconButtonComponent, NotificationBellComponent],
    host: { class: "block" },
    template: `
        <header
            class="zx-below-banner-top pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-gutter-md pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] lg:pointer-events-auto lg:static lg:z-auto lg:border-b lg:border-outline-variant lg:bg-surface lg:px-gutter-xl lg:py-gutter-sm lg:pt-gutter-sm"
        >
            <button
                zxIconButton
                type="button"
                aria-haspopup="dialog"
                class="pointer-events-auto max-lg:rounded-full lg:hidden"
                [label]="texts.openMenu"
                (click)="menuRequested.emit()"
            >
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">menu</span>
            </button>
            <!-- La cabecera móvil ignora el puntero: lo que se proyecte aquí necesita pointer-events-auto. -->
            <div data-testid="household-slot" class="flex min-w-0 flex-1 items-center">
                <ng-content select="[zxHouseholdSlot]" />
            </div>
            <zx-notification-bell class="pointer-events-auto max-lg:[&>button]:rounded-full" />
        </header>
    `,
})
export class AppHeaderComponent {
    readonly menuRequested = output();

    protected readonly texts = SHELL_TEXTS;
}
