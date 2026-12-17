import { Injectable, inject } from "@angular/core";
import { LoansApi } from "./loans-api.service";
import { SingleFlight, type LiOutcome } from "./li-outcome";
import type { CreateLoanBody, Loan, LoanPaymentResult } from "./loans-investments-model";

@Injectable({ providedIn: "root" })
export class LoanMutations {
    private readonly api = inject(LoansApi);
    private readonly flights = new SingleFlight();

    create(body: CreateLoanBody): Promise<LiOutcome<Loan>> {
        return this.flights.run(`prestamo|crear|${body.groupId}`, () => this.api.create(body));
    }

    pay(id: string, amountInCents: number): Promise<LiOutcome<LoanPaymentResult>> {
        return this.flights.run(`abono|${id}`, () => this.api.pay(id, amountInCents));
    }

    liquidate(id: string): Promise<LiOutcome<Loan>> {
        return this.flights.run(`liquidar|${id}`, () => this.api.liquidate(id));
    }
}
