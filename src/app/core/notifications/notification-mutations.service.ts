import { Injectable, inject, signal } from "@angular/core";
import { ApiError, describeApiError } from "@app/core/api";
import { ToastService } from "@app/shared";
import { firstValueFrom, Subject } from "rxjs";
import { NOTIFICATION_TEXTS } from "./notification-texts";
import { NotificationsApi } from "./notifications-api.service";
import { UnreadCountService } from "./unread-count.service";

export type NotificationChange =
    | { kind: "read"; id: string }
    | { kind: "unread"; id: string }
    | { kind: "gone"; id: string }
    | { kind: "all-read" }
    | { kind: "all-reverted" };

export type MarkOutcome = "ok" | "gone" | "denied" | "failed" | "busy";
export type MarkAllOutcome = "ok" | "denied" | "failed" | "busy";

// Vive en la raíz porque la campana y la bandeja marcan avisos y deben verse entre sí.
@Injectable({ providedIn: "root" })
export class NotificationMutations {
    private readonly api = inject(NotificationsApi);
    private readonly unread = inject(UnreadCountService);
    private readonly toast = inject(ToastService);
    private readonly flying = new Set<string>();
    private readonly changes = new Subject<NotificationChange>();
    private readonly allFlying = signal(false);

    readonly changes$ = this.changes.asObservable();
    readonly markingAll = this.allFlying.asReadonly();

    isPending(id: string): boolean {
        return this.flying.has(id);
    }

    async markRead(id: string, options: { silent?: boolean } = {}): Promise<MarkOutcome> {
        if (this.flying.has(id)) {
            return "busy";
        }
        this.flying.add(id);
        this.changes.next({ kind: "read", id });
        this.unread.adjust(-1);
        try {
            await firstValueFrom(this.api.markRead(id));
            void this.unread.refresh({ quiet: true, reason: "manual" });
            return "ok";
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                this.changes.next({ kind: "gone", id });
                void this.unread.refresh({ quiet: true, reason: "manual" });
                return "gone";
            }
            this.changes.next({ kind: "unread", id });
            this.unread.adjust(1);
            const denied = error instanceof ApiError && error.status === 403;
            if (options.silent !== true) {
                this.toast.show({
                    variant: "error",
                    message: denied ? NOTIFICATION_TEXTS.readerNote : describeApiError(error),
                });
            }
            return denied ? "denied" : "failed";
        } finally {
            this.flying.delete(id);
        }
    }

    async markAll(): Promise<MarkAllOutcome> {
        if (this.allFlying()) {
            return "busy";
        }
        this.allFlying.set(true);
        const previous = this.unread.count();
        this.changes.next({ kind: "all-read" });
        this.unread.count.set(0);
        try {
            const { updated } = await firstValueFrom(this.api.markAllRead());
            void this.unread.refresh({ quiet: true, reason: "manual" });
            this.toast.show({ variant: "success", message: NOTIFICATION_TEXTS.markedAll(updated) });
            return "ok";
        } catch (error) {
            this.changes.next({ kind: "all-reverted" });
            this.unread.count.set(previous);
            const denied = error instanceof ApiError && error.status === 403;
            this.toast.show({
                variant: "error",
                message: denied ? NOTIFICATION_TEXTS.readerNote : describeApiError(error),
            });
            return denied ? "denied" : "failed";
        } finally {
            this.allFlying.set(false);
        }
    }
}
