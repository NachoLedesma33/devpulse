import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // ADR-001: app → services → core → data. `src/lib` es el core: no mira
    // hacia arriba (app/components) ni conoce el framework (next).
    files: ["src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next",
                "next/*",
                "@/app",
                "@/app/*",
                "@/app/**",
                "@/components",
                "@/components/*",
                "@/components/**",
                "**/app/*",
                "**/app/**",
                "**/components/*",
                "**/components/**",
              ],
              message:
                "Capa core (src/lib) no puede importar app, components ni next. Invierte la dependencia o sube el modulo de capa (ADR-001).",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
    ".tmp/**",
  ]),
]);

export default eslintConfig;
