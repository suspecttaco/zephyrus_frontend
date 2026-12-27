import { Injectable, inject } from "@angular/core";
import { ApiClient, type components } from "../api";
import type { PreferencesChange } from "./preferences.model";

type UpdateBody = components["schemas"]["UpdateUserPreferences"];

@Injectable({ providedIn: "root" })
export class PreferencesApi {
    private readonly api = inject(ApiClient);

    get(userId: string) {
        return this.api.get("/usuarios/{id}/preferencias", { params: { path: { id: userId } } });
    }

    // El esquema declara uniones literales; el cliente tolera catálogos que crezcan y valida en ejecución.
    update(userId: string, body: PreferencesChange) {
        return this.api.patch("/usuarios/{id}/preferencias", {
            params: { path: { id: userId } },
            // La paleta viaja en mayúsculas; dentro de la app usa los nombres de sus atributos CSS.
            body: { ...body, palette: body.palette === null ? null : body.palette?.toUpperCase() } as UpdateBody,
        });
    }

    currencies() {
        return this.api.get("/monedas");
    }

    locales() {
        return this.api.get("/locales");
    }

    timeZones() {
        return this.api.get("/zonas-horarias");
    }
}
