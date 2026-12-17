import { Injectable, effect, inject, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { liveRefresh } from "@app/core/realtime";
import { Block } from "@app/shared";
import { LoansApi } from "./loans-api.service";
import type { Loan, LoanPaymentPage } from "./loans-investments-model";

// Vive con /prestamos/:id: el préstamo y sus abonos son bloques independientes con su propio contador de intentos.
@Injectable()
export class LoanDetailState {
    private readonly api = inject(LoansApi);
    private readonly auth = inject(AuthService);
    private scope = this.auth.user()?.id ?? "";
    private id: string | null = null;
    private paymentsPage = 1;

    readonly loan = new Block<Loan>();
    readonly payments = new Block<LoanPaymentPage>();

    constructor() {
        effect(() => {
            const key = this.auth.user()?.id ?? "";
            untracked(() => {
                if (key !== this.scope) {
                    this.scope = key;
                    this.loan.reset();
                    this.payments.reset();
                }
            });
        });
        liveRefresh({
            kinds: ["balance"],
            scope: () => this.loan.state().data?.groupId ?? null,
            reload: () => {
                this.refreshSilently();
            },
        });
    }

    open(id: string, page: number): void {
        this.id = id;
        this.paymentsPage = page;
        this.reloadLoan();
        this.reloadPayments();
    }

    reloadLoan(): void {
        if (this.id !== null) {
            this.loan.load(this.api.get(this.id));
        }
    }

    reloadPayments(page = this.paymentsPage): void {
        if (this.id !== null) {
            this.paymentsPage = page;
            this.payments.load(this.api.payments(this.id, { page }));
        }
    }

    reloadAll(): void {
        if (!this.loan.loading()) {
            this.reloadLoan();
        }
        if (!this.payments.loading()) {
            this.reloadPayments();
        }
    }

    busy(): boolean {
        return this.loan.loading() || this.payments.loading();
    }

    private refreshSilently(): void {
        if (this.id === null) {
            return;
        }
        if (this.loan.state().status === "ready") {
            this.loan.refresh(this.api.get(this.id));
        }
        if (this.payments.state().status === "ready") {
            this.payments.refresh(this.api.payments(this.id, { page: this.paymentsPage }));
        }
    }
}
