import type { Palette } from "@app/core/theme";

export const PALETTE_TEXTS = {
    menuLabel: "Paleta",
    menuGroup: "Paleta de colores",
    title: "Paleta de colores",
    hint: "Elige la combinación visual que prefieras; funciona en modo claro y oscuro.",
    cardsGroup: "Seleccionar paleta de colores",
} as const;

export const PALETTE_OPTIONS: readonly { key: Palette; name: string; description: string }[] = [
    { key: "bosque", name: "Bosque y Ámbar", description: "Pulso editorial (por defecto)" },
    { key: "marino", name: "Marino y Terracota", description: "Sobrio y financiero" },
    { key: "arcilla", name: "Arcilla y Salvia", description: "Cálido y orgánico" },
    { key: "ciruela", name: "Ciruela y Turquesa", description: "Contemporáneo y nítido" },
];
