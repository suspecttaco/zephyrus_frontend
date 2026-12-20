import { addCivilDays, civilDaysBetween } from "@app/shared";
import { statementOf, type StatementSource } from "./statement-payable";

export interface CardDatesInput extends Partial<StatementSource> {
    cutOffDay: number | null;
    paymentDueDays: number | null;
    currentPaymentDueDate: string | null;
    daysUntilPaymentDue: number | null;
    nextCutOffDate: string | null;
    nextPaymentDueDate: string | null;
}

export interface PendingStatement {
    statementCutOff: string;
    dueDate: string;
    days: number;
}

export interface OpenCycle {
    cutOff: string;
    dueDate: string;
    days: number;
}

export interface CardDates {
    pending: PendingStatement | null;
    open: OpenCycle | null;
    deadline: string | null;
}

function pendingOf(card: CardDatesInput, configured: boolean, today: string): PendingStatement | null {
    const statement = statementOf(card);
    if (statement !== null) {
        return statement.payableInCents > 0 && statement.dueDate !== null && statement.cutOffDate !== null
            ? {
                  statementCutOff: statement.cutOffDate,
                  dueDate: statement.dueDate,
                  days: statement.days ?? civilDaysBetween(today, statement.dueDate),
              }
            : null;
    }
    return configured && card.currentPaymentDueDate !== null
        ? {
              statementCutOff: addCivilDays(card.currentPaymentDueDate, -(card.paymentDueDays ?? 0)),
              dueDate: card.currentPaymentDueDate,
              days: card.daysUntilPaymentDue ?? civilDaysBetween(today, card.currentPaymentDueDate),
          }
        : null;
}

// El backend entrega el pago del estado ya cerrado (current) sin su fecha de corte y el del ciclo abierto (next) con la suya; cada fecha de pago se empareja solo con el corte de su propio estado.
export function cardDates(card: CardDatesInput, today: string): CardDates {
    const configured = card.cutOffDay !== null && card.paymentDueDays !== null;
    const pending = pendingOf(card, configured, today);
    const open =
        configured && card.nextCutOffDate !== null && card.nextPaymentDueDate !== null
            ? {
                  cutOff: card.nextCutOffDate,
                  dueDate: card.nextPaymentDueDate,
                  days: civilDaysBetween(today, card.nextPaymentDueDate),
              }
            : null;
    return { pending, open, deadline: pending?.dueDate ?? open?.dueDate ?? null };
}
