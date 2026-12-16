import { Injectable, inject } from "@angular/core";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import { Block } from "@app/shared";
import { catchError, map, of, switchMap } from "rxjs";
import { PeopleApi } from "./people-api.service";
import type { Contact, PersonalDebtPage } from "./people-model";
import { DEBT_STATE_STATUS, type DebtListParams } from "./people-params";

// Vive con la lista de deudas: se destruye al salir y siempre pide de nuevo al volver.
@Injectable()
export class DebtsListState {
    private readonly api = inject(PeopleApi);
    private params: DebtListParams | null = null;

    readonly list = new Block<PersonalDebtPage>();
    readonly people = new Block<Contact[]>();

    constructor() {
        liveRefresh({
            kinds: ["installment"],
            scope: () => LIVE_ANY,
            reload: () => {
                this.refreshSilently();
            },
        });
    }

    load(params: DebtListParams): void {
        this.params = params;
        this.list.load(this.api.debts(this.query(params)));
    }

    reload(): void {
        if (this.params !== null && !this.list.loading()) {
            this.list.load(this.api.debts(this.query(this.params)));
        }
    }

    refreshSilently(): void {
        if (this.params !== null && this.list.state().status === "ready") {
            this.list.refresh(this.api.debts(this.query(this.params)));
        }
    }

    // Hasta 200 personas activas en dos pedidos; una persona archivada elegida en la URL se agrega con su propio pedido.
    loadPeople(selectedId: string | null): void {
        this.people.load(
            this.api.activePeople().pipe(
                switchMap((list) =>
                    selectedId === null || list.some((item) => item.id === selectedId)
                        ? of(list)
                        : this.api.contact(selectedId).pipe(
                              map((extra) => [...list, extra]),
                              catchError(() => of(list)),
                          ),
                ),
            ),
        );
    }

    private query(params: DebtListParams) {
        const status = DEBT_STATE_STATUS[params.state];
        return {
            page: params.page,
            ...(status === null ? {} : { estado: status }),
            ...(params.personId === null ? {} : { contactId: params.personId }),
        };
    }
}
