import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { z } from "zod";

const PROJECT_ROOT = process.env.PROJECT_PATH ?? process.cwd();
const PROJECT_NAME = process.env.PROJECT_NAME ?? path.basename(PROJECT_ROOT);

const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  "coverage",
  ".cache",
  ".turbo",
  ".angular",
]);

function safeReadFile(filePath: string): string {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch {
    return `[Erro ao ler arquivo: ${filePath}]`;
  }
}

function listFilesRecursive(
  dir: string,
  extensions?: string[],
  maxDepth = 10,
  currentDepth = 0,
): string[] {
  if (currentDepth >= maxDepth || !fs.existsSync(dir)) return [];

  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(
        ...listFilesRecursive(fullPath, extensions, maxDepth, currentDepth + 1),
      );
    } else if (
      !extensions ||
      extensions.some((ext) => entry.name.endsWith(ext))
    ) {
      results.push(fullPath);
    }
  }

  return results;
}

function getDirectoryTree(
  dir: string,
  prefix = "",
  maxDepth = 3,
  currentDepth = 0,
): string {
  if (currentDepth >= maxDepth || !fs.existsSync(dir)) return "";

  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  let tree = "";
  const filtered = entries.filter((e) => !IGNORED_DIRS.has(e.name));

  for (let i = 0; i < filtered.length; i++) {
    const entry = filtered[i];
    const isLast = i === filtered.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const childPrefix = isLast ? "    " : "│   ";

    tree += `${prefix}${connector}${entry.name}${entry.isDirectory() ? "/" : ""}\n`;

    if (entry.isDirectory()) {
      tree += getDirectoryTree(
        path.join(dir, entry.name),
        prefix + childPrefix,
        maxDepth,
        currentDepth + 1,
      );
    }
  }

  return tree;
}

function findDocsDir(): string | null {
  const candidates = [
    path.join(PROJECT_ROOT, "docs"),
    path.join(PROJECT_ROOT, "doc"),
    path.join(PROJECT_ROOT, "documentation"),
  ];
  return candidates.find((d) => fs.existsSync(d)) ?? null;
}

function findRuleFiles(): string[] {
  const rulesRoot = path.join(PROJECT_ROOT, ".cursor", "rules");
  if (!fs.existsSync(rulesRoot)) return [];
  return listFilesRecursive(rulesRoot, [".mdc"]);
}

const server = new McpServer({
  name: `mcp-${PROJECT_NAME}`,
  version: "1.0.0",
});

server.tool(
  "list_docs",
  `Lista todos os documentos disponíveis do projeto ${PROJECT_NAME}`,
  {},
  async () => {
    const docsDir = findDocsDir();
    if (!docsDir) {
      return {
        content: [
          { type: "text", text: "Nenhuma pasta de documentação encontrada." },
        ],
      };
    }

    const files = listFilesRecursive(docsDir, [".md", ".mdc"]);
    const relative = files.map((f) => path.relative(PROJECT_ROOT, f));
    return {
      content: [
        {
          type: "text",
          text: `Documentos do ${PROJECT_NAME} (${relative.length}):\n\n${relative.join("\n")}`,
        },
      ],
    };
  },
);

server.tool(
  "read_doc",
  "Lê o conteúdo de um documento específico da pasta docs/",
  {
    filename: z
      .string()
      .describe(
        "Nome do arquivo (ex: 'simulation-flow.md' ou 'docs/simulation-flow.md')",
      ),
  },
  async ({ filename }) => {
    const docsDir = findDocsDir();
    let filePath = filename;

    if (!path.isAbsolute(filePath)) {
      filePath = path.join(PROJECT_ROOT, filePath);
      if (!fs.existsSync(filePath) && docsDir) {
        filePath = path.join(docsDir, filename);
      }
    }

    if (!fs.existsSync(filePath)) {
      return {
        content: [
          { type: "text", text: `Arquivo não encontrado: ${filename}` },
        ],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `# ${path.basename(filePath)}\n\n${safeReadFile(filePath)}`,
        },
      ],
    };
  },
);

server.tool(
  "list_rules",
  `Lista todas as cursor rules (.mdc) do projeto ${PROJECT_NAME}`,
  {},
  async () => {
    const files = findRuleFiles();
    if (files.length === 0) {
      return {
        content: [{ type: "text", text: "Nenhuma cursor rule encontrada." }],
      };
    }

    const relative = files.map((f) => path.relative(PROJECT_ROOT, f));
    return {
      content: [
        {
          type: "text",
          text: `Cursor Rules do ${PROJECT_NAME} (${relative.length}):\n\n${relative.join("\n")}`,
        },
      ],
    };
  },
);

server.tool(
  "read_rule",
  "Lê o conteúdo de uma cursor rule específica do projeto",
  {
    name: z
      .string()
      .describe(
        "Nome da rule (ex: 'architecture-ddd' ou 'architecture-ddd.mdc')",
      ),
  },
  async ({ name }) => {
    const normalized = name.endsWith(".mdc") ? name : `${name}.mdc`;
    const allRules = findRuleFiles();
    const match = allRules.find((f) => f.endsWith(normalized));

    if (!match) {
      return {
        content: [{ type: "text", text: `Rule não encontrada: ${normalized}` }],
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `# Rule: ${normalized}\n\n${safeReadFile(match)}`,
        },
      ],
    };
  },
);

server.tool(
  "project_structure",
  "Mostra a estrutura de diretórios do projeto ou de um subdiretório",
  {
    subpath: z
      .string()
      .optional()
      .describe("Subdiretório (ex: 'src/app/features'). Vazio = raiz"),
    depth: z
      .number()
      .optional()
      .default(3)
      .describe("Profundidade máxima (padrão: 3)"),
  },
  async ({ subpath, depth }) => {
    const targetDir = subpath ? path.join(PROJECT_ROOT, subpath) : PROJECT_ROOT;

    if (!fs.existsSync(targetDir)) {
      return {
        content: [
          { type: "text", text: `Diretório não encontrado: ${subpath}` },
        ],
      };
    }

    const tree = getDirectoryTree(targetDir, "", depth ?? 3);
    const label = subpath ?? PROJECT_NAME;
    return { content: [{ type: "text", text: `${label}/\n${tree}` }] };
  },
);

server.tool(
  "read_source",
  "Lê o conteúdo de um arquivo do projeto",
  {
    filepath: z
      .string()
      .describe(
        "Caminho relativo do arquivo (ex: 'src/app/features/pricing/pricing.module.ts')",
      ),
  },
  async ({ filepath }) => {
    const fullPath = path.isAbsolute(filepath)
      ? filepath
      : path.join(PROJECT_ROOT, filepath);

    if (!fs.existsSync(fullPath)) {
      return {
        content: [
          { type: "text", text: `Arquivo não encontrado: ${filepath}` },
        ],
      };
    }

    const ext = path.extname(fullPath).slice(1);
    const lang = ext || "text";
    return {
      content: [
        {
          type: "text",
          text: `# ${filepath}\n\n\`\`\`${lang}\n${safeReadFile(fullPath)}\n\`\`\``,
        },
      ],
    };
  },
);

server.tool(
  "search_code",
  "Busca por texto/padrão nos arquivos do projeto usando ripgrep",
  {
    query: z.string().describe("Texto ou regex para buscar"),
    path_filter: z
      .string()
      .optional()
      .describe("Filtro de caminho (ex: 'src/app/features')"),
    file_type: z
      .string()
      .optional()
      .describe("Extensão (ex: 'ts', 'html', 'scss', 'md')"),
    max_results: z
      .number()
      .optional()
      .default(30)
      .describe("Máximo de resultados (padrão: 30)"),
  },
  async ({ query, path_filter, file_type, max_results }) => {
    const searchDir = path_filter
      ? path.join(PROJECT_ROOT, path_filter)
      : PROJECT_ROOT;

    let cmd = `rg --no-heading --line-number --max-count ${max_results ?? 30}`;
    cmd += ` --glob '!node_modules' --glob '!dist' --glob '!.git' --glob '!coverage' --glob '!.angular'`;
    if (file_type) cmd += ` --glob '*.${file_type}'`;
    cmd += ` "${query.replace(/"/g, '\\"')}" "${searchDir}"`;

    try {
      const output = execSync(cmd, {
        encoding: "utf-8",
        maxBuffer: 1024 * 1024,
        timeout: 15000,
      });
      const lines = output.trim().split("\n");
      const relativized = lines.map((line) =>
        line.replace(PROJECT_ROOT + "/", ""),
      );
      return {
        content: [
          {
            type: "text",
            text: `Resultados para "${query}" (${relativized.length} matches):\n\n${relativized.join("\n")}`,
          },
        ],
      };
    } catch (err: unknown) {
      const error = err as { status?: number };
      if (error.status === 1) {
        return {
          content: [
            {
              type: "text",
              text: `Nenhum resultado encontrado para "${query}"`,
            },
          ],
        };
      }
      return {
        content: [{ type: "text", text: `Erro na busca: ${String(err)}` }],
      };
    }
  },
);

server.tool(
  "list_modules",
  `Lista os módulos/features do ${PROJECT_NAME} (diretórios dentro de src/)`,
  {},
  async () => {
    const srcDir = path.join(PROJECT_ROOT, "src");
    if (!fs.existsSync(srcDir)) {
      return {
        content: [{ type: "text", text: "Diretório src/ não encontrado" }],
      };
    }

    const appDir = path.join(srcDir, "app");
    const scanDir = fs.existsSync(appDir) ? appDir : srcDir;

    const entries = fs.readdirSync(scanDir, { withFileTypes: true });
    const modules = entries.filter(
      (e) => e.isDirectory() && !IGNORED_DIRS.has(e.name),
    );

    const details = modules.map((m) => {
      const modulePath = path.join(scanDir, m.name);
      const subdirs = fs
        .readdirSync(modulePath, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name);
      const subLabel =
        subdirs.length > 0 ? subdirs.join(", ") : "(sem subdiretórios)";
      return `- ${m.name}/  [${subLabel}]`;
    });

    return {
      content: [
        {
          type: "text",
          text: `Módulos do ${PROJECT_NAME} (${modules.length}):\n\n${details.join("\n")}`,
        },
      ],
    };
  },
);

server.tool(
  "read_config",
  "Lê arquivos de configuração do projeto (tsconfig, angular.json, package.json, etc.)",
  {
    filename: z
      .string()
      .describe(
        "Nome do arquivo de config (ex: 'tsconfig.json', 'angular.json', 'package.json')",
      ),
  },
  async ({ filename }) => {
    const filePath = path.join(PROJECT_ROOT, filename);

    if (!fs.existsSync(filePath)) {
      return {
        content: [{ type: "text", text: `Config não encontrada: ${filename}` }],
      };
    }

    const ext = path.extname(filePath).slice(1) || "text";
    return {
      content: [
        {
          type: "text",
          text: `# ${filename}\n\n\`\`\`${ext}\n${safeReadFile(filePath)}\n\`\`\``,
        },
      ],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
