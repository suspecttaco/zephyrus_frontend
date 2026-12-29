// Fechas civiles AAAA-MM-DD: la comparación de cadenas respeta el calendario. El día del vencimiento aún no vence.
export function isOverdue(dueDate: string | null, open: boolean, today: string): boolean {
    return open && dueDate !== null && dueDate < today;
}
