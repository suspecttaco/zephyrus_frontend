import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import {
    NotificationMutations,
    NotificationsApi,
    type AppNotification,
    type NotificationPage,
    type NotificationsQuery,
} from "@app/core/notifications";
import { Block } from "@app/shared";

// Vive con la pantalla: al salir de /notificaciones se destruye y nada se conserva entre visitas.
@Injectable()
export class NotificationsState {
    private readonly api = inject(NotificationsApi);
    private query: NotificationsQuery | null = null;
    private revertIds: string[] = [];

    readonly list = new Block<NotificationPage>();
    // Un fallo al recargar con avisos a la vista no los borra: se avisa en línea.
    readonly reloadFailed = signal<unknown>(null);

    constructor() {
        const mutations = inject(NotificationMutations);
        const changes = mutations.changes$.subscribe((change) => {
            switch (change.kind) {
                case "read":
                    this.patch([change.id], true);
                    break;
                case "unread":
                    this.patch([change.id], false);
                    break;
                case "gone":
                    this.remove(change.id);
                    break;
                case "all-read":
                    this.revertIds = (this.list.state().data?.data ?? [])
                        .filter((item) => !item.read)
                        .map((item) => item.id);
                    this.patch(this.revertIds, true);
                    break;
                case "all-reverted":
                    this.patch(this.revertIds, false);
                    this.revertIds = [];
                    break;
            }
        });
        inject(DestroyRef).onDestroy(() => {
            changes.unsubscribe();
        });
    }

    load(query: NotificationsQuery): void {
        this.query = query;
        this.reloadFailed.set(null);
        this.list.load(this.api.list(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.reloadFailed.set(null);
            this.list.refresh(this.api.list(this.query), (error) => {
                this.reloadFailed.set(error);
            });
        }
    }

    // «Mostrar» y el aviso de nuevos recargan sin vaciar la lista que se está leyendo.
    refresh(): void {
        if (this.query !== null) {
            this.list.refresh(this.api.list(this.query));
        }
    }

    private patch(ids: readonly string[], read: boolean): void {
        const readAt = read ? new Date().toISOString() : null;
        this.list.update((page) => ({
            ...page,
            data: page.data.map((item): AppNotification => (ids.includes(item.id) ? { ...item, read, readAt } : item)),
        }));
    }

    private remove(id: string): void {
        this.list.update((page) => ({
            ...page,
            data: page.data.filter((item) => item.id !== id),
            total: Math.max(0, page.total - 1),
        }));
    }
}
