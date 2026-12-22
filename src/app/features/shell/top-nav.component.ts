import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { barLinks, topLinks, type NavItem } from "./nav-items";
import { SHELL_TEXTS } from "./shell-texts";

const LINK =
    "inline-flex min-h-11 items-center rounded-full px-3 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-top-nav",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block min-w-0" },
    template: `
        <nav [attr.aria-label]="texts.mainNavigation">
            <ul class="m-0 flex list-none items-center gap-gutter-xs p-0">
                @for (item of links().leading; track item.id) {
                    <li>
                        <a
                            [class]="linkClass(state().ids.has(item.id))"
                            [attr.aria-current]="state().ids.has(item.id) ? 'page' : null"
                            [routerLink]="'/' + item.path"
                            >{{ item.label }}</a
                        >
                    </li>
                }
                @for (link of bar(); track link.id) {
                    <li>
                        <a
                            [class]="linkClass(state().menus.has(link.id))"
                            [attr.aria-current]="state().menus.has(link.id) ? 'page' : null"
                            [routerLink]="'/' + link.path"
                            [attr.data-testid]="'nav-' + link.id"
                            >{{ link.label }}</a
                        >
                    </li>
                }
                @for (item of links().trailing; track item.id) {
                    <li>
                        <a
                            [class]="linkClass(state().ids.has(item.id))"
                            [attr.aria-current]="state().ids.has(item.id) ? 'page' : null"
                            [routerLink]="'/' + item.path"
                            >{{ item.label }}</a
                        >
                    </li>
                }
            </ul>
        </nav>
    `,
})
export class TopNavComponent {
    readonly items = input.required<readonly NavItem[]>();

    protected readonly texts = SHELL_TEXTS;
    private readonly url = currentUrl();
    protected readonly links = computed(() => topLinks(this.items()));
    protected readonly bar = computed(() => barLinks(this.items()));
    protected readonly state = computed(() => activeIds(this.items(), this.url()));

    protected linkClass(active: boolean): string {
        return `${LINK} ${
            active ? "bg-surface-container text-on-surface" : "text-on-surface-variant hover:text-on-surface"
        }`;
    }
}
