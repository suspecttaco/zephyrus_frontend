import { Injectable, inject } from "@angular/core";
import { ApiError, isLimitRejection, type LimitedFailure } from "@app/core/api";
import {
    ActiveGroup,
    GroupsApi,
    MemberDirectory,
    type Group,
    type GroupBody,
    type GroupRole,
    type Member,
    type NewMember,
} from "@app/core/groups";
import { firstValueFrom } from "rxjs";

export type GroupOutcome<T = void> =
    | { kind: "ok"; value: T }
    | { kind: "invalid"; error: ApiError }
    | { kind: "not_found" }
    | { kind: "gone" }
    | { kind: "conflict" }
    | { kind: "unprocessable"; error: ApiError }
    | LimitedFailure
    | { kind: "forbidden" }
    | { kind: "error"; error: unknown };

type Table = Partial<Record<number, Exclude<GroupOutcome["kind"], "ok" | "invalid" | "limited" | "error">>>;

function classify(error: unknown, table: Table): GroupOutcome<never> {
    if (!(error instanceof ApiError)) {
        return { kind: "error", error };
    }
    if (isLimitRejection(error)) {
        return { kind: "limited", error };
    }
    if (error.status === 400 && error.details.length > 0) {
        return { kind: "invalid", error };
    }
    const kind = table[error.status];
    if (kind === undefined) {
        return { kind: "error", error };
    }
    return kind === "unprocessable" ? { kind, error } : { kind };
}

@Injectable({ providedIn: "root" })
export class GroupMutations {
    private readonly api = inject(GroupsApi);
    private readonly active = inject(ActiveGroup);
    private readonly directory = inject(MemberDirectory);
    private readonly pending = new Map<string, Promise<unknown>>();

    create(body: GroupBody): Promise<GroupOutcome<Group>> {
        return this.once("create", { 403: "forbidden" }, async () => {
            const group = await firstValueFrom(this.api.create(body));
            this.active.upsert(group);
            return group;
        });
    }

    update(id: string, body: Partial<GroupBody>): Promise<GroupOutcome<Group>> {
        return this.once(`update:${id}`, { 403: "not_found", 404: "not_found" }, async () => {
            const group = await firstValueFrom(this.api.update(id, body));
            this.active.upsert(group);
            return group;
        });
    }

    remove(id: string): Promise<GroupOutcome> {
        return this.once(`remove:${id}`, { 403: "not_found", 404: "not_found", 409: "conflict" }, async () => {
            await firstValueFrom(this.api.remove(id));
            this.forget(id);
        });
    }

    leave(id: string, myId: string): Promise<GroupOutcome> {
        return this.once(`leave:${id}`, { 403: "forbidden", 404: "gone", 409: "conflict" }, async () => {
            await firstValueFrom(this.api.removeMember(id, myId));
            this.forget(id);
        });
    }

    addMember(id: string, target: NewMember, role: GroupRole): Promise<GroupOutcome<Member>> {
        const errors: Table = { 403: "forbidden", 404: "not_found", 409: "conflict", 422: "unprocessable" };
        return this.once(`add:${id}`, errors, async () => {
            const member = await firstValueFrom(this.api.addMember(id, { ...target, role }));
            this.directory.invalidateRoster(id);
            return member;
        });
    }

    setRole(id: string, userId: string, role: GroupRole): Promise<GroupOutcome<Member>> {
        const errors: Table = { 403: "forbidden", 404: "gone", 409: "conflict" };
        return this.once(`role:${id}:${userId}`, errors, async () => {
            const member = await firstValueFrom(this.api.setRole(id, userId, role));
            this.directory.invalidateRoster(id);
            return member;
        });
    }

    removeMember(id: string, userId: string): Promise<GroupOutcome> {
        const errors: Table = { 403: "forbidden", 404: "gone", 409: "conflict" };
        return this.once(`kick:${id}:${userId}`, errors, async () => {
            await firstValueFrom(this.api.removeMember(id, userId));
            this.directory.invalidateRoster(id);
        });
    }

    private forget(id: string): void {
        this.active.drop(id);
        this.directory.invalidateRoster(id);
    }

    // Una operación por objetivo a la vez: un segundo disparo comparte la petición en vuelo.
    private once<T>(key: string, errors: Table, run: () => Promise<T>): Promise<GroupOutcome<T>> {
        const inFlight = this.pending.get(key) as Promise<GroupOutcome<T>> | undefined;
        if (inFlight) {
            return inFlight;
        }
        const promise = run()
            .then(
                (value): GroupOutcome<T> => ({ kind: "ok", value }),
                (error: unknown): GroupOutcome<T> => classify(error, errors),
            )
            .finally(() => {
                this.pending.delete(key);
            });
        this.pending.set(key, promise);
        return promise;
    }
}
