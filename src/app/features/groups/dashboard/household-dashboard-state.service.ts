import { computed, inject, Injectable, signal } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { BalancesApi, type DebtPayment, type DirectBalance, type NetBalance } from "@app/core/balances";
import { ActiveGroup, GroupsApi, type Group, type Member } from "@app/core/groups";
import { Block, civilStartIso, NOW, TIME_ZONE, todayCivil } from "@app/shared";
import { defer, finalize, map, type Observable } from "rxjs";
import { HouseholdDashboardApi } from "./household-dashboard-api.service";
import type {
    ActivitySummary,
    BudgetReport,
    ExpensePage,
    InvestmentsSummary,
    ListsSummary,
    LoansSummary,
} from "./household-dashboard-model";

export interface DashboardScope {
    groupId: string;
    month: string;
}

export type DashboardBlock =
    | "members"
    | "expenses"
    | "budgets"
    | "nets"
    | "plan"
    | "direct"
    | "debts"
    | "loans"
    | "lists"
    | "investments"
    | "activity";

const EVERY: readonly DashboardBlock[] = [
    "members",
    "expenses",
    "budgets",
    "nets",
    "plan",
    "direct",
    "debts",
    "loans",
    "lists",
    "investments",
    "activity",
];
const MONTHLY: readonly DashboardBlock[] = ["expenses", "budgets"];

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Injectable()
export class HouseholdDashboardState {
    private readonly api = inject(HouseholdDashboardApi);
    private readonly groups = inject(GroupsApi);
    private readonly balances = inject(BalancesApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly pending = signal(0);
    private readonly removed = signal(false);
    private scope: DashboardScope = { groupId: "", month: "" };
    private key = "";

    readonly group = new Block<Group>((error) => {
        if (isMissing(error)) {
            this.drop();
        }
    });
    readonly members = new Block<Member[]>((error) => {
        this.checkAccess(error);
    });
    readonly expenses = new Block<ExpensePage>((error) => {
        this.checkAccess(error);
    });
    readonly budgets = new Block<BudgetReport>((error) => {
        this.checkAccess(error);
    });
    readonly nets = new Block<NetBalance[]>((error) => {
        this.checkAccess(error);
    });
    readonly plan = new Block<DebtPayment[]>((error) => {
        this.checkAccess(error);
    });
    readonly direct = new Block<DirectBalance[]>((error) => {
        this.checkAccess(error);
    });
    readonly debts = new Block<number>((error) => {
        this.checkAccess(error);
    });
    readonly loans = new Block<LoansSummary>((error) => {
        this.checkAccess(error);
    });
    readonly lists = new Block<ListsSummary>((error) => {
        this.checkAccess(error);
    });
    readonly investments = new Block<InvestmentsSummary>((error) => {
        this.checkAccess(error);
    });
    readonly activity = new Block<ActivitySummary>((error) => {
        this.checkAccess(error);
    });

    readonly missing = computed(() => this.removed() || isMissing(this.group.state().error));
    readonly busy = computed(() => this.pending() > 0);

    load(next: DashboardScope): void {
        const key = `${this.auth.user()?.id ?? ""}|${next.groupId}`;
        const sameHousehold = key === this.key;
        const sameMonth = next.month === this.scope.month;
        this.key = key;
        this.scope = next;
        if (sameHousehold) {
            if (!sameMonth) {
                MONTHLY.forEach((block) => {
                    this.reload(block);
                });
            }
            return;
        }
        this.removed.set(false);
        this.group.reset();
        EVERY.forEach((name) => {
            this[name].reset();
        });
        this.reloadGroup();
        EVERY.forEach((name) => {
            this.reload(name);
        });
    }

    reloadGroup(): void {
        this.group.load(this.track(this.groups.get(this.scope.groupId)));
    }

    reload(name: DashboardBlock): void {
        this.run(name, (block, source) => {
            block.load(source);
        });
    }

    // Recarga sin esqueleto: conserva lo visible si falla.
    refresh(...names: readonly DashboardBlock[]): void {
        for (const name of names) {
            this.run(name, (block, source) => {
                block.refresh(source, (error) => {
                    this.checkAccess(error);
                });
            });
        }
    }

    refreshGroup(): void {
        this.group.refresh(this.track(this.groups.get(this.scope.groupId)), (error) => {
            if (isMissing(error)) {
                this.drop();
            }
        });
    }

    refreshAll(): void {
        this.refreshGroup();
        this.refresh(...EVERY);
    }

    private run(name: DashboardBlock, apply: <T>(block: Block<T>, source: Observable<T>) => void): void {
        const { groupId, month } = this.scope;
        const data = <T>(source: Observable<{ data: T }>) => source.pipe(map((body) => body.data));
        switch (name) {
            case "members":
                apply(this.members, this.track(data(this.groups.members(groupId))));
                break;
            case "expenses":
                apply(this.expenses, this.track(this.api.expenses(groupId, month)));
                break;
            case "budgets":
                apply(this.budgets, this.track(this.api.budgets(groupId, month)));
                break;
            case "nets":
                apply(this.nets, this.track(data(this.balances.nets(groupId))));
                break;
            case "plan":
                apply(this.plan, this.track(data(this.balances.plan(groupId))));
                break;
            case "direct":
                apply(this.direct, this.track(data(this.balances.direct(groupId))));
                break;
            case "debts":
                apply(this.debts, this.track(this.api.openDebts(groupId)));
                break;
            case "loans":
                apply(this.loans, this.track(this.api.activeLoans(groupId)));
                break;
            case "lists":
                apply(this.lists, this.track(this.api.openLists(groupId)));
                break;
            case "investments":
                apply(this.investments, this.track(this.api.activeInvestments(groupId)));
                break;
            default: {
                const todayStart = civilStartIso(todayCivil(this.now(), this.timeZone), this.timeZone);
                apply(this.activity, this.track(this.api.activity(groupId, todayStart)));
            }
        }
    }

    private track<T>(source: Observable<T>): Observable<T> {
        return defer(() => {
            this.pending.update((count) => count + 1);
            return source.pipe(
                finalize(() => {
                    this.pending.update((count) => count - 1);
                }),
            );
        });
    }

    // Un 403 en un bloque puede ser que ya no se pertenezca al hogar: lo decide el propio hogar.
    private checkAccess(error: unknown): void {
        if (error instanceof ApiError && error.status === 403 && this.group.state().status === "ready") {
            this.refreshGroup();
        }
    }

    private drop(): void {
        this.removed.set(true);
        this.active.drop(this.scope.groupId);
    }
}
