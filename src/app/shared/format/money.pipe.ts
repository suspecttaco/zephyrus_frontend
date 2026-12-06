import { Pipe, type PipeTransform } from "@angular/core";
import { formatMoney } from "./money";

@Pipe({ name: "zxMoney" })
export class MoneyPipe implements PipeTransform {
    transform(value: number | null | undefined, currency?: string, sign?: "auto" | "always"): string {
        return value === null || value === undefined ? "—" : formatMoney(value, { currency, sign });
    }
}
