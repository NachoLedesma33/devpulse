// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";

import { releaseLock, tryLock } from "../../scripts/lock";

const SLOT = "2030-01-01T00:00:00.000Z";

afterEach(() => {
  releaseLock(SLOT);
});

describe("lock de colección por slot (F8-02)", () => {
  it("una sola invocación adquiere el lock; la segunda sale bloqueada", () => {
    expect(tryLock(SLOT)).toBe(true);
    expect(tryLock(SLOT)).toBe(false);
  });

  it("tras liberar, el slot se puede adquirir de nuevo", () => {
    expect(tryLock(SLOT)).toBe(true);
    releaseLock(SLOT);
    expect(tryLock(SLOT)).toBe(true);
  });

  it("slots distintos no se bloquean entre sí", () => {
    const other = "2030-01-01T00:30:00.000Z";
    try {
      expect(tryLock(SLOT)).toBe(true);
      expect(tryLock(other)).toBe(true);
    } finally {
      releaseLock(other);
    }
  });
});
