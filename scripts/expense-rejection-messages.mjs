export function readExpenseRejectionMessages(httpSource) {
    const block = /const EXPENSE_REJECTION_MESSAGES[^{]*\{([\s\S]*?)\n\};/.exec(httpSource);
    if (!block) {
        throw new Error("No se encontró EXPENSE_REJECTION_MESSAGES en http.ts");
    }
    const entries = [...block[1].matchAll(/(\w+):\s*"([^"]*)"/g)].map((match) => [match[1], match[2]]);
    if (entries.length === 0) {
        throw new Error("EXPENSE_REJECTION_MESSAGES de http.ts no contiene mensajes");
    }
    return Object.fromEntries(entries);
}

export function compareExpenseRejections(backend, clientReasons, knownMessages) {
    const differences = [];
    const reasons = Object.keys(backend);
    for (const reason of reasons) {
        if (!clientReasons.includes(reason)) differences.push(`Nuevo en el backend (reasons): ${reason}`);
    }
    for (const reason of clientReasons) {
        if (!reasons.includes(reason)) differences.push(`Ausente en el backend (reasons): ${reason}`);
    }
    for (const reason of reasons) {
        const text = `${reason}: ${backend[reason]}`;
        if (knownMessages[reason] !== backend[reason]) differences.push(`Nuevo en el backend (rejections): ${text}`);
    }
    for (const reason of Object.keys(knownMessages)) {
        if (!reasons.includes(reason)) {
            differences.push(`Ausente en el backend (rejections): ${reason}: ${knownMessages[reason]}`);
        }
    }
    return differences;
}
