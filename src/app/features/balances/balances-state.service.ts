import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    BalancesApi,
    type DebtPayment,
    type DirectBalance,
    type HouseholdSummary,
    type MyShare,
    type NetBalance,
} from "@app/core/balances";
import { ActiveGroup, GroupsApi, type Member } from "@app/core/groups";
import { map, type Observable } from "rxjs";

export type BlockStatus = "idle" | "loading" | "ready" | "error";

export interface BlockState<T> {
    status: BlockStatus;
    data: T | null;
    error: unknown;
}

export type BalancesView = "main" | "mine";

export class Block<T> {
    private readonly current = signal<BlockState<T>>({ status: "idle", data: null, error: null });
    private attempt = 0;

    readonly state = this.current.asReadonly();
    readonly loading = computed(() => this.current().status === "loading");

    constructor(private readonly onError?: (error: unknown) => void) {}

    load(source: Observable<T>): void {
        const attempt = ++this.attempt;
        this.current.update((state) => ({ status: "loading", data: state.data, error: null }));
        source.subscribe({
            next: (data) => {
                if (attempt === this.attempt) {
                    this.current.set({ status: "ready", data, error: null });
                }
            },
            error: (error: unknown) => {
                if (attempt === this.attempt) {
                    this.current.set({ status: "error", data: null, error });
                    this.onError?.(error);
                }
            },
        });
    }

    reset(): void {
        this.attempt++;
        this.current.set({ status: "idle", data: null, error: null });
    }
}

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Injectable()
export class BalancesState {
    private readonly api = inject(BalancesApi);
    private readonly groups = inject(GroupsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private scope: string;

    // Solo `balances` decide descartar el hogar: los demás bloques pueden fallar sin que el hogar deje de existir.
    readonly nets = new Block<NetBalance[]>((error) => {
        const id = this.active.activeId();
        if (id !== null && isMissing(error)) {
            this.active.drop(id);
        }
    });
    readonly plan = new Block<DebtPayment[]>();
    readonly direct = new Block<DirectBalance[]>();
    readonly summary = new Block<HouseholdSummary>();
    readonly myShare = new Block<MyShare>();
    readonly members = new Block<Member[]>();

    readonly detailTick = signal(0);
    readonly detailBusy = signal(false);
    readonly detailDenied = signal(false);

    readonly myShareForbidden = computed(() => {
        const error = this.myShare.state().error;
        return this.detailDenied() || (error instanceof ApiError && error.status === 403);
    });

    constructor() {
        this.scope = this.key();
        effect(() => {
            const key = this.key();
            untracked(() => {
                this.sync(key);
            });
        });
    }

    busy(view: BalancesView): boolean {
        return view === "main"
            ? this.nets.loading() || this.plan.loading() || this.direct.loading() || this.summary.loading()
            : this.myShare.loading() || this.detailBusy();
    }

    loadMain(): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        this.nets.load(this.api.nets(id).pipe(map(({ data }) => data)));
        this.plan.load(this.api.plan(id).pipe(map(({ data }) => data)));
        this.direct.load(this.api.direct(id).pipe(map(({ data }) => data)));
        this.summary.load(this.api.summary(id).pipe(map(({ data }) => data)));
    }

    loadMyShare(): void {
        const id = this.activeId();
        if (id !== null) {
            this.myShare.load(this.api.myShare(id).pipe(map(({ data }) => data)));
        }
    }

    loadMembers(): void {
        const id = this.activeId();
        if (id !== null) {
            this.members.load(this.groups.members(id).pipe(map(({ data }) => data)));
        }
    }

    reload(block: "nets" | "plan" | "direct" | "summary" | "myShare"): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        switch (block) {
            case "nets":
                this.nets.load(this.api.nets(id).pipe(map(({ data }) => data)));
                break;
            case "plan":
                this.plan.load(this.api.plan(id).pipe(map(({ data }) => data)));
                break;
            case "direct":
                this.direct.load(this.api.direct(id).pipe(map(({ data }) => data)));
                break;
            case "summary":
                this.summary.load(this.api.summary(id).pipe(map(({ data }) => data)));
                break;
            default:
                this.loadMyShare();
        }
    }

    reloadAll(view: BalancesView): void {
        const id = this.activeId();
        if (id === null) {
            return;
        }
        if (view === "main") {
            if (!this.nets.loading()) {
                this.reload("nets");
            }
            if (!this.plan.loading()) {
                this.reload("plan");
            }
            if (!this.direct.loading()) {
                this.reload("direct");
            }
            if (!this.summary.loading()) {
                this.reload("summary");
            }
            return;
        }
        if (!this.myShare.loading()) {
            this.loadMyShare();
        }
        if (!this.detailBusy()) {
            this.detailTick.update((tick) => tick + 1);
        }
    }

    reset(): void {
        this.nets.reset();
        this.plan.reset();
        this.direct.reset();
        this.summary.reset();
        this.myShare.reset();
        this.members.reset();
        this.detailBusy.set(false);
        this.detailDenied.set(false);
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
            this.reset();
        }
    }
}
