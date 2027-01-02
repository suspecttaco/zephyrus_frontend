import { readdirSync } from "node:fs";
import eslint from "@eslint/js";
import angular from "angular-eslint";
import eslintConfigPrettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

const features = readdirSync("src/app/features", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const featuresMessage = "core/ y shared/ no dependen de features/; lo común sube a shared/ o core/.";

const layerRules = [
    {
        files: ["src/app/core/**/*.ts", "src/app/shared/**/*.ts"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    patterns: [
                        {
                            group: ["@app/features", "@app/features/**", "**/features", "**/features/**"],
                            message: featuresMessage,
                        },
                    ],
                },
            ],
        },
    },
    ...features.map((feature) => {
        const others = features.filter((other) => other !== feature);
        const message = "Las features no se importan entre sí; lo común sube a shared/ o core/.";
        return {
            files: [`src/app/features/${feature}/**/*.ts`],
            rules: {
                "no-restricted-imports": [
                    "error",
                    {
                        patterns: others.length
                            ? [
                                  {
                                      group: others.flatMap((other) => [
                                          `@app/features/${other}`,
                                          `@app/features/${other}/**`,
                                          `**/features/${other}`,
                                          `**/features/${other}/**`,
                                          `../../${other}`,
                                          `../../${other}/**`,
                                          `../${other}/**`,
                                      ]),
                                      message,
                                  },
                              ]
                            : [],
                    },
                ],
            },
        };
    }),
];

export default tseslint.config(
    {
        ignores: [
            "src/app/core/api/generated/",
            "dist/",
            ".angular/",
            "node_modules/",
            "coverage/",
            "playwright-report/",
            "test-results/",
        ],
    },
    {
        files: ["**/*.ts"],
        extends: [
            eslint.configs.recommended,
            ...tseslint.configs.strictTypeChecked,
            ...tseslint.configs.stylisticTypeChecked,
            ...angular.configs.tsRecommended,
        ],
        processor: angular.processInlineTemplates,
        languageOptions: {
            parserOptions: {
                projectService: {
                    allowDefaultProject: ["playwright.config.ts", "playwright.postgres.config.ts"],
                    defaultProject: "e2e/tsconfig.json",
                },
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            "@angular-eslint/directive-selector": ["error", { type: "attribute", prefix: "zx", style: "camelCase" }],
            "@angular-eslint/component-selector": ["error", { type: "element", prefix: "zx", style: "kebab-case" }],
            "@typescript-eslint/no-extraneous-class": ["error", { allowWithDecorator: true }],
            "@typescript-eslint/no-explicit-any": "error",
            "@typescript-eslint/consistent-type-imports": "error",
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
        },
    },
    {
        files: ["**/*.html"],
        extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    },
    {
        files: ["**/*.js", "**/*.mjs"],
        extends: [eslint.configs.recommended, tseslint.configs.disableTypeChecked],
        languageOptions: { globals: globals.node },
    },
    ...layerRules,
    eslintConfigPrettier,
);
