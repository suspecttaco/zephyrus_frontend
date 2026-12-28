const counted = (count: number, one: string, many: string) => `${String(count)} ${count === 1 ? one : many}`;

export const DELETE_ACCOUNT_TEXTS = {
    title: "Eliminar cuenta",
    back: "Volver al Perfil",
    warning: "Es inmediato y no se puede deshacer. No hay un periodo para arrepentirse.",
    erasedTitle: "Se borra",
    erasedIdentity: (hasPassword: boolean, google: boolean) => {
        const items = ["correo", ...(hasPassword ? ["contraseña"] : []), "preferencias"];
        return google
            ? `Tu nombre, ${items.join(", ")} y el vínculo con Google.`
            : `Tu nombre, ${items.slice(0, -1).join(", ")} y ${items.at(-1) ?? ""}.`;
    },
    erased: [
        "Tus cuentas de efectivo, débito y tarjetas, aunque tengan saldo, con sus movimientos y compras a plazos.",
        "Tus pagos recurrentes y tus contactos.",
        "Tus deudas personales, incluido lo que te falte por cobrar.",
        "Tus notificaciones y tus sesiones en todos los dispositivos.",
        "Los comentarios que enviaste.",
        "Las solicitudes de soporte sobre tu cuenta.",
    ],
    keptTitle: "Se conserva para los demás",
    kept: [
        "Los gastos, liquidaciones, préstamos, deudas, inversiones, presupuestos y listas de tus hogares, con las descripciones y notas que escribiste. Aparecerás como «Usuario eliminado».",
        "Los saldos de las demás personas no cambian.",
        "Un hogar en el que solo estés tú se elimina.",
    ],
    loading: "Revisando tu cuenta…",
    pendingTitle: "Quedará abierto en tus hogares",
    nothingPending: "No tienes nada pendiente en tus hogares.",
    pendingFoot: "Después de borrar tu cuenta ya no podrás cerrarlo tú.",
    owe: (amount: string) => `Debes ${amount}`,
    owed: (amount: string) => `Te deben ${amount}`,
    settlements: (count: number) => counted(count, "liquidación por cerrar", "liquidaciones por cerrar"),
    loans: (count: number) => counted(count, "préstamo activo", "préstamos activos"),
    debts: (count: number) => counted(count, "deuda del hogar abierta", "deudas del hogar abiertas"),
    blockedTitle: "Antes de continuar",
    groupBlocker:
        "Antes de eliminar tu cuenta, nombra a otra persona como administradora de estos hogares. No sirve una cuenta de solo lectura.",
    manageMembers: (group: string) => `Administrar miembros de ${group}`,
    systemBlocker: "Eres el único administrador del sistema de Zaldeo. Nombra a otro antes de eliminar tu cuenta.",
    goToUsers: "Ir a usuarios",
    confirmTitle: "Confirma la eliminación",
    confirmEmail: (email: string) => `Para eliminar tu cuenta, primero confirma tu correo ${email}.`,
    submit: "Eliminar mi cuenta",
    deleting: "Eliminando…",
    dialogTitle: "¿Eliminar tu cuenta?",
    dialogMessage: "Se borrarán tus datos privados y se cerrarán todas tus sesiones. No se puede deshacer.",
    notDeleted: "No se pudo eliminar la cuenta. Inténtalo de nuevo.",
    unknownResult: "No sabemos si tu cuenta se eliminó. Recarga la página: si ya no puedes entrar, se eliminó.",
    farewellTitle: "Tu cuenta se eliminó",
    farewellBody:
        "Borramos tus datos privados y cerramos tus sesiones. Lo que compartiste en hogares queda para los demás como «Usuario eliminado». Puedes registrarte de nuevo con el mismo correo; será una cuenta nueva.",
    farewellHome: "Ir al inicio",
} as const;
