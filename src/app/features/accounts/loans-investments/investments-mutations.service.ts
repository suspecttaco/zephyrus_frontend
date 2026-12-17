import { Injectable, inject } from "@angular/core";
import { InvestmentsApi } from "./investments-api.service";
import { SingleFlight, type LiOutcome } from "./li-outcome";
import type {
    ContributionResult,
    CreateContributionBody,
    CreateInvestmentBody,
    CreateReturnBody,
    Investment,
    ReturnResult,
} from "./loans-investments-model";

@Injectable({ providedIn: "root" })
export class InvestmentMutations {
    private readonly api = inject(InvestmentsApi);
    private readonly flights = new SingleFlight();

    create(body: CreateInvestmentBody): Promise<LiOutcome<Investment>> {
        return this.flights.run(`inversion|crear|${body.groupId}`, () => this.api.create(body));
    }

    contribute(id: string, body: CreateContributionBody): Promise<LiOutcome<ContributionResult>> {
        return this.flights.run(`aporte|${id}`, () => this.api.contribute(id, body));
    }

    registerReturn(id: string, body: CreateReturnBody): Promise<LiOutcome<ReturnResult>> {
        return this.flights.run(`rendimiento|${id}`, () => this.api.registerReturn(id, body));
    }
}
