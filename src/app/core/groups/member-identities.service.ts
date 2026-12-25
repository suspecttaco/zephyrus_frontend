import { effect, inject, Injectable, linkedSignal, untracked } from "@angular/core";
import { AuthService } from "../auth";

export interface MemberIdentity {
    userId: string;
    name: string;
    email: string | null;
}

@Injectable({ providedIn: "root" })
export class MemberIdentities {
    private readonly auth = inject(AuthService);
    private readonly entries = linkedSignal<string | null, ReadonlyMap<string, MemberIdentity>>({
        source: () => this.session(),
        computation: () => new Map(),
    });

    constructor() {
        // Sin una lectura, los datos de la sesión anterior seguirían en memoria hasta la siguiente consulta.
        effect(() => this.entries());
    }

    session(): string | null {
        return this.auth.user()?.id ?? null;
    }

    // `requestedBy` es la sesión que pidió los datos: una respuesta tardía de otra persona se descarta.
    record(people: readonly MemberIdentity[], requestedBy: string | null): void {
        untracked(() => {
            if (requestedBy !== this.session()) {
                return;
            }
            const current = this.entries();
            const changed = people.filter((person) => {
                const known = current.get(person.userId);
                return known?.name !== person.name || known.email !== person.email;
            });
            if (changed.length === 0) {
                return;
            }
            const next = new Map(current);
            for (const { userId, name, email } of changed) {
                next.set(userId, { userId, name, email });
            }
            this.entries.set(next);
        });
    }

    nameOf(userId: string): string | null {
        return this.entries().get(userId)?.name ?? null;
    }

    emailOf(userId: string): string | null {
        return this.entries().get(userId)?.email ?? null;
    }
}
