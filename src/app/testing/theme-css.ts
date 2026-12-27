// Lee los colores del CSS que se entrega (theme.css y public/themes.css) sin depender del navegador.
export type CssBlocks = Map<string, Record<string, string>>;

export function parseBlocks(css: string): CssBlocks {
    const blocks: CssBlocks = new Map();
    for (const match of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^(:root[^{]*?)\s*\{([^}]*)\}/gm)) {
        const selector = match[1];
        const declarations = [...match[2].matchAll(/(--zx-[a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/g)];
        const values = Object.fromEntries(declarations.map((found) => [found[1], found[2]]));
        blocks.set(selector, { ...blocks.get(selector), ...values });
    }
    return blocks;
}

export function selectorsFor(palette: string, theme: "light" | "dark"): string[] {
    const dark = theme === "dark";
    const variant = palette === "bosque" ? "" : `:root[data-palette="${palette}"]`;
    // De menor a mayor especificidad; a igual especificidad, en el orden de themes.css.
    return [
        ":root",
        ...(dark ? [':root[data-theme="dark"]'] : []),
        ...(variant ? [variant] : []),
        ...(variant && dark ? [`${variant}[data-theme="dark"]`] : []),
    ];
}

export function resolveTokens(blocks: CssBlocks, palette: string, theme: "light" | "dark"): Record<string, string> {
    return Object.assign({}, ...selectorsFor(palette, theme).map((selector) => blocks.get(selector))) as Record<
        string,
        string
    >;
}
