import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Permission } from "./permissions";
import { isAsked, permissionSchema } from "./permissions";

const RUST = join(
  import.meta.dir,
  "../../../platform/core/protocol/src/permission.rs",
);

test("asks about what the desktop asks about", () => {
  const [, asked] =
    /=> true,(.*?)=> false,/s.exec(readFileSync(RUST, "utf8")) ?? [];
  const names = [...(asked ?? "").matchAll(/Permission::(\w+)/g)].map(
    ([, name]) => (name ?? "").replaceAll(/(?!^)[A-Z]/g, "-$&").toLowerCase(),
  );
  expect(names.length).toBeGreaterThan(0);
  expect(permissionSchema.options.filter(isAsked)).toEqual(
    names.toSorted() as Permission[],
  );
});
