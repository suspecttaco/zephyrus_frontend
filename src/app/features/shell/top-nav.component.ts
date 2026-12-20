import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { menuOf, topLinks, type NavItem } from "./nav-items";
import { NavMenuComponent, type NavMenuGroup } from "./nav-menu.component";
import { SHELL_TEXTS } from "./shell-texts";

type MenuName = "pagos" | "hogar";

const LINK =
    "inline-flex min-h-11 items-center rounded-full px-3 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-top-nav",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NavMenuComponent, RouterLink],
    host: { class: "block min-w-0" },
    template: `
        <nav [attr.aria-label]="texts.mainNavigation">
            <ul class="m-0 flex list-none items-center gap-gutter-xs p-0">
                @for (item of links().leading; track item.id) {
                    <li>
                        <a
                            [class]="linkClass(item)"
                            [attr.aria-current]="state().ids.has(item.id) ? 'page' : null"
                            [routerLink]="'/' + item.path"
                            >{{ item.label }}</a
                        >
                    </li>
                }
                @if (payments().length > 0) {
                    <li>
                        <zx-nav-menu
                            [title]="texts.payments"
                            [label]="texts.menuPayments"
                            [groups]="paymentGroups()"
                            [active]="state().menus.has('pagos')"
                            [activeIds]="state().ids"
                            [open]="opened() === 'pagos'"
                            (openChange)="setOpen('pagos', $event)"
                        />
                    </li>
                }
                @if (household().length > 0) {
                    <li>
                        <zx-nav-menu
                            [title]="texts.household"
                            [label]="texts.menuHousehold"
                            [groups]="householdGroups()"
                            [active]="state().menus.has('hogar')"
                            [activeIds]="state().ids"
                            [open]="opened() === 'hogar'"
                            (openChange)="setOpen('hogar', $event)"
                        />
                    </li>
                }
                @for (item of links().trailing; track item.id) {
                    <li>
                        <a
                            [class]="linkClass(item)"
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
    protected readonly opened = signal<MenuName | null>(null);
    protected readonly links = computed(() => topLinks(this.items()));
    protected readonly payments = computed(() => menuOf(this.items(), "pagos"));
    protected readonly household = computed(() => menuOf(this.items(), "hogar"));
    protected readonly paymentGroups = computed<NavMenuGroup[]>(() => [{ items: this.payments() }]);
    protected readonly householdGroups = computed<NavMenuGroup[]>(() => {
        const tracking = menuOf(this.items(), "seguimiento");
        return [
            { items: this.household() },
            ...(tracking.length > 0 ? [{ label: SHELL_TEXTS.tracking, items: tracking }] : []),
        ];
    });
    protected readonly state = computed(() => activeIds(this.items(), this.url()));

    protected linkClass(item: NavItem): string {
        return `${LINK} ${
            this.state().ids.has(item.id)
                ? "bg-surface-container text-on-surface"
                : "text-on-surface-variant hover:text-on-surface"
        }`;
    }

    protected setOpen(menu: MenuName, open: boolean): void {
        this.opened.update((current) => (open ? menu : current === menu ? null : current));
    }
}
