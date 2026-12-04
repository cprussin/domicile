import { describe, expect, it } from "bun:test";

import { cppUses, gnUses } from "./uses-cpp";

/** What `uses` holds, each as `key entry`, in order. */
const shown = (uses: ReturnType<typeof cppUses>) =>
  uses
    .sort((a, b) => a.at - b.at)
    .map((use) => ("entry" in use ? `${use.key} ${use.entry}` : use.key));

describe(cppUses, () => {
  it("reads code that runs early, assembly, macros and functions handed on", () => {
    expect(
      shown(
        cppUses(
          "a.cc",
          [
            "__attribute__((constructor)) static void i(int c, char** v, char** e) {}",
            "int main(int c, char** v, char** e) { return 0; }",
            'void f() { asm volatile("syscall"); }',
            "#define L dlopen",
            "#define CAT(a, b) a##b",
            "auto g = &dlopen;",
            "auto h = getenv;",
            'int o = open("/proc/self/environ\\0", 0);',
          ].join("\n"),
        ),
      ),
    ).toEqual([
      "eval __attribute__((constructor))",
      "env {}",
      'eval asm volatile("syscall")',
      "eval dlopen",
      "eval #define CAT(a, b) a##b",
      "eval &dlopen",
      "env {}",
      "env {}",
    ]);
  });

  it("names each variable read, and {} for one named at run time", () => {
    expect(
      shown(
        cppUses(
          "a.cc",
          `constexpr char kVariable[] = "DOMICILE_X";
void F(const char* name) {
  getenv("HOME");
  std::getenv(kVariable);
  env->GetVar(name, &value);
  // getenv("COMMENTED");
}`,
        ),
      ),
    ).toEqual(["env HOME", "env DOMICILE_X", "env {}"]);
  });

  it("reads each start of a program as {}, and network headers", () => {
    expect(
      shown(
        cppUses(
          "a.cc",
          `#include "net/base/net_errors.h"
#include "base/files/file_path.h"
void F() { base::LaunchProcess(command_line, options); execvp(argv[0], argv); }`,
        ),
      ),
    ).toEqual(["network", "programs {}", "programs {}"]);
  });

  it("reads every variable for environ, and a native library as code", () => {
    expect(
      shown(
        cppUses(
          "a.cc",
          [
            "extern char** environ;",
            'void f() { ReadFile("/proc/self/environ"); }',
            "void g() { dlopen(path, RTLD_NOW); }",
            "void h() { base::LoadNativeLibrary(path, &error); }",
            "struct S { int environ_count; };",
          ].join("\n"),
        ),
      ),
    ).toEqual([
      "env {}",
      "env {}",
      "eval dlopen(path, RTLD_NOW)",
      "eval base::LoadNativeLibrary(path, &error)",
    ]);
  });

  it("reads dlsym, every name of environ and an escaped environ path", () => {
    expect(
      shown(
        cppUses(
          "a.cc",
          [
            'void a() { dlsym(RTLD_DEFAULT, "getenv"); }',
            "void b() { auto e = __environ; }",
            'void c() { open("/proc/self/envi\\162on", 0); }',
          ].join("\n"),
        ),
      ),
    ).toEqual(['eval dlsym(RTLD_DEFAULT, "getenv")', "env {}", "env {}"]);
  });
});

describe(gnUses, () => {
  it("reads a dependency on a network target", () => {
    expect(
      shown(
        gnUses(
          "BUILD.gn",
          'deps = [\n  "//net",\n  # "//services/network/public",\n  "//base",\n]',
        ),
      ),
    ).toEqual(["network"]);
  });
});
