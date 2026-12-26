import { formatMoney } from "@app/shared";
import { statementOf, type StatementSource } from "../statement-payable";
import { CARD_TEXTS } from "./card-texts";

const WARNING_DAYS = 3;

export interface CutOffChip {
    text: string;
    warning: boolean;
}

export function cutOffChip(days: number): CutOffChip {
    const text =
        days === 0 ? CARD_TEXTS.cutOffToday : days === 1 ? CARD_TEXTS.cutOffTomorrow : CARD_TEXTS.cutOffInDays(days);
    return { text, warning: days <= WARNING_DAYS };
}

// El mockup móvil escribe «$5,000» sin centavos en la línea del total; los importes con centavos se conservan.
export function plainMoney(cents: number): string {
    return formatMoney(cents).replace(/\.00$/, "");
}

export interface StatementView {
    cutOffDate: string | null;
    dueDate: string | null;
    days: number | null;
    balanceInCents: number;
    paidInCents: number;
    payableInCents: number;
    unbilledInCents: number;
    owes: boolean;
}

// Con «por pagar» en cero no hay fecha ni aviso de pago: el estado queda como información.
export function statementView(source: Partial<StatementSource> | null | undefined): StatementView | null {
    const statement = statementOf(source);
    if (statement === null) {
        return null;
    }
    const owes = statement.payableInCents > 0;
    return {
        cutOffDate: statement.cutOffDate,
        dueDate: owes ? statement.dueDate : null,
        days: owes ? statement.days : null,
        balanceInCents: statement.balanceInCents,
        paidInCents: statement.paidInCents,
        payableInCents: statement.payableInCents,
        unbilledInCents: statement.unbilledInCents,
        owes,
    };
}
