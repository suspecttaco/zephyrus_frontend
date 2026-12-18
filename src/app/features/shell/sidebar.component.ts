import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { NavListComponent } from "./nav-list.component";
import type { NavItem } from "./nav-items";
import { SHELL_TEXTS } from "./shell-texts";
import { UserBlockComponent } from "./user-block.component";

@Component({
    selector: "zx-sidebar",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NavListComponent, UserBlockComponent],
    host: {
        class: "zx-below-banner-top zx-below-banner-height hidden lg:flex w-60 shrink-0 sticky top-0 h-dvh flex-col gap-gutter-md border-r border-outline-variant bg-surface p-gutter-md",
    },
    template: `
        <div class="flex items-center gap-gutter-sm px-gutter-sm">
            <div class="flex h-9 w-9 items-center justify-center rounded bg-primary text-on-primary">
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">account_balance_wallet</span>
            </div>
            <span class="font-headline text-headline-md text-on-surface">{{ texts.brand }}</span>
        </div>
        <nav class="min-h-0 flex-1 overflow-y-auto" [attr.aria-label]="texts.mainNavigation">
            <zx-nav-list [items]="items()" />
        </nav>
        <div class="border-t border-outline-variant pt-gutter-md">
            <zx-user-block />
        </div>
    `,
})
export class SidebarComponent {
    readonly items = input.required<readonly NavItem[]>();
    protected readonly texts = SHELL_TEXTS;
}
