import { Pipe, inject, type PipeTransform } from "@angular/core";
import { NOW, TIME_ZONE } from "./clock";
import { formatDate, type DateStyle } from "./date";

@Pipe({ name: "zxDate" })
export class DatePipe implements PipeTransform {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    transform(value: string | Date | null | undefined, style?: DateStyle): string {
        return value === null || value === undefined
            ? "—"
            : formatDate(value, { now: this.now(), timeZone: this.timeZone }, style);
    }
}
