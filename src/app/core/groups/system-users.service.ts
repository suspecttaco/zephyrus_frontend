import { computed, effect, inject, Injectable, signal, untracked } from "@angular/core";
import { firstValueFrom } from "rxjs";
import { AuthService } from "../auth";
import type { DirectoryUser } from "./group-model";
import { GroupsApi } from "./groups-api.service";
import { MemberIdentities } from "./member-identities.service";

export type UsersStatus = "idle" | "loading" | "ready" | "error";

const USERS_PAGE = 100;

@Injectable({ providedIn: "root" })
export class SystemUsers {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly identities = inject(MemberIdentities);
    private readonly usersState = signal<DirectoryUser[]>([]);
    private readonly totalState = signal(0);
    private readonly statusState = signal<UsersStatus>("idle");
    private page = 0;
    private attempt = 0;
    private userId = this.auth.user()?.id ?? null;

    readonly users = this.usersState.asReadonly();
    readonly usersTotal = this.totalState.asReadonly();
    readonly usersStatus = this.statusState.asReadonly();
    readonly hasMoreUsers = computed(() => this.usersState().length < this.totalState());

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

    async loadUsers(force = false): Promise<void> {
        if (this.auth.role() !== "HOUSEHOLD_ADMIN") {
            return;
        }
        const status = this.statusState();
        if (!force && (status === "loading" || status === "ready")) {
            return;
        }
        const current = ++this.attempt;
        this.statusState.set("loading");
        try {
            const page = await this.fetch(1);
            if (current === this.attempt) {
                this.page = 1;
                this.usersState.set(page.data);
                this.totalState.set(page.total);
                this.statusState.set("ready");
            }
        } catch {
            if (current === this.attempt) {
                this.statusState.set("error");
            }
        }
    }

    async loadMoreUsers(): Promise<void> {
        if (this.statusState() !== "ready" || !this.hasMoreUsers()) {
            return;
        }
        const current = ++this.attempt;
        this.statusState.set("loading");
        try {
            const page = await this.fetch(this.page + 1);
            if (current === this.attempt) {
                this.page += 1;
                this.usersState.update((list) => [...list, ...page.data]);
                this.totalState.set(page.total);
                this.statusState.set("ready");
            }
        } catch {
            if (current === this.attempt) {
                this.statusState.set("ready");
            }
        }
    }

    private async fetch(number: number) {
        const session = this.identities.session();
        const page = await firstValueFrom(this.api.users(number, USERS_PAGE));
        this.identities.record(
            page.data.map(({ id, name, email }) => ({ userId: id, name, email })),
            session,
        );
        return page;
    }

    private clear(): void {
        this.attempt++;
        this.usersState.set([]);
        this.totalState.set(0);
        this.page = 0;
        this.statusState.set("idle");
    }
}
