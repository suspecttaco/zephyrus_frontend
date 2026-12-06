import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { AvatarComponent, PopoverComponent, ToastService } from "@app/shared";
import { SHELL_TEXTS, accountMenuLabel } from "./shell-texts";

@Component({
    selector: "zx-user-block",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, PopoverComponent, RouterLink],
    host: { class: "block" },
    template: `
        <button
            #trigger
            type="button"
            aria-haspopup="dialog"
            class="flex min-h-11 w-full items-center gap-gutter-sm rounded p-gutter-sm text-left transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [class.bg-surface-container-low]="open()"
            [attr.aria-label]="label()"
            (click)="open.set(!open())"
        >
            <zx-avatar [name]="name()" size="md" />
            <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate font-label text-label-lg text-on-surface" [attr.title]="name()">{{
                    name()
                }}</span>
                <span class="truncate font-label text-label-md text-on-surface-variant" [attr.title]="role()">{{
                    role()
                }}</span>
            </span>
            <span class="material-symbols-outlined text-title-lg text-on-surface-variant" aria-hidden="true"
                >unfold_more</span
            >
        </button>
        <zx-popover
            [(open)]="open"
            [origin]="origin().nativeElement"
            [label]="texts.userMenu"
            align="start"
            focusTarget="first"
        >
            <div class="flex w-56 flex-col gap-gutter-xs p-gutter-xs">
                <a
                    routerLink="/perfil"
                    class="flex min-h-11 items-center gap-gutter-sm rounded px-gutter-sm font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    (click)="open.set(false)"
                >
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true">person</span>
                    {{ texts.profile }}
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
        </zx-popover>
    `,
})
export class UserBlockComponent {
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);

    protected readonly texts = SHELL_TEXTS;
    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });
    protected readonly open = signal(false);

    protected readonly name = computed(() => this.auth.user()?.name);
    protected readonly role = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });
    protected readonly label = computed(() => accountMenuLabel(this.name()));

    protected signOut(): void {
        this.open.set(false);
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: SHELL_TEXTS.signedOut });
    }
}
