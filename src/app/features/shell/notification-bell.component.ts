import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { UnreadCountService } from "@app/core/notifications";
import { IconButtonComponent, modalLink, ValueFlashDirective } from "@app/shared";
import { bellLabel } from "./shell-texts";

@Component({
    selector: "zx-notification-bell",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [IconButtonComponent, RouterLink, ValueFlashDirective],
    host: { class: "inline-flex shrink-0" },
    template: `
        <button
            zxIconButton
            type="button"
            aria-haspopup="dialog"
            [label]="label()"
            [routerLink]="link"
            [relativeTo]="null"
            queryParamsHandling="preserve"
            (click)="unread.refresh()"
        >
            <span class="material-symbols-outlined text-title-lg max-md:text-[20px]" aria-hidden="true"
                >notifications</span
            >
            @if (badge(); as text) {
                <span
                    class="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-error px-gutter-xs font-label text-label-sm text-on-error"
                    aria-hidden="true"
                    [zxValueFlash]="text"
                    >{{ text }}</span
                >
            }
        </button>
    `,
})
export class NotificationBellComponent {
    protected readonly unread = inject(UnreadCountService);
    protected readonly link = modalLink("notificaciones");

    // Tras un refresco fallido el valor anterior es dudoso: sin contador hasta que una respuesta lo confirme.
    private readonly shownCount = computed(() => (this.unread.status() === "error" ? null : this.unread.count()));
    protected readonly label = computed(() => bellLabel(this.shownCount()));
    protected readonly badge = computed(() => {
        const count = this.shownCount();
        return count === null || count < 1 ? null : count >= 100 ? "99+" : String(count);
    });
}
