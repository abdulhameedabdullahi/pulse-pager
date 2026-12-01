/**
 * Source scanner used by the domain purity test (P8).
 * Removed text is replaced with a space (newlines are kept) so that
 * words on either side of it never join together.
 */

const FORBIDDEN: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "Date.now", pattern: /(?<![\w$])Date\s*\.\s*now(?![\w$])/ },
  { name: "new Date(", pattern: /(?<![\w$])new\s+Date\s*\(/ },
  { name: "Math.random", pattern: /(?<![\w$])Math\s*\.\s*random(?![\w$])/ },
  { name: "window", pattern: /(?<![\w$])window(?![\w$])/ },
  { name: "document", pattern: /(?<![\w$])document(?![\w$])/ },
  { name: "indexedDB", pattern: /(?<![\w$])indexedDB(?![\w$])/ },
  { name: "localStorage", pattern: /(?<![\w$])localStorage(?![\w$])/ },
  { name: "setTimeout", pattern: /(?<![\w$])setTimeout(?![\w$])/ },
  { name: "setInterval", pattern: /(?<![\w$])setInterval(?![\w$])/ },
];

/**
 * Removes comments (`//`, `/* *\/`), string literals ('…', "…") and the text
 * parts of template literals. `${…}` expressions inside templates are kept.
 */
export function stripCommentsAndStrings(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;
  // One entry per open `${`: the brace depth inside that expression.
  const templateStack: number[] = [];

  const blank = (text: string): string => text.replace(/[^\n]/g, " ");

  // Scans template text from index i until the closing backtick or `${`.
  const scanTemplateText = (): void => {
    while (i < n) {
      const c = source[i];
      if (c === "\\") {
        out += blank(source.slice(i, i + 2));
        i += 2;
      } else if (c === "`") {
        out += " ";
        i++;
        return;
      } else if (c === "$" && source[i + 1] === "{") {
        out += "  ";
        i += 2;
        templateStack.push(0);
        return;
      } else {
        out += c === "\n" ? "\n" : " ";
        i++;
      }
    }
  };

  while (i < n) {
    const c = source[i];
    const next = source[i + 1];

    if (c === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      const stop = end === -1 ? n : end;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && source[j] !== c && source[j] !== "\n") {
        j += source[j] === "\\" ? 2 : 1;
      }
      const stop = Math.min(j + 1, n);
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (c === "`") {
      out += " ";
      i++;
      scanTemplateText();
    } else if (c === "{" && templateStack.length > 0) {
      templateStack[templateStack.length - 1] =
        (templateStack[templateStack.length - 1] ?? 0) + 1;
      out += c;
      i++;
    } else if (c === "}" && templateStack.length > 0) {
      if (templateStack[templateStack.length - 1] === 0) {
        templateStack.pop();
        out += " ";
        i++;
        scanTemplateText();
      } else {
        templateStack[templateStack.length - 1] =
          (templateStack[templateStack.length - 1] ?? 0) - 1;
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Returns the names of forbidden references found in the code part of `source`. */
export function findForbiddenReferences(source: string): string[] {
  const code = stripCommentsAndStrings(source);
  return FORBIDDEN.filter(({ pattern }) => pattern.test(code)).map(
    ({ name }) => name,
  );
}
