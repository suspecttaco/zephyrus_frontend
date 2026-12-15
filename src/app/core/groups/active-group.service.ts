import { Injectable, InjectionToken, computed, effect, inject, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AuthService } from "../auth";
import { sortByName, type Group } from "./group-model";
import { GroupsApi } from "./groups-api.service";

export type ActiveGroupStatus = "idle" | "loading" | "ready" | "error";

const KEY_PREFIX = "zx.household.";
const SELECTOR_LIMIT = 100;

function safeLocalStorage(): Storage | null {
    try {
        return "localStorage" in globalThis ? globalThis.localStorage : null;
    } catch {
        return null;
    }
}

export const HOUSEHOLD_STORAGE = new InjectionToken<Storage | null>("HOUSEHOLD_STORAGE", {
    factory: safeLocalStorage,
});

@Injectable({ providedIn: "root" })
export class ActiveGroup {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly storage = inject(HOUSEHOLD_STORAGE);
    private readonly groupsState = signal<Group[] | null>(null);
    private readonly statusState = signal<ActiveGroupStatus>("idle");
    private readonly activeIdState = signal<string | null>(null);
    private readonly droppedState = signal<{ id: string; seq: number } | null>(null);
    private attempt = 0;
    private userId = this.auth.user()?.id ?? null;

    readonly groups = this.groupsState.asReadonly();
    readonly status = this.statusState.asReadonly();
    readonly activeId = this.activeIdState.asReadonly();
    readonly lastDropped = this.droppedState.asReadonly();
    readonly active = computed(() => this.groupsState()?.find((group) => group.id === this.activeIdState()) ?? null);

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.userId) {
                    this.userId = id;
                    this.reset();
                }
                if (id !== null) {
                    this.load();
                }
            });
        });
    }

    load(): void {
        if (this.statusState() === "idle" && this.userId !== null) {
            void this.fetch();
        }
    }

    refresh(): void {
        if (this.userId !== null) {
            void this.fetch();
        }
    }

    select(id: string): void {
        if (this.groupsState()?.some((group) => group.id === id) !== true) {
            return;
        }
        this.activeIdState.set(id);
        this.write(id);
    }

    upsert(group: Group): void {
        const list = this.groupsState() ?? [];
        const exists = list.some((item) => item.id === group.id);
        this.groupsState.set(
            sortByName(exists ? list.map((item) => (item.id === group.id ? group : item)) : [...list, group]),
        );
        if (this.statusState() === "idle") {
            this.statusState.set("ready");
        }
        if (this.activeIdState() === null) {
            this.select(group.id);
        }
    }

    drop(id: string): void {
        const list = this.groupsState();
        this.droppedState.update((last) => ({ id, seq: (last?.seq ?? 0) + 1 }));
        if (list === null) {
            return;
        }
        const index = list.findIndex((group) => group.id === id);
        const rest = list.filter((group) => group.id !== id);
        this.groupsState.set(rest);
        if (this.activeIdState() === id) {
            const next = rest.at(Math.min(Math.max(index, 0), rest.length - 1)) ?? null;
            this.activeIdState.set(next?.id ?? null);
            this.write(next?.id ?? null);
        }
    }

    reset(): void {
        this.attempt++;
        this.groupsState.set(null);
        this.statusState.set("idle");
        this.activeIdState.set(null);
    }

    private async fetch(): Promise<void> {
        const current = ++this.attempt;
        if (this.groupsState() === null) {
            this.statusState.set("loading");
        }
        try {
            const page = await firstValueFrom(this.api.list(1, SELECTOR_LIMIT, "name", "asc"));
            if (current !== this.attempt) {
                return;
            }
            const groups = sortByName(page.data);
            this.groupsState.set(groups);
            this.activeIdState.set(this.pick(groups));
            this.statusState.set("ready");
        } catch {
            if (current === this.attempt) {
                this.statusState.set("error");
            }
        }
    }

    private pick(groups: readonly Group[]): string | null {
        const has = (id: string | null): id is string => id !== null && groups.some((group) => group.id === id);
        const current = this.activeIdState();
        if (has(current)) {
            return current;
        }
        const stored = this.read();
        return has(stored) ? stored : (groups[0]?.id ?? null);
    }

    private key(): string | null {
        return this.userId === null ? null : `${KEY_PREFIX}${this.userId}`;
    }

    private read(): string | null {
        const key = this.key();
        try {
            return key === null ? null : (this.storage?.getItem(key) ?? null);
        } catch {
            return null;
        }
    }

    private write(id: string | null): void {
        const key = this.key();
        if (key === null) {
            return;
        }
        try {
            if (id === null) {
                this.storage?.removeItem(key);
            } else {
                this.storage?.setItem(key, id);
            }
        } catch {
            // Sin almacenamiento (modo privado) el hogar activo vive solo en memoria.
        }
    }
}
