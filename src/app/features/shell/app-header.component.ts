import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { HeaderContext } from "@app/shared";
import { BrandMarkComponent } from "@app/shared/brand/brand-mark.component";
import { AccountMenuComponent } from "./account-menu.component";
import { HeaderRefreshComponent } from "./header-refresh.component";
import type { NavItem } from "./nav-items";
import { NotificationBellComponent } from "./notification-bell.component";
import { RegisterMenuComponent } from "./register-menu.component";
import { SHELL_TEXTS } from "./shell-texts";
import { TopNavComponent } from "./top-nav.component";

const ICON_ACTION =
    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const ACTION =
    "inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-3.5 font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";

// La cabecera de escritorio mide lo mismo en todas las rutas (max-w-content) aunque el contenido de la página sea más ancho; en móvil es una barra compacta con el título del destino.
@Component({
    selector: "zx-app-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountMenuComponent,
        BrandMarkComponent,
        HeaderRefreshComponent,
        NotificationBellComponent,
        RegisterMenuComponent,
        RouterLink,
        TopNavComponent,
    ],
    host: { class: "contents" },
    template: `
        <header
            class="zx-below-banner-top sticky top-0 z-30 border-b border-outline-variant bg-surface pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]"
        >
            <div
                data-testid="header-desktop"
                class="mx-auto hidden h-16 w-full max-w-content items-center justify-between gap-gutter-md lg:flex lg:px-gutter-md xl:px-gutter-xl"
            >
                <div class="flex min-w-0 items-center gap-gutter-md">
                    <a
                        routerLink="/"
                        class="flex shrink-0 items-center gap-gutter-sm rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [attr.aria-label]="texts.homeLink"
                    >
                        <zx-brand-mark [size]="30" />
                        <span class="hidden font-headline text-headline-md text-on-surface xl:inline">{{
                            texts.brand
                        }}</span>
                    </a>
                    <zx-top-nav [items]="items()" />
                </div>
                <div class="flex shrink-0 items-center gap-gutter-sm">
                    <zx-header-refresh />
                    <zx-notification-bell class="[&>button]:rounded-full" />
                    <zx-register-menu />
                    <zx-account-menu />
                </div>
            </div>
            @if (context(); as detail) {
                <div
                    data-testid="header-context"
                    class="flex h-16 items-center justify-between gap-gutter-sm px-gutter-md md:hidden"
                >
                    <div
                        class="flex min-w-0 items-center"
                        [class]="detail.backLink ? 'gap-gutter-xs' : 'gap-gutter-sm'"
                    >
                        @if (detail.backLink; as backLink) {
                            <a
                                [routerLink]="backLink"
                                [attr.aria-label]="detail.backLabel"
                                class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
                            </a>
                        } @else {
                            <a
                                routerLink="/"
                                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [attr.aria-label]="texts.homeLink"
                                data-testid="header-context-home"
                            >
                                <zx-brand-mark [size]="30" />
                            </a>
                        }
                        <p
                            class="truncate font-headline text-headline-md text-on-surface"
                            aria-hidden="true"
                            data-testid="header-context-title"
                        >
                            {{ detail.title }}
                        </p>
                    </div>
                    <div class="flex shrink-0 items-center" [class]="detail.action ? 'gap-1.5' : 'gap-gutter-xs'">
                        @if (detail.action; as action) {
                            @if (action.run; as run) {
                                <button
                                    type="button"
                                    [class]="iconActionClasses"
                                    [attr.aria-label]="action.label"
                                    data-testid="header-action"
                                    (click)="run()"
                                >
                                    <span class="material-symbols-outlined text-[20px]" aria-hidden="true">{{
                                        action.icon
                                    }}</span>
                                </button>
                            } @else if (action.blockedBy; as reason) {
                                <button
                                    type="button"
                                    [class]="actionClasses + ' zx-limit-blocked'"
                                    aria-disabled="true"
                                    [attr.aria-describedby]="reason"
                                    data-testid="header-action"
                                >
                                    @if (action.icon; as icon) {
                                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">{{
                                            icon
                                        }}</span>
                                    }
                                    <span>{{ action.label }}</span>
                                </button>
                            } @else {
                                <a
                                    [class]="actionClasses"
                                    [routerLink]="action.link"
                                    [relativeTo]="null"
                                    [queryParams]="action.queryParams"
                                    [queryParamsHandling]="isModal(action.link) ? 'preserve' : ''"
                                    data-testid="header-action"
                                >
                                    @if (action.icon; as icon) {
                                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">{{
                                            icon
                                        }}</span>
                                    }
                                    <span>{{ action.label }}</span>
                                </a>
                            }
                        } @else {
                            <zx-register-menu />
                        }
                        <zx-notification-bell class="[&>button]:rounded-full" />
                    </div>
                </div>
            }
            <div
                data-testid="header-mobile"
                class="h-16 items-center justify-between gap-gutter-sm px-gutter-md lg:hidden"
                [class]="context() === null ? 'flex' : 'hidden md:flex'"
            >
                <div class="flex min-w-0 items-center gap-gutter-sm">
                    <a
                        routerLink="/"
                        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        [attr.aria-label]="texts.homeLink"
                    >
                        <zx-brand-mark [size]="30" />
                    </a>
                    <p class="truncate font-headline text-headline-md text-on-surface" data-testid="header-title">
                        {{ title() }}
                    </p>
                </div>
                <div class="flex shrink-0 items-center gap-gutter-sm">
                    <zx-register-menu />
                    <zx-notification-bell class="[&>button]:rounded-full" />
                </div>
            </div>
        </header>
    `,
})
export class AppHeaderComponent {
    readonly items = input.required<readonly NavItem[]>();
    readonly title = input.required<string>();

    protected readonly context = inject(HeaderContext).value;

    protected readonly texts = SHELL_TEXTS;
    protected readonly actionClasses = ACTION;
    protected readonly iconActionClasses = ICON_ACTION;

    // Las acciones que abren un modal conservan la query del origen y cuelgan de la raíz, no de la ruta que las contiene.
    protected isModal(link: string | readonly unknown[] | undefined): boolean {
        const first = link === undefined || typeof link === "string" ? null : link[0];
        return typeof first === "object" && first !== null && "outlets" in first;
    }
}
