import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AuthService } from "../auth";
import { roleOf, suffixId, type GroupRole } from "./group-model";
import { GroupsApi } from "./groups-api.service";
import { MemberIdentities } from "./member-identities.service";

export type RosterEntry =
    { status: "loading" } | { status: "failed" } | { status: "ready"; count: number; role: GroupRole | null };

const MAX_IN_FLIGHT = 4;

export function fallbackName(userId: string): string {
    return `Miembro ·${suffixId(userId)}`;
}

@Injectable({ providedIn: "root" })
export class MemberDirectory {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly identities = inject(MemberIdentities);
    private readonly rosters = signal<ReadonlyMap<string, RosterEntry>>(new Map());
    private readonly queue: string[] = [];
    private readonly tokens = new Map<string, number>();
    private running = 0;
    private nextToken = 1;
    private userId = this.auth.user()?.id ?? null;

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.userId) {
                    this.userId = id;
                    this.clear();
                }
            });
        });
    }

    knownName(userId: string): string | null {
        const session = this.auth.user();
        if (session?.id === userId) {
            return session.name;
        }
        return this.identities.nameOf(userId);
    }

    emailOf(userId: string): string | null {
        return this.identities.emailOf(userId);
    }

    nameOf(userId: string): string {
        return this.knownName(userId) ?? fallbackName(userId);
    }

    // Para un aviso que no puede esperar a que una pantalla cargue los miembros.
    async ensureName(groupId: string, userId: string): Promise<string> {
        if (this.knownName(userId) === null) {
            try {
                await firstValueFrom(this.api.members(groupId));
            } catch {
                // El aviso sale con el nombre de respaldo.
            }
        }
        return this.nameOf(userId);
    }

    rosterOf(groupId: string): RosterEntry | undefined {
        return this.rosters().get(groupId);
    }

    requestRosters(groupIds: readonly string[]): void {
        for (const id of groupIds) {
            const entry = this.rosters().get(id);
            if (entry === undefined || entry.status === "failed") {
                this.setRoster(id, { status: "loading" });
                this.tokens.set(id, this.nextToken++);
                this.queue.push(id);
            }
        }
        this.pump();
    }

    invalidateRoster(groupId: string): void {
        this.tokens.delete(groupId);
        const index = this.queue.indexOf(groupId);
        if (index >= 0) {
            this.queue.splice(index, 1);
        }
        this.rosters.update((current) => {
            const next = new Map(current);
            next.delete(groupId);
            return next;
        });
    }

    private clear(): void {
        this.queue.length = 0;
        this.tokens.clear();
        this.rosters.set(new Map());
    }

    private pump(): void {
        while (this.running < MAX_IN_FLIGHT) {
            const id = this.queue.shift();
            if (id === undefined) {
                return;
            }
            this.running++;
            void this.fetchRoster(id).finally(() => {
                this.running--;
                this.pump();
            });
        }
    }

    private async fetchRoster(id: string): Promise<void> {
        const token = this.tokens.get(id);
        try {
            const { data } = await firstValueFrom(this.api.members(id));
            if (this.tokens.get(id) === token) {
                this.setRoster(id, { status: "ready", count: data.length, role: roleOf(data, this.userId) });
            }
        } catch {
            if (this.tokens.get(id) === token) {
                this.setRoster(id, { status: "failed" });
            }
        }
    }

    private setRoster(id: string, entry: RosterEntry): void {
        this.rosters.update((current) => new Map(current).set(id, entry));
    }
}
