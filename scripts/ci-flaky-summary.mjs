import { appendFileSync, readFileSync } from "node:fs";
import { argv, env, stdout } from "node:process";
import { pathToFileURL } from "node:url";

export function findFlaky(report) {
    const found = [];
    const walk = (suite, path) => {
        for (const spec of suite.specs ?? []) {
            for (const test of spec.tests ?? []) {
                const results = test.results ?? [];
                const last = results.at(-1);
                if (results.length > 1 && last?.status === "passed") {
                    found.push({
                        // El informe da la ruta relativa a testDir (e2e).
                        file: spec.file.startsWith("e2e/") ? spec.file : `e2e/${spec.file}`,
                        line: spec.line,
                        title: [...path, spec.title].join(" › "),
                        project: test.projectName,
                        attempts: results.length,
                    });
                }
            }
        }
        for (const child of suite.suites ?? []) {
            walk(child, [...path, child.title]);
        }
    };
    for (const suite of report.suites ?? []) {
        walk(suite, []);
    }
    return found;
}

export function summarize(report) {
    const flaky = findFlaky(report);
    if (flaky.length === 0) {
        return { text: "Sin pruebas intermitentes.\n", annotations: [] };
    }
    const rows = flaky.map((t) => `| ${t.file}:${t.line} | ${t.title} | ${t.project} | ${t.attempts} |`);
    const text = [
        `${flaky.length} prueba(s) pasaron solo tras un reintento:`,
        "",
        "| Archivo | Prueba | Proyecto | Intentos |",
        "| --- | --- | --- | --- |",
        ...rows,
        "",
    ].join("\n");
    const annotations = flaky.map(
        (t) => `::warning file=${t.file},line=${t.line}::${t.title} (${t.project}) pasó solo tras un reintento`,
    );
    return { text, annotations };
}

function main() {
    const path = argv[2] ?? "ci-report/results.json";
    let report;
    try {
        report = JSON.parse(readFileSync(path, "utf8"));
    } catch {
        report = null;
    }
    const { text, annotations } = report ? summarize(report) : { text: "Sin informe de pruebas.\n", annotations: [] };
    if (env["GITHUB_STEP_SUMMARY"]) {
        appendFileSync(env["GITHUB_STEP_SUMMARY"], `${text}\n`);
    }
    stdout.write(`${text}${annotations.map((a) => `${a}\n`).join("")}`);
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
    main();
}
