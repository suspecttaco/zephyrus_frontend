import type { Dialog } from "@angular/cdk/dialog";
import { DIALOG_DATA, DialogConfig, DialogRef } from "@angular/cdk/dialog";
import { createGlobalPositionStrategy } from "@angular/cdk/overlay";
import { BreakpointObserver } from "@angular/cdk/layout";
import type { Injector } from "@angular/core";
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { UnreadCountService } from "@app/core/notifications";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { DESKTOP_QUERY, IconButtonComponent, modalLink, SwitchComponent, ToastService } from "@app/shared";
import { filter } from "rxjs";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { sheetSections, type NavItem } from "./nav-items";
import { bellLabel, SHELL_TEXTS, sheetSubtitle } from "./shell-texts";

export interface MoreSheetData {
    items: readonly NavItem[];
}

const EXIT_MS = 150;

@Component({
    selector: "zx-more-sheet",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [IconButtonComponent, RouterLink, SwitchComponent],
    host: {
        class: "flex max-h-[78dvh] w-full flex-col rounded-t-lg border-t border-outline-variant bg-surface pb-[env(safe-area-inset-bottom)] shadow-lg",
        "[class.zx-sheet-panel]": "!closing()",
        "[class.zx-sheet-out]": "closing()",
    },
    template: `
        <div class="flex shrink-0 justify-center pb-gutter-xs pt-gutter-sm">
            <span class="h-1 w-10 rounded-full bg-outline-variant" aria-hidden="true"></span>
        </div>
        <div
            class="flex shrink-0 items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-md pb-gutter-sm"
        >
            <div class="min-w-0">
                <h2 class="font-headline text-headline-md text-on-surface">{{ texts.moreSections }}</h2>
                <p class="truncate text-body-md text-on-surface-variant">{{ subtitle() }}</p>
            </div>
            <button zxIconButton type="button" class="rounded-full" [label]="texts.closeMoreSheet" (click)="close()">
                <span class="material-symbols-outlined text-title-lg" aria-hidden="true">close</span>
            </button>
        </div>
        <div class="flex min-h-0 flex-col gap-gutter-md overflow-y-auto p-gutter-md">
            @for (group of sections(); track group.section) {
                <section class="flex flex-col gap-gutter-sm" [attr.aria-label]="group.label">
                    <h3 class="font-label text-label-md text-on-surface-variant">{{ group.label }}</h3>
                    <ul class="m-0 grid list-none grid-cols-2 gap-gutter-sm p-0">
                        @for (item of group.items; track item.id) {
                            <li class="flex">
                                <a
                                    class="flex min-h-11 w-full items-center justify-between gap-gutter-xs rounded-md border border-outline-variant p-gutter-md font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [class]="
                                        active().ids.has(item.id)
                                            ? 'bg-surface-container text-on-surface'
                                            : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                                    "
                                    [attr.aria-current]="active().ids.has(item.id) ? 'page' : null"
                                    [attr.aria-label]="item.id === 'notifications' ? notificationsLabel() : null"
                                    [routerLink]="linkOf(item)"
                                    [relativeTo]="null"
                                    [queryParams]="item.query"
                                    [queryParamsHandling]="item.modal ? 'preserve' : ''"
                                    (click)="close()"
                                >
                                    <span class="flex min-w-0 items-center gap-gutter-sm">
                                        <span
                                            class="material-symbols-outlined shrink-0 text-title-lg"
                                            [class]="
                                                active().ids.has(item.id) ? 'text-primary' : 'text-on-surface-variant'
                                            "
                                            aria-hidden="true"
                                            >{{ item.icon }}</span
                                        >
                                        <span class="leading-tight">{{ item.label }}</span>
                                    </span>
                                    @if (item.id === "notifications" && unreadBadge(); as badge) {
                                        <span
                                            class="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-error px-gutter-xs font-label text-label-sm text-on-error"
                                            aria-hidden="true"
                                            >{{ badge }}</span
                                        >
                                    }
                                </a>
                            </li>
                        }
                    </ul>
                </section>
            }
            <div class="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
                <zx-switch
                    [label]="texts.darkTheme"
                    [checked]="theme.isDark()"
                    (checkedChange)="preferences.setDark($event)"
                />
                <button
                    type="button"
                    class="flex min-h-11 items-center gap-gutter-sm rounded-md px-gutter-sm text-left font-label text-label-lg text-error transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    (click)="signOut()"
                >
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true">logout</span>
                    {{ texts.signOut }}
                </button>
            </div>
        </div>
    `,
})
export class MoreSheetComponent {
    private readonly ref = inject<DialogRef<undefined, MoreSheetComponent>>(DialogRef);
    private readonly data = inject<MoreSheetData>(DIALOG_DATA);
    private readonly auth = inject(AuthService);
    private readonly group = inject(ActiveGroup);
    private readonly toasts = inject(ToastService);
    private readonly unread = inject(UnreadCountService);
    private readonly url = currentUrl();

    protected readonly theme = inject(ThemeService);
    protected readonly preferences = inject(PreferencesService);
    protected readonly texts = SHELL_TEXTS;
    protected readonly closing = signal(false);
    protected readonly sections = computed(() => sheetSections(this.data.items));
    protected readonly active = computed(() => activeIds(this.data.items, this.url()));
    protected readonly subtitle = computed(() =>
        sheetSubtitle(this.auth.user()?.name, this.group.active()?.name ?? null),
    );
    protected readonly unreadBadge = computed(() => {
        const count = this.unread.status() === "error" ? null : this.unread.count();
        return count === null || count < 1 ? null : count >= 100 ? "99+" : String(count);
    });

    protected readonly notificationsLabel = computed(() => {
        const count = this.unread.status() === "error" ? null : this.unread.count();
        return bellLabel(count);
    });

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

    protected linkOf(item: NavItem) {
        return item.modal ? modalLink(item.modal) : `/${item.path}`;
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

export function openMoreSheet(
    dialog: Dialog,
    injector: Injector,
    items: readonly NavItem[],
): DialogRef<undefined, MoreSheetComponent> {
    const config = Object.assign(new DialogConfig<MoreSheetData, DialogRef<undefined, MoreSheetComponent>>(), {
        data: { items },
        role: "dialog",
        ariaModal: true,
        ariaLabel: SHELL_TEXTS.moreSections,
        autoFocus: "zx-more-sheet a",
        restoreFocus: true,
        hasBackdrop: true,
        backdropClass: "zx-scrim",
        panelClass: "zx-sheet-pane",
        disableClose: true,
        closeOnNavigation: true,
        width: "100%",
        maxWidth: "100vw",
        positionStrategy: createGlobalPositionStrategy(injector).bottom("0").left("0"),
    });
    return dialog.open<undefined, MoreSheetData, MoreSheetComponent>(MoreSheetComponent, config);
}
