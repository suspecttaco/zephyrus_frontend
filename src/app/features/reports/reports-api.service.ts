import { HttpClient, type HttpResponse } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { API_BASE_URL, ApiClient } from "@app/core/api";
import { map, type Observable } from "rxjs";
import type { ExportFormat } from "./reports-model";
import type { PeriodQuery } from "./reports-time";

const EXPORT_PATH = {
    excel: "/reportes/exportar/excel",
    csv: "/reportes/exportar/csv",
    pdf: "/reportes/exportar/pdf",
} as const satisfies Record<ExportFormat, string>;

@Injectable({ providedIn: "root" })
export class ReportsApi {
    private readonly api = inject(ApiClient);
    private readonly http = inject(HttpClient);
    private readonly baseUrl = inject(API_BASE_URL);

    budget(groupId: string, period: PeriodQuery) {
        return this.api
            .get("/reportes/gasto-vs-presupuesto", { params: { query: { grupo: groupId, ...period } } })
            .pipe(map((body) => body.data));
    }

    balance(groupId: string, period: PeriodQuery) {
        return this.api
            .get("/reportes/balance", { params: { query: { grupo: groupId, ...period } } })
            .pipe(map((body) => body.data));
    }

    distribution(groupId: string, period: PeriodQuery) {
        return this.api
            .get("/reportes/distribucion-gastos", { params: { query: { grupo: groupId, ...period } } })
            .pipe(map((body) => body.data));
    }

    analytics(groupId: string, period: PeriodQuery) {
        return this.api
            .get("/reportes/analitica", { params: { query: { grupo: groupId, ...period } } })
            .pipe(map((body) => body.data));
    }

    // Solo cuentas propias: sin `grupo` la respuesta no trae cifras de ningún hogar. Solo admite `mes`.
    monthly(month: string) {
        return this.api.get("/reportes/mensual", { params: { query: { mes: month } } }).pipe(map((body) => body.data));
    }

    personalBalance() {
        return this.api.get("/reportes/personal/balance").pipe(map((body) => body.data));
    }

    personalDistribution(period: PeriodQuery) {
        return this.api
            .get("/reportes/personal/distribucion-gastos", { params: { query: { ...period } } })
            .pipe(map((body) => body.data));
    }

    // Pasa por los interceptores de sesión y de errores; un error llega como Blob JSON y el interceptor lo lee.
    download(format: ExportFormat, groupId: string, period: PeriodQuery): Observable<HttpResponse<Blob>> {
        return this.http.get(this.baseUrl + EXPORT_PATH[format], {
            params: { grupo: groupId, ...period },
            observe: "response",
            responseType: "blob",
        });
    }
}
