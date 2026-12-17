import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { Block, NOW } from "@app/shared";
import { ShoppingApi, type ItemsQuery, type ListsQuery } from "./shopping-api.service";
import type { ShoppingList, ShoppingListItem, ShoppingListItemPage, ShoppingListPage } from "./shopping-model";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

// La hora del cliente en que llegó la última respuesta buena de un bloque.
function stampOnReady(block: Block<unknown>, now: () => Date, into: (at: Date) => void): void {
    effect(() => {
        if (block.state().status === "ready") {
            const at = now();
            untracked(() => {
                into(at);
            });
        }
    });
}

// Vive con /listas: al salir se destruye y nada se conserva entre visitas.
@Injectable()
export class ListsState {
    private readonly api = inject(ShoppingApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private scope = this.key();
    private query: ListsQuery | null = null;
    private readonly receivedState = signal<Date | null>(null);

    readonly receivedAt = this.receivedState.asReadonly();
    readonly lists = new Block<ShoppingListPage>((error) => {
        const id = this.active.activeId();
        if (id !== null && isMissing(error)) {
            this.active.drop(id);
        }
    });

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
        stampOnReady(this.lists, this.now, (at) => {
            this.receivedState.set(at);
        });
    }

    load(query: ListsQuery): void {
        const id = this.activeId();
        if (id !== null) {
            this.query = query;
            this.lists.load(this.api.lists(id, query));
        }
    }

    // «Actualizar» no duplica un pedido en vuelo y conserva lo mostrado hasta que llegue la respuesta nueva.
    reload(): void {
        const id = this.activeId();
        if (id !== null && this.query !== null && !this.lists.loading()) {
            this.lists.load(this.api.lists(id, this.query));
        }
    }

    busy(): boolean {
        return this.lists.loading();
    }

    private activeId(): string | null {
        const id = this.active.activeId();
        if (id !== null) {
            this.sync(this.key());
        }
        return id;
    }

    private key(): string {
        return `${this.auth.user()?.id ?? ""}|${this.active.activeId() ?? ""}`;
    }

    private sync(key: string): void {
        if (key !== this.scope) {
            this.scope = key;
            this.lists.reset();
            this.query = null;
            this.receivedState.set(null);
        }
    }
}

export type DetailBlock = "header" | "items";

// Vive con /listas/:id; lee la lista por su id y no toca el hogar activo.
@Injectable()
export class ListState {
    private readonly api = inject(ShoppingApi);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private scope = this.key();
    private listId: string | null = null;
    private query: ItemsQuery | null = null;
    private readonly receivedState = signal<Date | null>(null);

    readonly receivedAt = this.receivedState.asReadonly();
    readonly header = new Block<ShoppingList>();
    readonly items = new Block<ShoppingListItemPage>();

    constructor() {
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
        stampOnReady(this.items, this.now, (at) => {
            this.receivedState.set(at);
        });
    }

    open(id: string): void {
        this.sync(this.key());
        if (this.listId !== id) {
            this.listId = id;
            this.query = null;
            this.items.reset();
        }
        this.header.load(this.api.list(id));
    }

    loadItems(query: ItemsQuery): void {
        const id = this.listId;
        if (id !== null) {
            this.query = query;
            this.items.load(this.api.items(id, query));
        }
    }

    reload(block: DetailBlock): void {
        const id = this.listId;
        if (id === null) {
            return;
        }
        if (block === "header") {
            this.header.load(this.api.list(id));
        } else if (this.query !== null) {
            this.items.load(this.api.items(id, this.query));
        }
    }

    // «Actualizar» no duplica un pedido que ya va en vuelo.
    reloadAll(): void {
        for (const block of ["header", "items"] as const) {
            if (!this[block].loading()) {
                this.reload(block);
            }
        }
    }

    // Tras cada escritura propia el encabezado se recarga en silencio: avance y «Gastado» los dice el servidor.
    reloadHeader(): void {
        const id = this.listId;
        if (id !== null) {
            this.header.refresh(this.api.list(id));
        }
    }

    // La respuesta del servidor reemplaza la fila; nunca hay marca optimista.
    applyPurchased(item: ShoppingListItem): void {
        this.items.update((page) => ({ ...page, data: page.data.map((row) => (row.id === item.id ? item : row)) }));
    }

    // El ítem nuevo va al final del orden `createdAt asc`: solo cabe aquí si se ve la última página con hueco y el filtro lo admite.
    appendItem(item: ShoppingListItem): void {
        const page = this.items.state().data;
        const fits =
            page !== null &&
            page.page >= page.totalPages &&
            page.data.length < page.limit &&
            this.query?.purchased !== true;
        if (page !== null && fits) {
            this.items.update((current) => ({
                ...current,
                data: [...current.data, item],
                total: current.total + 1,
                totalPages: Math.max(current.totalPages, 1),
            }));
        } else {
            this.reload("items");
        }
    }

    busy(): boolean {
        return this.header.loading() || this.items.loading();
    }

    private key(): string {
        return this.auth.user()?.id ?? "";
    }

    private sync(key: string): void {
        if (key !== this.scope) {
            this.scope = key;
            this.listId = null;
            this.query = null;
            this.header.reset();
            this.items.reset();
            this.receivedState.set(null);
        }
    }
}
