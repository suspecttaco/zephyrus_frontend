import { Dialog } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { bottomTabs, type NavItem } from "./nav-items";
import { openMoreSheet } from "./more-sheet.component";
import { SHELL_TEXTS } from "./shell-texts";

const TAB =
    "relative flex min-h-11 flex-col items-center justify-center gap-0.5 font-label text-label-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-bottom-nav",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: {
        class: "zx-bottom-nav fixed inset-x-0 bottom-0 z-30 block border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden",
    },
    template: `
        <nav [attr.aria-label]="texts.mobileNavigation" class="relative grid h-16 grid-cols-5">
            <span
                data-testid="bottom-nav-indicator"
                class="pointer-events-none absolute left-0 top-0 h-0.5 w-1/5 bg-primary transition-[transform,opacity] duration-surface-enter ease-surface-enter"
                aria-hidden="true"
                [style.transform]="indicatorShift()"
                [style.opacity]="activeIndex() < 0 ? 0 : 1"
            ></span>
            @for (item of tabs(); track item.id) {
                <a
                    [class]="tabClass(isActive(item.id))"
                    [attr.aria-current]="isActive(item.id) ? 'page' : null"
                    [routerLink]="'/' + item.path"
                >
                    <span
                        class="material-symbols-outlined text-title-lg"
                        [class.material-symbols-outlined--filled]="isActive(item.id)"
                        aria-hidden="true"
                        >{{ item.icon }}</span
                    >
                    {{ tabLabel(item) }}
                </a>
            }
            <button
                type="button"
                aria-haspopup="dialog"
                [class]="tabClass(isActive('more'))"
                [attr.aria-expanded]="sheetOpen() ? 'true' : 'false'"
                [attr.aria-current]="isActive('more') ? 'page' : null"
                (click)="openSheet()"
            >
                <span
                    class="material-symbols-outlined text-title-lg"
                    [class.material-symbols-outlined--filled]="isActive('more')"
                    aria-hidden="true"
                    >apps</span
                >
                {{ texts.more }}
            </button>
        </nav>
    `,
})
export class BottomNavComponent {
    private readonly dialog = inject(Dialog);
    private readonly injector = inject(Injector);
    private readonly url = currentUrl();

    readonly items = input.required<readonly NavItem[]>();

    protected readonly texts = SHELL_TEXTS;
    protected readonly sheetOpen = signal(false);
    protected readonly tabs = computed(() => bottomTabs(this.items()));
    protected readonly state = computed(() => activeIds(this.items(), this.url()));
    protected readonly activeIndex = computed(() => {
        const tab = this.state().tab;
        if (tab === "more") {
            return this.tabs().length;
        }
        return this.tabs().findIndex((item) => item.id === tab);
    });

    protected readonly indicatorShift = computed(() => `translateX(${String(Math.max(this.activeIndex(), 0) * 100)}%)`);

    protected isActive(id: string): boolean {
        return this.state().tab === id;
    }

    protected tabLabel(item: NavItem): string {
        return item.id === "household" ? SHELL_TEXTS.household : item.label;
    }

    protected tabClass(active: boolean): string {
        return `${TAB} ${active ? "text-primary" : "text-on-surface-variant"}`;
    }

    protected openSheet(): void {
        if (this.sheetOpen()) {
            return;
        }
        this.sheetOpen.set(true);
        openMoreSheet(this.dialog, this.injector, this.items()).closed.subscribe(() => {
            this.sheetOpen.set(false);
        });
    }
}
