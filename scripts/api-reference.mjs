import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { API, SymbolFlags } from "typescript/unstable/sync";
import { SyntaxKind } from "typescript/unstable/ast";

// Read the declarations exposed to an installed consumer, including re-exports and overloads.
const entries = ["../dist/index.d.ts", "../bin/local-practice.d.mts"].map(path => fileURLToPath(new URL(path, import.meta.url)));
const output = new URL("../API.md", import.meta.url);
const api = new API();
try {
  const snapshot = api.updateSnapshot({ openFiles: entries });
  const symbols = entries.flatMap(entry => {
    const project = snapshot.getDefaultProjectForFile(entry);
    const checker = project.checker;
    const root = checker.getSymbolAtLocation(project.program.getSourceFile(entry));
    return checker.getExportsOfModule(root).map(symbol =>
      symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
  });
  const exportedNames = new Set(symbols.map(symbol => symbol.name));
  const sections = [];
  for (const symbol of symbols) {
    const declaration = symbol.declarations[0].resolve();
    const name = symbol.name;
    const lines = [`## ${name}`, "", description(declaration, name), ""];
    if (declaration.kind === SyntaxKind.ClassDeclaration) {
      for (const member of declaration.members) {
        if (member.modifiers?.some(m => m.kind === SyntaxKind.PrivateKeyword)) continue;
        const label = member.name?.getText() ?? "constructor";
        lines.push(`### ${name}.${label}`, "", description(member, `${name}.${label}`), "",
          ...signatureAndFields(member, name, exportedNames));
      }
    } else {
      lines.push(...signatureAndFields(declaration, name, exportedNames));
    }
    sections.push({ name, lines });
  }
  const first = ["PlayerClient", "ProgramTheFlagClient", "StateSnapshot", "UnitInput"];
  const rank = name => first.includes(name) ? first.indexOf(name) : first.length;
  sections.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "en"));
  const markdown = [
    "# Node SDK API reference", "",
    "Use `PlayerClient` to sign in and manage games. Use `ProgramTheFlagClient` to receive snapshots and send commands. Register callbacks before connecting. The server reports rejected HTTP requests through `ApiError`. Inspect its status and code. A socket send queues the command. Use `onAck` for accepted game commands, `onPong` for successful pings and `onError` for server rejections.", "",
    ...sections.map(({ name }) => `- [${name}](#${name.toLowerCase()})`), "",
    ...sections.flatMap(section => section.lines),
  ].join("\n").replaceAll("\r\n", "\n");
  if (process.argv.includes("--check")) {
    if (readFileSync(output, "utf8").replaceAll("\r\n", "\n") !== markdown) throw new Error("Update API.md with npm run docs");
  } else {
    writeFileSync(output, markdown);
  }
} finally {
  api.close();
}

function description(node, name) {
  const comment = node.jsDoc?.at(-1)?.getText();
  if (!comment) throw new Error(`Missing public API documentation for ${name}`);
  return comment.replace(/^\/\*\*\s*|\s*\*\/$/g, "").replace(/\n\s*\* ?/g, "\n").trim();
}

function signatureAndFields(declaration, owner, exportedNames) {
  const fields = [];
  const references = new Set();
  function visit(node, path) {
    if (node.kind === SyntaxKind.PropertySignature) {
      path = [...path, node.name.getText()];
      const field = path.join(".");
      const doc = description(node, `${owner}.${field}`).replaceAll("|", "\\|");
      fields.push(`| \`${field}\` | ${doc} |`);
    }
    if (node.kind === SyntaxKind.Identifier && exportedNames.has(node.text) && node.text !== owner) {
      references.add(node.text);
    }
    node.forEachChild(child => visit(child, path));
  }
  visit(declaration, []);
  const signature = declaration.getText().replace(/\/\*\*[\s\S]*?\*\/\s*/g, "").replace(/[ \t]+$/gm, "");
  const lines = ["```ts", declaration.parent.kind === SyntaxKind.ClassDeclaration
    ? signature.replace(/\n    /g, "\n") : signature, "```", ""];
  if (fields.length) lines.push("| Field | Meaning |", "| --- | --- |", ...fields, "");
  if (references.size) {
    const links = [...references].map(name => `[${name}](#${name.toLowerCase()})`);
    lines.push(links.join(" · "), "");
  }
  return lines;
}
