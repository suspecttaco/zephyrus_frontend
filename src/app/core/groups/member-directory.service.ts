import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AuthService } from "../auth";
import { roleOf, suffixId, type DirectoryUser, type GroupRole } from "./group-model";
import { GroupsApi } from "./groups-api.service";

export type RosterEntry =
    { status: "loading" } | { status: "failed" } | { status: "ready"; count: number; role: GroupRole | null };

export type UsersStatus = "idle" | "loading" | "ready" | "error";

const MAX_IN_FLIGHT = 4;
const USERS_PAGE = 100;

export function fallbackName(userId: string): string {
    return `Miembro ·${suffixId(userId)}`;
}

@Injectable({ providedIn: "root" })
export class MemberDirectory {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly remembered = signal<ReadonlyMap<string, string>>(new Map());
    private readonly usersState = signal<DirectoryUser[]>([]);
    private readonly totalState = signal(0);
    private readonly usersStatusState = signal<UsersStatus>("idle");
    private readonly rosters = signal<ReadonlyMap<string, RosterEntry>>(new Map());
    private readonly queue: string[] = [];
    private readonly tokens = new Map<string, number>();
    private usersPage = 0;
    private usersAttempt = 0;
    private running = 0;
    private nextToken = 1;
    private userId = this.auth.user()?.id ?? null;

    readonly users = this.usersState.asReadonly();
    readonly usersTotal = this.totalState.asReadonly();
    readonly usersStatus = this.usersStatusState.asReadonly();
    readonly hasMoreUsers = computed(() => this.usersState().length < this.totalState());

    private readonly userNames = computed(() => new Map(this.usersState().map((user) => [user.id, user.name])));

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
        return this.userNames().get(userId) ?? this.remembered().get(userId) ?? null;
    }

    nameOf(userId: string): string {
        return this.knownName(userId) ?? fallbackName(userId);
    }

    remember(userId: string, name: string): void {
        this.remembered.update((current) => new Map(current).set(userId, name));
    }

    async loadUsers(force = false): Promise<void> {
        if (this.auth.role() !== "HOUSEHOLD_ADMIN") {
            return;
        }
        const status = this.usersStatusState();
        if (!force && (status === "loading" || status === "ready")) {
            return;
        }
        const current = ++this.usersAttempt;
        this.usersStatusState.set("loading");
        try {
            const page = await firstValueFrom(this.api.users(1, USERS_PAGE));
            if (current === this.usersAttempt) {
                this.usersPage = 1;
                this.usersState.set(page.data);
                this.totalState.set(page.total);
                this.usersStatusState.set("ready");
            }
        } catch {
            if (current === this.usersAttempt) {
                this.usersStatusState.set("error");
            }
        }
    }

    async loadMoreUsers(): Promise<void> {
        if (this.usersStatusState() !== "ready" || !this.hasMoreUsers()) {
            return;
        }
        const current = ++this.usersAttempt;
        this.usersStatusState.set("loading");
        try {
            const page = await firstValueFrom(this.api.users(this.usersPage + 1, USERS_PAGE));
            if (current === this.usersAttempt) {
                this.usersPage += 1;
                this.usersState.update((list) => [...list, ...page.data]);
                this.totalState.set(page.total);
                this.usersStatusState.set("ready");
            }
        } catch {
            if (current === this.usersAttempt) {
                this.usersStatusState.set("ready");
            }
        }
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
        this.usersAttempt++;
        this.remembered.set(new Map());
        this.usersState.set([]);
        this.totalState.set(0);
        this.usersPage = 0;
        this.usersStatusState.set("idle");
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
