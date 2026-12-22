import { ChangeDetectionStrategy, Component, ElementRef, input, model, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { PopoverComponent } from "@app/shared";
import type { NavItem } from "./nav-items";

export interface NavMenuGroup {
    label?: string;
    items: readonly NavItem[];
}

@Component({
    selector: "zx-nav-menu",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [PopoverComponent, RouterLink],
    host: { class: "inline-flex" },
    template: `
        <button
            #trigger
            type="button"
            aria-haspopup="dialog"
            class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full px-3 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [class]="
                active() ? 'bg-surface-container text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
            "
            [attr.aria-current]="active() ? 'true' : null"
            (click)="open.set(!open())"
        >
            {{ title() }}
            <span
                class="material-symbols-outlined text-title-lg transition-transform duration-state-change"
                [class.rotate-180]="open()"
                aria-hidden="true"
                >expand_more</span
            >
        </button>
        <zx-popover
            [(open)]="open"
            [origin]="origin().nativeElement"
            [label]="label()"
            align="start"
            focusTarget="first"
        >
            <div class="flex w-60 flex-col gap-gutter-xs" role="presentation" (keydown)="onKeydown($event)">
                @for (group of groups(); track $index) {
                    @if (group.label !== undefined) {
                        <p
                            class="mt-gutter-xs border-t border-outline-variant px-gutter-sm pt-gutter-sm font-label text-label-md text-on-surface-variant"
                        >
                            {{ group.label }}
                        </p>
                    }
                    @for (item of group.items; track item.id) {
                        <a
                            class="flex min-h-11 items-center gap-gutter-sm rounded-md px-gutter-sm font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [class]="
                                activeIds().has(item.id)
                                    ? 'bg-surface-container text-on-surface'
                                    : 'text-on-surface hover:bg-surface-container-low'
                            "
                            [attr.aria-current]="activeIds().has(item.id) ? 'page' : null"
                            [routerLink]="'/' + item.path"
                            [queryParams]="item.query"
                            (click)="open.set(false)"
                        >
                            <span
                                class="material-symbols-outlined shrink-0 text-title-lg"
                                [class]="activeIds().has(item.id) ? 'text-primary' : 'text-on-surface-variant'"
                                aria-hidden="true"
                                >{{ item.icon }}</span
                            >
                            <span class="min-w-0 truncate">{{ item.label }}</span>
                        </a>
                    }
                }
            </div>
        </zx-popover>
    `,
})
export class NavMenuComponent {
    readonly title = input.required<string>();
    readonly label = input.required<string>();
    readonly groups = input.required<readonly NavMenuGroup[]>();
    readonly active = input(false);
    readonly activeIds = input<ReadonlySet<string>>(new Set());
    readonly open = model(false);

    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });

    protected onKeydown(event: KeyboardEvent): void {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
            return;
        }
        const links = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("a")];
        if (links.length === 0) {
            return;
        }
        event.preventDefault();
        const index = links.indexOf(document.activeElement as HTMLElement);
        const next =
            event.key === "Home"
                ? 0
                : event.key === "End"
                  ? links.length - 1
                  : event.key === "ArrowDown"
                    ? (index + 1) % links.length
                    : (index - 1 + links.length) % links.length;
        links[next]?.focus();
    }
}
