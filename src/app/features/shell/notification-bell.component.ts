import { ElementRef, ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import { ErrorStateComponent, IconButtonComponent, PopoverComponent, SkeletonComponent } from "@app/shared";
import { bellLabel, SHELL_TEXTS, unreadMessage } from "./shell-texts";
import { UnreadCountService } from "./unread-count.service";

@Component({
    selector: "zx-notification-bell",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, IconButtonComponent, PopoverComponent, SkeletonComponent],
    host: { class: "inline-flex shrink-0" },
    template: `
        <button #trigger zxIconButton type="button" aria-haspopup="dialog" [label]="label()" (click)="toggle()">
            <span class="material-symbols-outlined text-title-lg" aria-hidden="true">notifications</span>
            @if (badge(); as text) {
                <span
                    class="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-error px-gutter-xs font-label text-label-sm text-on-error"
                    aria-hidden="true"
                    >{{ text }}</span
                >
            }
        </button>
        <zx-popover [(open)]="open" [origin]="origin().nativeElement" [label]="texts.notifications">
            <div class="flex w-[min(18rem,calc(100vw-5rem))] flex-col gap-gutter-sm p-gutter-sm">
                <h2 class="font-title text-title-md text-on-surface">{{ texts.notifications }}</h2>
                @switch (view()) {
                    @case ("loading") {
                        <zx-skeleton kind="list" [rows]="2" />
                    }
                    @case ("error") {
                        <zx-error-state [compact]="true" [error]="unread.error()" (retry)="retry()" />
                    }
                    @default {
                        <p class="text-body-md text-on-surface-variant">{{ message() }}</p>
                    }
                }
            </div>
        </zx-popover>
    `,
})
export class NotificationBellComponent {
    protected readonly unread = inject(UnreadCountService);
    protected readonly texts = SHELL_TEXTS;
    protected readonly origin = viewChild.required("trigger", { read: ElementRef<HTMLElement> });
    protected readonly open = signal(false);

    // Tras un refresco fallido el valor anterior es dudoso: sin contador hasta que una respuesta lo confirme.
    private readonly shownCount = computed(() => (this.unread.status() === "error" ? null : this.unread.count()));
    protected readonly label = computed(() => bellLabel(this.shownCount()));
    protected readonly badge = computed(() => {
        const count = this.shownCount();
        return count === null || count < 1 ? null : count >= 100 ? "99+" : String(count);
    });
    protected readonly view = computed(() => {
        const status = this.unread.status();
        return status === "idle" ? "ready" : status;
    });
    protected readonly message = computed(() => unreadMessage(this.unread.count() ?? 0));

    protected toggle(): void {
        const opening = !this.open();
        this.open.set(opening);
        if (opening) {
            void this.unread.refresh();
        }
    }

    protected retry(): void {
        void this.unread.refresh();
    }
}
