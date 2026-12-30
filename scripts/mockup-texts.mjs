#!/usr/bin/env node
// Lista las cadenas visibles y accesibles de un mockup de Stitch para cotejarlas con la app.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const ATTRIBUTES = ["aria-label", "placeholder", "title", "alt"];
const RESPONSIVE =
    /^(?:hidden|(?:max-)?(?:sm|md|lg|xl):(?:hidden|block|inline|inline-block|flex|inline-flex|grid|contents))$/;

const squash = (text) => text.replace(/\s+/g, " ").trim();

// Las clases que muestran u ocultan según el ancho, de la propia etiqueta o de un antecesor.
function variantOf(element) {
    const found = [];
    for (let node = element; node; node = node.parentElement) {
        const classes = (node.getAttribute("class") ?? "").split(/\s+/).filter((name) => RESPONSIVE.test(name));
        if (classes.length > 0) {
            found.unshift(classes.join(" "));
        }
    }
    return found.join(" / ");
}

export function mockupStrings(html) {
    const { document, NodeFilter } = new JSDOM(html).window;
    const entries = [];
    const add = (kind, text, element) => {
        if (text !== "") {
            entries.push({ kind, text, variant: element ? variantOf(element) : "" });
        }
    };
    add("titulo", squash(document.title), null);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement;
        if (element === null || element.closest("script, style")) {
            continue;
        }
        const kind = element.classList.contains("material-symbols-outlined") ? "icono" : "texto";
        add(kind, squash(node.textContent ?? ""), element);
    }
    for (const element of document.body.querySelectorAll(ATTRIBUTES.map((name) => `[${name}]`).join(","))) {
        for (const name of ATTRIBUTES) {
            add(name, squash(element.getAttribute(name) ?? ""), element);
        }
    }
    return entries;
}

// Cadenas del mockup que no aparecen en ninguna línea de la app; los iconos no cuentan como texto.
export function missingStrings(entries, appText) {
    const haystack = squash(appText).toLocaleLowerCase("es-MX");
    return entries.filter(
        (entry) => entry.kind !== "icono" && !haystack.includes(entry.text.toLocaleLowerCase("es-MX")),
    );
}

const line = ({ kind, text, variant }) => [kind, text, ...(variant === "" ? [] : [`[${variant}]`])].join("\t");

function main([source, flag, appFile]) {
    if (source === undefined || (flag !== undefined && (flag !== "--app" || appFile === undefined))) {
        console.error("Uso: node scripts/mockup-texts.mjs <carpeta del mockup | code.html> [--app <textos de la app>]");
        return 1;
    }
    const file = existsSync(source) && statSync(source).isDirectory() ? join(source, "code.html") : source;
    const entries = mockupStrings(readFileSync(file, "utf8"));
    const shown = appFile === undefined ? entries : missingStrings(entries, readFileSync(appFile, "utf8"));
    console.log(shown.map(line).join("\n"));
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = main(process.argv.slice(2));
}
