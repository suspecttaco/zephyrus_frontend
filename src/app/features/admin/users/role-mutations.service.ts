import { Injectable, inject } from "@angular/core";
import { SystemUsers } from "@app/core/groups";
import { ROLE_LABELS, type GlobalRole } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { AdminAccess } from "../admin-access.service";
import { AdminApi } from "../admin-api.service";
import { SingleFlight, type AdminOutcome } from "../admin-outcome";
import { ADMIN_TEXTS } from "../admin-texts";
import type { UserRecord } from "./users-model";
import { UsersState } from "./users-state.service";

@Injectable()
export class RoleMutations {
    private readonly api = inject(AdminApi);
    private readonly state = inject(UsersState);
    private readonly users = inject(SystemUsers);
    private readonly access = inject(AdminAccess);
    private readonly toast = inject(ToastService);
    private readonly flights = new SingleFlight();

    // Repetir el PATCH es seguro: fija un valor, no lo incrementa.
    async change(user: UserRecord, role: GlobalRole): Promise<AdminOutcome<UserRecord>> {
        const outcome = await this.flights.run(`user:${user.id}`, () => this.api.changeRole(user.id, role));
        switch (outcome.kind) {
            case "ok":
                this.state.applyRole(outcome.value);
                void this.users.loadUsers(true);
                this.toast.show({
                    variant: "success",
                    message: ADMIN_TEXTS.roleDialog.changed(outcome.value.name, ROLE_LABELS[outcome.value.role]),
                });
                break;
            case "notFound":
                this.toast.show({ variant: "warning", message: ADMIN_TEXTS.roleDialog.gone });
                this.state.reload();
                void this.users.loadUsers(true);
                break;
            case "conflict":
                this.state.reload();
                break;
            case "forbidden":
                await this.access.handleForbidden();
                break;
            case "failed":
                if (outcome.unknownResult) {
                    this.state.reload();
                }
                break;
            case "invalid":
            case "limited":
                break;
        }
        return outcome;
    }

    busy(userId: string): boolean {
        return this.flights.busy(`user:${userId}`);
    }
}
