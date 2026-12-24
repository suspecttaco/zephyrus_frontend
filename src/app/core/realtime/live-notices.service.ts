import { DOCUMENT, Injectable, inject } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { ExpenseCategories } from "@app/core/expense-categories";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { formatMoney, ToastService } from "@app/shared";
import type { Subscription } from "rxjs";
import { UnreadCountService } from "../notifications/unread-count.service";
import { isBalanceSignal, isInstallmentMessage, type RealtimeMessage } from "./realtime-model";
import { RealtimeClient } from "./realtime-client.service";
import { REALTIME_TEXTS } from "./realtime-texts";

export const NOTICE_PUSH_DELAY_MS = 1000;

@Injectable({ providedIn: "root" })
export class LiveNotices {
    private readonly client = inject(RealtimeClient);
    private readonly toast = inject(ToastService);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly active = inject(ActiveGroup);
    private readonly categories = inject(ExpenseCategories);
    private readonly unread = inject(UnreadCountService);
    private readonly document = inject(DOCUMENT);
    private subscription: Subscription | null = null;
    private pushTimer: ReturnType<typeof setTimeout> | null = null;

    start(): void {
        this.subscription ??= this.client.messages$.subscribe((message) => {
            this.onMessage(message);
        });
    }

    stop(): void {
        this.subscription?.unsubscribe();
        this.subscription = null;
        if (this.pushTimer !== null) {
            clearTimeout(this.pushTimer);
            this.pushTimer = null;
        }
    }

    private onMessage(message: RealtimeMessage): void {
        if (this.document.visibilityState !== "hidden") {
            this.announce(message);
        }
        // Varias notificaciones coinciden con un cambio de saldo o de mensualidades: se adelanta el sondeo.
        if (isBalanceSignal(message) || isInstallmentMessage(message)) {
            this.pushSoon();
        }
    }

    private pushSoon(): void {
        if (this.pushTimer !== null || this.document.visibilityState === "hidden") {
            return;
        }
        this.pushTimer = setTimeout(() => {
            this.pushTimer = null;
            void this.unread.refresh({ quiet: true, reason: "push" });
        }, NOTICE_PUSH_DELAY_MS);
    }

    private announce(message: RealtimeMessage): void {
        switch (message.type) {
            case "expense.created":
                if (message.data.paidBy !== this.auth.user()?.id && this.visibleGroup(message.groupId)) {
                    void this.announceExpense(message.groupId, message.data.paidBy, message.data.amountInCents);
                }
                return;
            case "budget.exceeded":
                this.toast.show({
                    variant: "warning",
                    message: REALTIME_TEXTS.budgetExceeded(
                        formatMoney(message.data.spentAmountInCents),
                        formatMoney(message.data.limitAmountInCents),
                        this.categories.byId(message.data.categoryId)?.name ?? null,
                    ),
                });
                return;
            case "installment.charged":
                this.toast.show({
                    variant: "info",
                    message: REALTIME_TEXTS.installmentCharged(
                        message.data.paidInstallments,
                        message.data.totalInstallments,
                    ),
                });
                return;
            default:
                return;
        }
    }

    private async announceExpense(groupId: string, paidBy: string, amountInCents: number): Promise<void> {
        const listening = this.subscription;
        const session = this.auth.user()?.id;
        const name = this.directory.knownName(paidBy) ?? (await this.directory.ensureName(groupId, paidBy));
        if (this.subscription !== listening || this.auth.user()?.id !== session) {
            return;
        }
        this.toast.show({
            variant: "info",
            message: REALTIME_TEXTS.expenseByOther(name, formatMoney(amountInCents), this.householdSuffix(groupId)),
        });
    }

    private visibleGroup(groupId: string): boolean {
        const groups = this.active.groups();
        return groups === null || groups.some((group) => group.id === groupId);
    }

    private householdSuffix(groupId: string): string | null {
        const groups = this.active.groups();
        if (groups === null || groups.length < 2) {
            return null;
        }
        return groups.find((group) => group.id === groupId)?.name ?? null;
    }
}
