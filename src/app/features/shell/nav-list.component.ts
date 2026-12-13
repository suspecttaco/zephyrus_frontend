import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { RouterLink, RouterLinkActive, type IsActiveMatchOptions } from "@angular/router";
import type { NavItem } from "./nav-items";

// El inicio y los destinos exactos siguen activos con cualquier query (`?dias=7`, `?pagina=2`), pero no en `/movimientos/nuevo`.
const EXACT: IsActiveMatchOptions = {
    paths: "exact",
    queryParams: "ignored",
    fragment: "ignored",
    matrixParams: "ignored",
};
const SUBSET: IsActiveMatchOptions = {
    paths: "subset",
    queryParams: "subset",
    fragment: "ignored",
    matrixParams: "ignored",
};

@Component({
    selector: "zx-nav-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, RouterLinkActive],
    host: { class: "block" },
    template: `
        <ul class="m-0 flex list-none flex-col gap-gutter-xs p-0">
            @for (item of items(); track item.id) {
                <li>
                    <a
                        #link="routerLinkActive"
                        routerLinkActive
                        ariaCurrentWhenActive="page"
                        class="flex min-h-11 items-center gap-gutter-md rounded px-gutter-md font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [class]="
                            link.isActive
                                ? 'bg-surface-container-low text-primary'
                                : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                        "
                        [routerLink]="'/' + item.path"
                        [routerLinkActiveOptions]="item.path === '' || item.exact ? exactOptions : subsetOptions"
                        (click)="activated.emit()"
                    >
                        <span class="material-symbols-outlined text-title-lg" aria-hidden="true">{{ item.icon }}</span>
                        <span class="min-w-0 truncate">{{ item.label }}</span>
                    </a>
                </li>
            }
        </ul>
    `,
})
export class NavListComponent {
    protected readonly exactOptions = EXACT;
    protected readonly subsetOptions = SUBSET;
    readonly items = input.required<readonly NavItem[]>();
    readonly activated = output();
}
