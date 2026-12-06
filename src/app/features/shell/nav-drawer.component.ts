import type { Dialog } from "@angular/cdk/dialog";
import { DIALOG_DATA, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { createGlobalPositionStrategy } from "@angular/cdk/overlay";
import { BreakpointObserver } from "@angular/cdk/layout";
import type { Injector } from "@angular/core";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { filter } from "rxjs";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { AvatarComponent, DESKTOP_QUERY, IconButtonComponent, ToastService } from "@app/shared";
import { NavListComponent } from "./nav-list.component";
import type { NavItem } from "./nav-items";
import { SHELL_TEXTS, profileLinkLabel } from "./shell-texts";

export interface NavDrawerData {
    items: readonly NavItem[];
}

const EXIT_MS = 200;

@Component({
    selector: "zx-nav-drawer",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, IconButtonComponent, NavListComponent, RouterLink],
    host: {
        class: "flex h-full w-full flex-col border-r border-outline-variant bg-surface",
        "[class.zx-drawer-panel]": "!closing()",
        "[class.zx-drawer-out]": "closing()",
    },
    template: `
        <div class="flex items-center justify-between gap-gutter-sm p-gutter-md">
            <div class="flex items-center gap-gutter-sm">
                <div class="flex h-9 w-9 items-center justify-center rounded bg-primary text-on-primary">
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true"
                        >account_balance_wallet</span
                    >
                </div>
                <span class="font-headline text-headline-md text-on-surface">{{ texts.brand }}</span>
            </div>
            <button zxIconButton type="button" [label]="texts.closeMenu" (click)="close()">
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">close</span>
            </button>
        </div>
        <nav class="min-h-0 flex-1 overflow-y-auto px-gutter-md" [attr.aria-label]="texts.mainNavigation">
            <zx-nav-list [items]="data.items" (activated)="close()" />
        </nav>
        <div class="flex flex-col gap-gutter-xs border-t border-outline-variant p-gutter-md">
            <a
                routerLink="/perfil"
                class="flex min-h-11 items-center gap-gutter-sm rounded p-gutter-sm transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                [attr.aria-label]="profileLabel()"
                (click)="close()"
            >
                <zx-avatar [name]="name()" size="md" />
                <span class="flex min-w-0 flex-col">
                    <span class="truncate font-label text-label-lg text-on-surface" [attr.title]="name()">{{
                        name()
                    }}</span>
                    <span class="truncate font-label text-label-md text-on-surface-variant" [attr.title]="role()">{{
                        role()
                    }}</span>
                </span>
            </a>
            <button
                type="button"
                class="flex min-h-11 items-center gap-gutter-sm rounded px-gutter-sm text-left font-label text-label-lg text-error transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                (click)="signOut()"
            >
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">logout</span>
                {{ texts.signOut }}
            </button>
        </div>
    `,
})
export class NavDrawerComponent {
    private readonly ref = inject<DialogRef<undefined, NavDrawerComponent>>(DialogRef);

    protected readonly data = inject<NavDrawerData>(DIALOG_DATA);
    protected readonly texts = SHELL_TEXTS;
    protected readonly closing = signal(false);
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    protected readonly name = computed(() => this.auth.user()?.name);
    protected readonly role = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });
    protected readonly profileLabel = computed(() => profileLinkLabel(this.name()));

    constructor() {
        const destroyed = inject(DestroyRef);
        this.ref.backdropClick.pipe(takeUntilDestroyed(destroyed)).subscribe(() => {
            this.close();
        });
        this.ref.keydownEvents
            .pipe(
                filter((event) => event.key === "Escape"),
                takeUntilDestroyed(destroyed),
            )
            .subscribe((event) => {
                event.preventDefault();
                this.close();
            });
        inject(BreakpointObserver)
            .observe(DESKTOP_QUERY)
            .pipe(
                filter((state) => state.matches),
                takeUntilDestroyed(destroyed),
            )
            .subscribe(() => {
                this.ref.close();
            });
    }

    protected signOut(): void {
        this.ref.close();
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: SHELL_TEXTS.signedOut });
    }

    protected close(): void {
        if (this.closing()) {
            return;
        }
        this.closing.set(true);
        this.ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
        setTimeout(() => {
            this.ref.close();
        }, EXIT_MS);
    }
}

export function openNavDrawer(
    dialog: Dialog,
    injector: Injector,
    items: readonly NavItem[],
): DialogRef<undefined, NavDrawerComponent> {
    const config = Object.assign(new DialogConfig<NavDrawerData, DialogRef<undefined, NavDrawerComponent>>(), {
        data: { items },
        role: "dialog",
        ariaModal: true,
        ariaLabel: SHELL_TEXTS.menuDialog,
        autoFocus: "zx-nav-list a",
        restoreFocus: true,
        hasBackdrop: true,
        backdropClass: "zx-scrim",
        panelClass: "zx-drawer-pane",
        disableClose: true,
        closeOnNavigation: true,
        width: "min(280px, 85vw)",
        height: "100dvh",
        positionStrategy: createGlobalPositionStrategy(injector).left("0").top("0"),
    });
    return dialog.open<undefined, NavDrawerData, NavDrawerComponent>(NavDrawerComponent, config);
}
