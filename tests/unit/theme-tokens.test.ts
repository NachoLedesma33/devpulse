// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SCAN_DIRS = ["src/app", "src/components"];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (full.endsWith(".tsx")) out.push(full);
  }
  return out;
}

// Literales de color prohibidos en componentes: los colores viven en globals.css.
const LITERAL_COLOR = [/#[0-9a-fA-F]{3,8}\b/, /\b(?:rgb|rgba|hsl|hsla)\(/, /\boklch\(\s*[\d.]/];

describe("tokens de tema (F4-01)", () => {
  it("ningún componente usa colores literales", () => {
    const files = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d)));
    expect(files.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      for (const re of LITERAL_COLOR) {
        if (re.test(content)) offenders.push(`${file} :: ${re}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("globals.css define las 5 paletas y los tokens base", () => {
    const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
    for (const id of ["oceano", "bosque", "violeta", "ambar"]) {
      expect(css).toContain(`[data-theme="${id}"]`);
      expect(css).toContain(`.dark[data-theme="${id}"]`);
    }
    expect(css).toContain("prefers-reduced-motion");
  });
});
