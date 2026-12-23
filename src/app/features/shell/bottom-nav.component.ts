import { Dialog } from "@angular/cdk/dialog";
import { OVERLAY_DEFAULT_CONFIG } from "@angular/cdk/overlay";
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { bottomTabs, type NavItem } from "./nav-items";
import { openMoreSheet } from "./more-sheet.component";
import { SHELL_TEXTS } from "./shell-texts";

const TAB =
    "relative flex min-h-11 flex-col items-center justify-center gap-0.5 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";

@Component({
    selector: "zx-bottom-nav",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    // Como popover la hoja iría a la capa superior del navegador y taparía la barra pese al z-index.
    providers: [Dialog, { provide: OVERLAY_DEFAULT_CONFIG, useValue: { usePopover: false } }],
    host: {
        class: "zx-bottom-nav fixed inset-x-0 bottom-0 z-30 block border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden",
        // Con la hoja «Más» abierta la barra queda por encima del velo del CDK (z-index 1000).
        "[style.zIndex]": "sheetOpen() ? 1001 : null",
    },
    template: `
        <nav [attr.aria-label]="texts.mobileNavigation" class="relative grid h-[calc(4rem-1px)] grid-cols-5">
            @for (item of tabs(); track item.id) {
                <a
                    [class]="tabClass(isActive(item.id))"
                    [attr.aria-current]="isActive(item.id) ? 'page' : null"
                    [routerLink]="'/' + item.path"
                    (click)="closeSheet()"
                >
                    <span
                        class="material-symbols-outlined text-[20px]"
                        [class.material-symbols-outlined--filled]="isActive(item.id)"
                        aria-hidden="true"
                        >{{ item.icon }}</span
                    >
                    <span class="font-label text-label-sm">{{ tabLabel(item) }}</span>
                </a>
            }
            <button
                type="button"
                aria-haspopup="dialog"
                [class]="tabClass(isActive('more'))"
                [attr.aria-expanded]="sheetOpen() ? 'true' : 'false'"
                [attr.aria-current]="isActive('more') ? 'page' : null"
                (click)="toggleSheet()"
            >
                <span
                    class="material-symbols-outlined text-[20px]"
                    [class.material-symbols-outlined--filled]="isActive('more')"
                    aria-hidden="true"
                    >apps</span
                >
                <span class="font-label text-label-sm">{{ texts.more }}</span>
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
    private sheet: ReturnType<typeof openMoreSheet> | null = null;
    protected readonly tabs = computed(() => bottomTabs(this.items()));
    protected readonly state = computed(() => activeIds(this.items(), this.url()));
    protected isActive(id: string): boolean {
        return this.sheetOpen() ? id === "more" : this.state().tab === id;
    }

    protected tabLabel(item: NavItem): string {
        return item.id === "household" ? SHELL_TEXTS.household : item.label;
    }

    protected tabClass(active: boolean): string {
        return `${TAB} ${active ? "text-primary" : "text-on-surface-variant"}`;
    }

    protected toggleSheet(): void {
        if (this.sheetOpen()) {
            this.closeSheet();
            return;
        }
        this.sheetOpen.set(true);
        this.sheet = openMoreSheet(this.dialog, this.injector, this.items());
        this.sheet.closed.subscribe(() => {
            this.sheetOpen.set(false);
        });
    }

    protected closeSheet(): void {
        if (this.sheetOpen()) {
            this.sheet?.componentInstance?.close();
        }
    }
}
