import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseSync } from "vite";

// three itself, plus the packages that pull it in.
const BANNED_PACKAGES = new Set(["three", "postprocessing", "n8ao", "stats-gl"]);
const BANNED_GLOBALS = new Set(["window", "document"]);
const GLOBAL_OBJECTS = new Set(["globalThis", "self"]);
const CODE_FILE = /\.[cm]?[jt]sx?$/;

type Node = { type: string; start: number; [key: string]: unknown };

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";

/**
 * Lists every way the code in `simDir` breaks the rule that sim/ knows nothing about
 * graphics or the page. Relative imports are followed, so reaching three through
 * another folder is caught too.
 */
export function findSimViolations(simDir: string): string[] {
  const violations: string[] = [];
  const queue = readdirSync(simDir, { recursive: true, encoding: "utf8" })
    .filter((name) => CODE_FILE.test(name))
    .map((name) => resolve(simDir, name));
  const seen = new Set(queue);

  for (const file of queue) {
    const code = readFileSync(file, "utf8");
    const report = (node: Node, message: string) => {
      const line = code.slice(0, node.start).split("\n").length;
      const path = relative(dirname(simDir), file).replaceAll("\\", "/");
      violations.push(`${path}:${line} ${message}`);
    };

    const checkImport = (node: Node, source: unknown) => {
      const specifier = literalText(source);
      if (specifier === undefined) {
        report(node, "has an import whose path is not a plain string");
      } else if (specifier.startsWith(".")) {
        const target = resolveRelative(dirname(file), specifier);
        if (target === undefined) {
          report(node, `imports "${specifier}", which cannot be found`);
        } else if (CODE_FILE.test(target) && !seen.has(target)) {
          seen.add(target);
          queue.push(target);
        }
      } else if (BANNED_PACKAGES.has(specifier.split("/")[0] ?? "")) {
        report(node, `imports "${specifier}"`);
      }
    };

    const visit = (node: Node) => {
      switch (node.type) {
        case "ImportDeclaration":
        case "ExportAllDeclaration":
        case "ImportExpression":
        case "TSImportType":
          checkImport(node, node.source);
          break;
        case "ExportNamedDeclaration":
          if (node.source) checkImport(node, node.source);
          break;
        case "TSExternalModuleReference":
          checkImport(node, node.expression);
          break;
        case "CallExpression":
          if (identifierName(node.callee) === "require") {
            checkImport(node, (node.arguments as unknown[])[0]);
          }
          break;
        case "MemberExpression": {
          const name = node.computed ? literalText(node.property) : identifierName(node.property);
          const object = identifierName(unwrap(node.object));
          if (name && BANNED_GLOBALS.has(name) && object && GLOBAL_OBJECTS.has(object)) {
            report(node, `uses ${name}`);
          }
          break;
        }
        case "Identifier":
          if (BANNED_GLOBALS.has(node.name as string)) report(node, `uses ${node.name}`);
          break;
      }

      for (const [key, value] of Object.entries(node)) {
        // `mission.window` and `{ window: 1 }` are plain names, not the browser global.
        if ((key === "property" || key === "key") && !node.computed) continue;
        for (const child of Array.isArray(value) ? value : [value]) {
          if (isNode(child)) visit(child);
        }
      }
    };

    const { program, errors } = parseSync(file, code);
    if (errors.length > 0) throw new Error(`Cannot parse ${file}: ${errors[0]?.message}`);
    visit(program as unknown as Node);
  }
  return violations;
}

function identifierName(value: unknown): string | undefined {
  return isNode(value) && value.type === "Identifier" ? (value.name as string) : undefined;
}

function literalText(value: unknown): string | undefined {
  return isNode(value) && value.type === "Literal" && typeof value.value === "string"
    ? value.value
    : undefined;
}

/** Strips parentheses and casts, as in `(globalThis as any)`. */
function unwrap(value: unknown): unknown {
  while (isNode(value) && isNode(value.expression)) value = value.expression;
  return value;
}

function resolveRelative(from: string, specifier: string): string | undefined {
  const base = join(from, specifier);
  const candidates = [base, `${base}.ts`, base.replace(/\.js$/, ".ts"), join(base, "index.ts")];
  return candidates.find((path) => existsSync(path) && statSync(path).isFile());
}
