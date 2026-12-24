import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import {
    metaOf,
    NOTIFICATION_TEXTS,
    NotificationMutations,
    notificationTarget,
    stampOf,
    type AppNotification,
} from "@app/core/notifications";
import { NOW, TIME_ZONE } from "@app/shared";

@Component({
    selector: "zx-notification-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="relative flex flex-col justify-between gap-gutter-md p-gutter-md transition duration-state-change sm:flex-row sm:items-center sm:p-gutter-lg"
            [class]="notification().read ? 'bg-surface' : 'bg-primary-container/35'"
            data-testid="notification"
            [attr.data-read]="notification().read"
        >
            <div class="flex min-w-0 items-start gap-gutter-md">
                <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-[20px]">{{ meta().icon }}</span>
                </span>
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h4 class="m-0 flex items-center gap-gutter-xs font-label text-title-md text-on-surface">
                        <span
                            class="h-2 shrink-0 rounded-full bg-primary transition-all duration-state-change"
                            [class.w-2]="!notification().read"
                            [class.w-0]="notification().read"
                            [class.-mr-gutter-xs]="notification().read"
                            [class.scale-0]="notification().read"
                            [class.opacity-0]="notification().read"
                            aria-hidden="true"
                            data-testid="unread-dot"
                        ></span>
                        @if (target(); as link) {
                            <a
                                class="rounded-sm transition duration-state-change after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="link"
                                [replaceUrl]="true"
                                [attr.aria-label]="texts.open(meta().title)"
                                data-testid="notification-link"
                                (click)="opened()"
                                >{{ meta().title }}</a
                            >
                        } @else {
                            <span>{{ meta().title }}</span>
                        }
                        @if (!notification().read) {
                            <span class="sr-only">{{ texts.unreadMark }}</span>
                        }
                    </h4>
                    <p
                        class="m-0 text-body-md tabular-nums text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="message"
                    >
                        {{ notification().message }}
                    </p>
                    <p
                        class="m-0 flex flex-wrap items-center gap-x-gutter-sm font-mono text-label-sm tabular-nums text-on-surface-variant"
                    >
                        <span data-testid="stamp">{{ stamp() }}</span>
                        @if (groupName(); as name) {
                            <span class="[overflow-wrap:anywhere]" data-testid="group">{{ name }}</span>
                        }
                    </p>
                </div>
            </div>
            @if (notification().read) {
                <span
                    class="zx-surface-in shrink-0 self-start whitespace-nowrap font-label text-label-lg text-on-surface-variant sm:self-center"
                    data-testid="read-mark"
                    >{{ texts.read }}</span
                >
            } @else if (canMark()) {
                <button
                    type="button"
                    class="relative z-10 min-h-11 shrink-0 self-start whitespace-nowrap rounded-sm font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-8 sm:self-center"
                    data-testid="mark-read"
                    [attr.aria-label]="texts.markReadFor(meta().title)"
                    (click)="mark()"
                >
                    {{ texts.markRead }}
                </button>
            }
        </div>
    `,
})
export class NotificationRowComponent {
    private readonly mutations = inject(NotificationMutations);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly notification = input.required<AppNotification>();
    readonly groupName = input<string | null>(null);
    readonly canMark = input(true);

    protected readonly texts = NOTIFICATION_TEXTS;
    protected readonly meta = computed(() => metaOf(this.notification().type));
    // Árbol completo y no comandos: así el destino no arrastra el modal abierto.
    protected readonly target = computed(() => {
        const target = notificationTarget(this.notification());
        if (target === null) {
            return null;
        }
        const tree = this.router.parseUrl(target.path.join("/"));
        tree.queryParams = target.query ?? {};
        return tree;
    });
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
