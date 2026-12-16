import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    metaOf,
    NOTIFICATION_TEXTS,
    NotificationMutations,
    notificationTarget,
    stampOf,
    type AppNotification,
} from "@app/core/notifications";
import { NOW, TIME_ZONE } from "@app/shared";

const TONES = {
    neutral: "bg-surface-container text-on-surface",
    info: "bg-surface-container-low text-primary",
    warning: "bg-warning-container text-on-warning-container",
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
} as const;

@Component({
    selector: "zx-notification-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="relative flex items-start gap-gutter-md rounded px-gutter-sm py-gutter-md transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary hover:bg-surface-container-low"
            [class.bg-surface-container-low]="!notification().read"
            data-testid="notification"
            [attr.data-read]="notification().read"
        >
            <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-state-change"
                [class]="tone()"
                aria-hidden="true"
            >
                <span class="material-symbols-outlined text-title-lg">{{ meta().icon }}</span>
            </span>
            <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                <h3 class="m-0 flex items-center gap-gutter-sm font-title text-title-md text-on-surface">
                    <span
                        class="h-2 w-2 shrink-0 rounded-full bg-primary transition duration-state-change"
                        [class.scale-0]="notification().read"
                        [class.opacity-0]="notification().read"
                        aria-hidden="true"
                        data-testid="unread-dot"
                    ></span>
                    @if (target(); as link) {
                        <a
                            class="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                            [class.font-semibold]="!notification().read"
                            [routerLink]="link.path"
                            [queryParams]="link.query"
                            [attr.aria-label]="texts.open(meta().title)"
                            data-testid="notification-link"
                            (click)="opened()"
                            >{{ meta().title }}</a
                        >
                    } @else {
                        <span [class.font-semibold]="!notification().read">{{ meta().title }}</span>
                    }
                    @if (!notification().read) {
                        <span class="sr-only">{{ texts.unreadMark }}</span>
                    }
                </h3>
                <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="message">
                    {{ notification().message }}
                </p>
                <p
                    class="m-0 flex flex-wrap items-center gap-x-gutter-sm font-label text-label-md text-on-surface-variant"
                >
                    <span data-testid="stamp">{{ stamp() }}</span>
                    @if (groupName(); as name) {
                        <span data-testid="group">{{ name }}</span>
                    }
                </p>
            </div>
            <div class="relative z-10 flex shrink-0 items-center">
                @if (notification().read) {
                    <span
                        class="zx-surface-in inline-flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant"
                        data-testid="read-mark"
                    >
                        <span class="material-symbols-outlined text-body-md" aria-hidden="true">done_all</span>
                        {{ texts.read }}
                    </span>
                } @else if (canMark()) {
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center justify-center rounded px-gutter-md font-label text-label-lg text-primary transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        data-testid="mark-read"
                        [attr.aria-label]="texts.markReadFor(meta().title)"
                        (click)="mark()"
                    >
                        {{ texts.markRead }}
                    </button>
                }
            </div>
        </div>
    `,
})
export class NotificationRowComponent {
    private readonly mutations = inject(NotificationMutations);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly notification = input.required<AppNotification>();
    readonly groupName = input<string | null>(null);
    readonly canMark = input(true);

    protected readonly texts = NOTIFICATION_TEXTS;
    protected readonly meta = computed(() => metaOf(this.notification().type));
    protected readonly tone = computed(() => TONES[this.meta().tone]);
    protected readonly target = computed(() => notificationTarget(this.notification()));
    protected readonly stamp = computed(() => stampOf(this.notification().createdAt, this.now(), this.timeZone));

    protected mark(): void {
        void this.mutations.markRead(this.notification().id);
    }

    // Abrir el aviso lo marca leído en segundo plano; si falla no se detiene la navegación ni se muestra nada.
    protected opened(): void {
        const { read, id } = this.notification();
        if (!read && this.canMark()) {
            void this.mutations.markRead(id, { silent: true });
        }
    }
}
