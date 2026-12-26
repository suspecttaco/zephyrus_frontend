import { Injectable, inject } from "@angular/core";
import { map } from "rxjs";
import { ReportsApi } from "./reports-api.service";
import { exportFileName, parseContentDisposition, type ExportFormat } from "./reports-model";
import { SingleFlight, type WriteOutcome } from "@app/core/api/write-outcome";
import { civilOf, type PeriodQuery } from "./reports-time";

export interface ExportedFile {
    blob: Blob;
    name: string;
}

const EXPECTED_TYPES = {
    excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    pdf: "application/pdf",
} as const satisfies Record<ExportFormat, string>;

export type ExportOutcome = WriteOutcome<ExportedFile> | { kind: "invalid" };

@Injectable({ providedIn: "root" })
export class ExportActions {
    private readonly api = inject(ReportsApi);
    private readonly flights = new SingleFlight();

    key(groupId: string, format: ExportFormat): string {
        return `export:${groupId}:${format}`;
    }

    busy(groupId: string, format: ExportFormat): boolean {
        return this.flights.busy(this.key(groupId, format));
    }

    // Un cuerpo vacío o de otro tipo (p. ej. el HTML de respaldo de una SPA) no es un informe.
    async run(format: ExportFormat, groupId: string, period: PeriodQuery): Promise<ExportOutcome> {
        const outcome = await this.flights.run(this.key(groupId, format), () =>
            this.api.download(format, groupId, period).pipe(
                map((response) => ({
                    blob: response.body,
                    name:
                        parseContentDisposition(response.headers.get("Content-Disposition")) ??
                        exportFileName(format, period, civilOf),
                })),
            ),
        );
        if (outcome.kind !== "ok") {
            return outcome;
        }
        const { blob, name } = outcome.value;
        if (blob === null || blob.size === 0 || !blob.type.toLowerCase().startsWith(EXPECTED_TYPES[format])) {
            return { kind: "invalid" };
        }
        return { kind: "ok", value: { blob, name } };
    }
}

// El enlace temporal se revoca en el siguiente turno: el navegador ya tomó la descarga.
export function saveFile(file: ExportedFile, doc: Document = document): void {
    const url = URL.createObjectURL(file.blob);
    const link = doc.createElement("a");
    link.href = url;
    link.download = file.name;
    link.hidden = true;
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 0);
}
