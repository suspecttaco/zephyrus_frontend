import { Injectable, inject } from "@angular/core";
import { API_BASE_URL } from "@app/core/api";
import { ServerWake } from "@app/core/connection";
import { EXTERNAL_NAVIGATION } from "./external-navigation";
import { GoogleProviders } from "./google-providers";
import { safeReturnUrl } from "./return-url";
import { SessionHint } from "./session-hint";
import { STORAGE } from "./session-store";

export const GOOGLE_FLOW_KEY = "zx.google-flow";

export interface GoogleFlow {
    readonly remember: boolean;
    readonly retorno: string | null;
    readonly modo: "login" | "register";
}

@Injectable({ providedIn: "root" })
export class GoogleSignIn {
    private readonly wake = inject(ServerWake);
    private readonly hint = inject(SessionHint);
    private readonly providers = inject(GoogleProviders);
    private readonly storage = inject(STORAGE);
    private readonly navigate = inject(EXTERNAL_NAVIGATION);
    private readonly url = `${inject(API_BASE_URL)}/auth/google/start`;

    // false: el servidor no despertó y no se sale de la página.
    async start(flow: GoogleFlow, stillWanted: () => boolean = () => true): Promise<boolean> {
        if (!(await this.wake.ensureAwake())) {
            return false;
        }
        // Con Google desactivado la salida acabaría en el 404 de la API.
        if ((await this.providers.confirm()) && stillWanted()) {
            this.save({ ...flow, retorno: safeReturnUrl(flow.retorno) });
            // Con el marcador anterior, el arranque de la vuelta revocaría la cookie recién emitida.
            this.hint.clear();
            this.navigate(this.url);
        }
        return true;
    }

    // Sin datos (otra pestaña o almacenamiento borrado) se entra sin «mantener sesión» y a Inicio.
    read(): GoogleFlow {
        try {
            const raw: unknown = JSON.parse(this.storage?.getItem(GOOGLE_FLOW_KEY) ?? "null");
            const flow = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
            return {
                remember: flow["remember"] === true,
                retorno: safeReturnUrl(typeof flow["retorno"] === "string" ? flow["retorno"] : null),
                modo: flow["modo"] === "register" ? "register" : "login",
            };
        } catch {
            return { remember: false, retorno: null, modo: "login" };
        }
    }

    clear(): void {
        try {
            this.storage?.removeItem(GOOGLE_FLOW_KEY);
        } catch {
            // Se sobrescribe en la siguiente salida.
        }
    }

    private save(flow: GoogleFlow): void {
        try {
            this.storage?.setItem(GOOGLE_FLOW_KEY, JSON.stringify(flow));
        } catch {
            // Sin almacenamiento la vuelta usa los valores por defecto.
        }
    }
}
