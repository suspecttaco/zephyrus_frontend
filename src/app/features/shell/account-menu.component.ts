import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { AvatarComponent, PopoverComponent, SwitchComponent, ToastService } from "@app/shared";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { SHELL_NAV_ITEMS } from "./nav-items";
import { SHELL_TEXTS, accountMenuLabel } from "./shell-texts";

@Component({
    selector: "zx-account-menu",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, PopoverComponent, RouterLink, SwitchComponent],
    host: { class: "inline-flex shrink-0" },
    template: `
        <button
            #trigger
            type="button"
            aria-haspopup="dialog"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98] motion-reduce:active:scale-100"
            [attr.aria-label]="label()"
            (click)="open.set(!open())"
        >
            <zx-avatar [name]="name()" size="lg" />
        </button>
        <zx-popover [(open)]="open" [origin]="origin().nativeElement" [label]="texts.userMenu" focusTarget="first">
            <div class="flex w-64 flex-col gap-gutter-xs">
                <div
                    class="flex min-w-0 flex-col border-b border-outline-variant px-gutter-sm pb-gutter-sm pt-gutter-xs"
                >
                    <span class="truncate font-label text-label-lg text-on-surface" [attr.title]="name()">{{
                        name()
                    }}</span>
                    <span class="truncate font-label text-label-md text-on-surface-variant">{{ identity() }}</span>
                </div>
                <a
                    [class]="itemClass"
                    routerLink="/perfil"
                    [attr.aria-current]="current().ids.has('profile') ? 'page' : null"
                    (click)="open.set(false)"
                >
                    <span class="material-symbols-outlined text-title-lg text-on-surface-variant" aria-hidden="true"
                        >person_outline</span
                    >
                    {{ texts.profile }}
                </a>
                @if (isAdmin()) {
                    <a
                        [class]="itemClass"
                        routerLink="/administracion"
                        [attr.aria-current]="current().ids.has('admin') ? 'page' : null"
                        (click)="open.set(false)"
                    >
                        <span class="material-symbols-outlined text-title-lg text-on-surface-variant" aria-hidden="true"
                            >admin_panel_settings</span
                        >
                        {{ texts.administration }}
                    </a>
                }
                <div class="px-gutter-sm">
                    <zx-switch
                        [label]="texts.darkTheme"
                        [checked]="theme.isDark()"
                        (checkedChange)="preferences.setDark($event)"
                    />
                </div>
                <button type="button" [class]="itemClass + ' w-full text-left text-error'" (click)="signOut()">
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true">logout</span>
                    {{ texts.signOut }}
                </button>
            </div>
        </zx-popover>
    `,
})
export class AccountMenuComponent {
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    private readonly group = inject(ActiveGroup);
    protected readonly theme = inject(ThemeService);
    protected readonly preferences = inject(PreferencesService);

    protected readonly texts = SHELL_TEXTS;
    protected readonly itemClass =
        "flex min-h-11 items-center gap-gutter-sm rounded-md px-gutter-sm font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });
    protected readonly open = signal(false);
    private readonly url = currentUrl();
    protected readonly current = computed(() => activeIds(SHELL_NAV_ITEMS, this.url()));
    protected readonly name = computed(() => this.auth.user()?.name);
    protected readonly isAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly label = computed(() => accountMenuLabel(this.name()));
    protected readonly identity = computed(() => {
        const role = this.auth.role();
        return [role ? ROLE_LABELS[role] : "", this.group.active()?.name ?? ""]
            .filter((part) => part !== "")
            .join(" · ");
    });

    protected signOut(): void {
        this.open.set(false);
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: SHELL_TEXTS.signedOut });
    }
}
