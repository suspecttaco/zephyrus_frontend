import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { InstallService } from "@app/core/install/install.service";
import { PreferencesService } from "@app/core/preferences";
import { ThemeService } from "@app/core/theme";
import { AvatarComponent, PopoverComponent, ToastService, modalLink } from "@app/shared";
import { PalettePickerComponent } from "@app/shared/palette-picker/palette-picker.component";
import { initials } from "@app/shared/avatar/avatar.component";
import { currentUrl } from "./current-url";
import { activeIds } from "./nav-active";
import { SHELL_NAV_ITEMS } from "./nav-items";
import { SHELL_TEXTS, accountMenuLabel, joinParts } from "./shell-texts";
import { ThemeChoiceComponent } from "./theme-choice.component";

@Component({
    selector: "zx-account-menu",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, PalettePickerComponent, PopoverComponent, RouterLink, ThemeChoiceComponent],
    host: { class: "inline-flex shrink-0" },
    styleUrl: "./account-menu.component.css",
    template: `
        <button
            #trigger
            type="button"
            aria-haspopup="dialog"
            class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:scale-[0.98] motion-reduce:active:scale-100"
            [attr.aria-label]="label()"
            [attr.title]="hint()"
            (click)="open.set(!open())"
        >
            <span
                class="zxam-face rounded-full border border-primary bg-primary-container font-label text-label-md text-on-primary-container"
                >{{ initials() }}</span
            >
        </button>
        <zx-popover
            [(open)]="open"
            [origin]="origin().nativeElement"
            [label]="texts.userMenu"
            focusTarget="first"
            [roomy]="true"
            [originInset]="2"
        >
            <div class="zxam-panel flex flex-col gap-gutter-sm">
                <div class="flex items-center gap-gutter-sm border-b border-outline-variant pb-gutter-sm">
                    <zx-avatar [name]="name()" size="mid" />
                    <div class="min-w-0">
                        @if (name(); as fullName) {
                            <p class="truncate font-label text-label-lg text-on-surface" [attr.title]="fullName">
                                {{ fullName }}
                            </p>
                        }
                        @if (identity(); as detail) {
                            <p class="truncate font-label text-label-sm text-on-surface-variant">{{ detail }}</p>
                        }
                    </div>
                </div>
                <div class="zxam-theme flex items-center justify-between gap-gutter-sm">
                    <span class="font-label text-label-md text-on-surface">{{ texts.theme }}</span>
                    <zx-theme-choice [dark]="theme.isDark()" (choose)="preferences.setDark($event)" />
                </div>
                <zx-palette-picker
                    class="flex items-center justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-sm"
                    variant="compact"
                    [selected]="theme.palette()"
                    (choose)="preferences.setPalette($event)"
                />
                <div class="zxam-actions flex flex-col">
                    <a
                        [class]="linkClass"
                        routerLink="/perfil"
                        [attr.aria-current]="current().ids.has('profile') ? 'page' : null"
                        (click)="open.set(false)"
                    >
                        <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true">person</span>
                        {{ texts.profileAndPreferences }}
                    </a>
                    <a
                        [class]="linkClass"
                        routerLink="/novedades"
                        [attr.aria-current]="current().ids.has('news') ? 'page' : null"
                        (click)="open.set(false)"
                    >
                        <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true"
                            >campaign</span
                        >
                        {{ texts.news }}
                    </a>
                    <a
                        [class]="linkClass"
                        [routerLink]="feedbackLink"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        (click)="open.set(false)"
                    >
                        <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true"
                            >rate_review</span
                        >
                        {{ texts.sendFeedback }}
                    </a>
                    @if (installer.mode() === "ios") {
                        <a
                            [class]="linkClass"
                            [routerLink]="installLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            (click)="open.set(false)"
                        >
                            <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true"
                                >install_mobile</span
                            >
                            {{ texts.installApp }}
                        </a>
                    } @else if (installer.mode() === "native") {
                        <button type="button" [class]="installClass" (click)="install()">
                            <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true"
                                >install_mobile</span
                            >
                            {{ texts.installApp }}
                        </button>
                    }
                    @if (isAdmin()) {
                        <a
                            [class]="linkClass"
                            routerLink="/administracion"
                            [attr.aria-current]="current().ids.has('admin') ? 'page' : null"
                            (click)="open.set(false)"
                        >
                            <span class="material-symbols-outlined text-on-surface-variant" aria-hidden="true"
                                >admin_panel_settings</span
                            >
                            {{ texts.administration }}
                        </a>
                    }
                    <button type="button" [class]="exitClass" (click)="signOut()">
                        <span class="material-symbols-outlined" aria-hidden="true">logout</span>
                        {{ texts.signOut }}
                    </button>
                </div>
            </div>
        </zx-popover>
    `,
})
export class AccountMenuComponent {
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    private readonly group = inject(ActiveGroup);
    protected readonly theme = inject(ThemeService);
    protected readonly installer = inject(InstallService);
    protected readonly preferences = inject(PreferencesService);

    protected readonly texts = SHELL_TEXTS;
    protected readonly feedbackLink = modalLink("comentario");
    protected readonly installLink = modalLink("instalar");
    private readonly itemClass =
        "zxam-item flex items-center gap-gutter-sm rounded-lg font-label text-label-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    protected readonly linkClass = `${this.itemClass} text-on-surface hover:bg-surface-container`;
    protected readonly installClass = `${this.linkClass} w-full text-left`;
    protected readonly exitClass = `${this.itemClass} zxam-exit w-full text-left text-error`;
    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });
    protected readonly open = signal(false);
    private readonly url = currentUrl();
    protected readonly current = computed(() => activeIds(SHELL_NAV_ITEMS, this.url()));
    protected readonly name = computed(() => this.auth.user()?.name);
    protected readonly isAdmin = computed(() => this.auth.role() === "SYSTEM_ADMIN");
    protected readonly label = computed(() => accountMenuLabel(this.name()));
    protected readonly initials = computed(() => initials(this.name()));
    private readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });
    // Junto al nombre de un hogar, el rol del sistema se leería como su rol en ese hogar.
    protected readonly identity = computed(() =>
        this.isAdmin() ? this.roleLabel() : joinParts(this.roleLabel(), this.group.active()?.name),
    );
    protected readonly hint = computed(() =>
        this.isAdmin() ? this.roleLabel() : joinParts(this.name(), this.roleLabel()) || null,
    );

    protected install(): void {
        this.open.set(false);
        void this.installer.install();
    }

    protected signOut(): void {
        this.open.set(false);
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: SHELL_TEXTS.signedOut });
    }
}
