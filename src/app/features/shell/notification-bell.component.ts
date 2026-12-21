import { ElementRef, ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    canMarkNotifications,
    NOTIFICATION_TEXTS,
    NotificationMutations,
    UnreadCountService,
} from "@app/core/notifications";
import {
    ErrorStateComponent,
    IconButtonComponent,
    PopoverComponent,
    SkeletonComponent,
    ValueFlashDirective,
    buttonClasses,
} from "@app/shared";
import { filter, map } from "rxjs";
import { bellLabel, SHELL_TEXTS, unreadMessage } from "./shell-texts";

@Component({
    selector: "zx-notification-bell",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ErrorStateComponent,
        IconButtonComponent,
        PopoverComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "inline-flex shrink-0" },
    template: `
        <button #trigger zxIconButton type="button" aria-haspopup="dialog" [label]="label()" (click)="toggle()">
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
                        <p class="text-body-md text-on-surface-variant" aria-live="polite">{{ message() }}</p>
                        @if (!onInbox()) {
                            <a
                                [class]="linkClasses"
                                routerLink="/notificaciones"
                                data-testid="bell-view-all"
                                (click)="open.set(false)"
                                >{{ notificationTexts.bell.viewAll }}</a
                            >
                            @if (showMarkAll()) {
                                <button
                                    type="button"
                                    [class]="markAllClasses"
                                    data-testid="bell-mark-all"
                                    [disabled]="mutations.markingAll()"
                                    (click)="markAll()"
                                >
                                    {{ notificationTexts.markAll }}
                                </button>
                            }
                        }
                    }
                }
            </div>
        </zx-popover>
    `,
})
export class NotificationBellComponent {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    protected readonly unread = inject(UnreadCountService);
    protected readonly mutations = inject(NotificationMutations);
    protected readonly texts = SHELL_TEXTS;
    protected readonly notificationTexts = NOTIFICATION_TEXTS;
    protected readonly linkClasses = buttonClasses("secondary");
    protected readonly markAllClasses = buttonClasses("primary");
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects),
        ),
        { initialValue: this.router.url },
    );
    protected readonly onInbox = computed(() => /^\/notificaciones(?:[?#]|$)/.test(this.url()));
    protected readonly showMarkAll = computed(
        () => canMarkNotifications(this.auth.role()) && (this.unread.count() ?? 0) > 0,
    );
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

    protected markAll(): void {
        this.open.set(false);
        void this.mutations.markAll();
    }

    protected retry(): void {
        void this.unread.refresh();
    }
}
