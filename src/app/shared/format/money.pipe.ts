import { Pipe, type PipeTransform } from "@angular/core";
import { formatMoney } from "./money";

// Impuro: formatMoney lee las señales de formato y la plantilla debe reaccionar al guardar una preferencia.
@Pipe({ name: "zxMoney", pure: false })
export class MoneyPipe implements PipeTransform {
    transform(value: number | null | undefined, currency?: string, sign?: "auto" | "always"): string {
        return value === null || value === undefined ? "—" : formatMoney(value, { currency, sign });
    }
}
