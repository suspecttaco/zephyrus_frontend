import { Injectable } from "@angular/core";

interface Attempt {
    signature: string;
    key: string;
    unknown: boolean;
}

export type AttemptResult = "unknown" | "definitive";

// Solo en memoria: la clave nunca se guarda en el navegador.
@Injectable({ providedIn: "root" })
export class IntentKeys {
    private readonly attempts = new Map<string, Attempt>();

    // La misma clave solo se repite tras un resultado desconocido y con el mismo cuerpo: con otro cuerpo el servidor daría 409.
    keyFor(scope: string, body: unknown): string {
        const signature = JSON.stringify(body);
        const known = this.attempts.get(scope);
        if (known?.unknown === true && known.signature === signature) {
            return known.key;
        }
        const key = crypto.randomUUID();
        this.attempts.set(scope, { signature, key, unknown: false });
        return key;
    }

    settle(scope: string, body: unknown, result: AttemptResult): void {
        if (result === "definitive") {
            this.attempts.delete(scope);
            return;
        }
        const known = this.attempts.get(scope);
        if (known?.signature === JSON.stringify(body)) {
            known.unknown = true;
        }
    }

    forget(scope: string): void {
        this.attempts.delete(scope);
    }
}
