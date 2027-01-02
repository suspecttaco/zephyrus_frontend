import { Injectable, inject, signal } from "@angular/core";
import { ReleaseNotesNotice } from "@app/core/release-notes/release-notes-notice.service";
import { ToastService } from "@app/shared";
import type { Subscription } from "rxjs";
import { NOTIFICATION_TEXTS } from "./notification-texts";
import { NotificationsApi } from "./notifications-api.service";
import { metaOf, NOTICE_SUMMARY_FROM, truncateForToast } from "./notifications-model";
import { UnreadCountService, type UnreadRefreshed } from "./unread-count.service";

const LIST_LIMIT = 10;

@Injectable({ providedIn: "root" })
export class NoticeWatcher {
    private readonly api = inject(NotificationsApi);
    private readonly unread = inject(UnreadCountService);
    private readonly toast = inject(ToastService);
    private readonly releaseNotes = inject(ReleaseNotesNotice);
    private readonly seen = new Set<string>();
    private seeded = false;
    private subscription: Subscription | null = null;
    private request: Subscription | null = null;

    // Avisos nuevos desde la última vez que la bandeja los mostró: alimenta el aviso en línea «Hay N avisos nuevos».
    readonly newSince = signal(0);

    start(): void {
        this.subscription ??= this.unread.refreshed$.subscribe((event) => {
            this.onRefreshed(event);
        });
    }

    stop(): void {
        this.subscription?.unsubscribe();
        this.subscription = null;
        this.request?.unsubscribe();
        this.request = null;
        this.seen.clear();
        this.seeded = false;
        this.newSince.set(0);
    }

    acknowledge(): void {
        this.newSince.set(0);
    }

    private onRefreshed({ count, previous }: UnreadRefreshed): void {
        if (!this.seeded) {
            this.seeded = true;
            if (count > 0) {
                this.fetch(false);
            }
            return;
        }
        if (count > 0 && previous !== null && count > previous) {
            this.fetch(true);
        }
    }

    private fetch(announce: boolean): void {
        this.request?.unsubscribe();
        this.request = this.api.list({ leida: false, page: 1, limit: LIST_LIMIT }).subscribe({
            next: ({ data }) => {
                const fresh = data.filter((notification) => !this.seen.has(notification.id)).reverse();
                for (const notification of fresh) {
                    this.seen.add(notification.id);
                }
                if (!announce || fresh.length === 0) {
                    return;
                }
                this.newSince.update((current) => current + fresh.length);
                // Con el aviso de novedades en pantalla, su notificación no añade nada encima.
                const audible = this.releaseNotes.open()
                    ? fresh.filter((notification) => notification.type !== "RELEASE_NOTE")
                    : fresh;
                if (audible.length >= NOTICE_SUMMARY_FROM) {
                    this.toast.show({ variant: "info", message: NOTIFICATION_TEXTS.manyNew(audible.length) });
                    return;
                }
                for (const notification of audible) {
                    this.toast.show({
                        variant: metaOf(notification.type).toast,
                        message: truncateForToast(notification.message),
                    });
                }
            },
            error: () => undefined,
        });
    }
}
