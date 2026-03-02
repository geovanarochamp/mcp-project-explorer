## MCP Project Explorer

Servidor MCP genérico para explorar código, documentação e regras de qualquer repositório, usando o Model Context Protocol.

### Visão geral

- **Nome do pacote**: `mcp-project-explorer`
- **Linguagem**: TypeScript
- **Entrada principal**: `src/index.ts`
- **Build**: compila para `dist/index.js` com `tsc`
- **Protocolo**: Model Context Protocol (MCP), usando transporte por **stdio**

O objetivo é ter **um único servidor MCP reutilizável** que consegue operar sobre qualquer repositório, apenas mudando qual pasta é tratada como raiz do projeto.

---

### Como o servidor descobre o projeto (multi‑repositório)

O servidor não fixa o caminho do projeto no código. Em vez disso, ele calcula a raiz assim:

- **`PROJECT_ROOT`**
  - Se existir `PROJECT_PATH` no ambiente:
    - `PROJECT_ROOT = process.env.PROJECT_PATH`
  - Caso contrário:
    - `PROJECT_ROOT = process.cwd()` (diretório de trabalho de onde o processo foi iniciado)

- **`PROJECT_NAME`**
  - Se existir `PROJECT_NAME` no ambiente: usa esse valor.
  - Senão: `PROJECT_NAME = basename(PROJECT_ROOT)`.

Com isso:

- O mesmo binário (`dist/index.js`) pode ser usado para **qualquer repositório**.
- Basta rodar o processo:
  - com o **`cwd` apontando** para o repo desejado, ou
  - definindo **`PROJECT_PATH`** para o caminho do repo.

O nome registrado do servidor MCP também é dinâmico: `mcp-${PROJECT_NAME}`.

---

### Arquitetura e dependências

- **`@modelcontextprotocol/sdk`**: SDK para criar servidores MCP, registrar ferramentas e lidar com o protocolo.
- **`node:fs` / `node:path`**: leitura de arquivos e diretórios a partir de `PROJECT_ROOT`.
- **`node:child_process` (`execSync`)**: integração com **ripgrep** (`rg`) para busca de código.
- **`zod`**: definição e validação de schemas de parâmetros das ferramentas MCP.

Pastas ignoradas em listagens/buscas:

- `node_modules`
- `dist`
- `.git`
- `coverage`
- `.cache`
- `.turbo`
- `.angular`

---

### Ferramentas MCP disponíveis

Todas as ferramentas são registradas em `src/index.ts` e operam **sempre relativas ao `PROJECT_ROOT`**.

#### `list_docs`

- **Função**: lista todos os documentos do projeto.
- **Onde procura**:
  - `docs/`
  - `doc/`
  - `documentation/`
- **Extensões**: `.md` e `.mdc`.
- **Saída**: caminhos relativos ao `PROJECT_ROOT`.

#### `read_doc`

- **Função**: lê o conteúdo de um documento específico.
- **Parâmetros**:
  - `filename`: exemplo `simulation-flow.md` ou `docs/simulation-flow.md`.
- **Comportamento**:
  - Se não for caminho absoluto, tenta:
    - `PROJECT_ROOT/filename`
    - `<pasta-de-docs>/filename` (se existir uma pasta de docs).
- **Saída**:
  - Texto com `# <nome do arquivo>` + conteúdo.

#### `list_rules`

- **Função**: lista todas as Cursor Rules (`.mdc`) do projeto.
- **Onde procura**:
  - `.cursor/rules/` (a partir de `PROJECT_ROOT`).
- **Saída**:
  - Caminhos relativos dos arquivos `.mdc`.

#### `read_rule`

- **Função**: lê o conteúdo de uma Cursor Rule específica.
- **Parâmetros**:
  - `name`: exemplo `architecture-ddd` ou `architecture-ddd.mdc`.
- **Comportamento**:
  - Normaliza para `<name>.mdc` se não tiver extensão.
  - Procura nos arquivos `.cursor/rules/**/*.mdc` o que termina com esse nome.
- **Saída**:
  - `# Rule: <nome>` + conteúdo do arquivo.

#### `project_structure`

- **Função**: mostra a árvore de diretórios do projeto (ou de um subdiretório).
- **Parâmetros**:
  - `subpath` (opcional): subdiretório relativo ao `PROJECT_ROOT` (ex.: `src/app/features`).
  - `depth` (opcional, padrão 3): profundidade máxima da árvore.
- **Saída**:
  - Árvore ASCII, por exemplo:

```txt
projeto/
├── src/
│   ├── app/
│   └── lib/
└── docs/
```

#### `read_source`

- **Função**: lê o conteúdo de um arquivo de código ou texto.
- **Parâmetros**:
  - `filepath`: caminho relativo ou absoluto (ex.: `src/app/features/pricing/pricing.module.ts`).
- **Comportamento**:
  - Se for relativo, monta `PROJECT_ROOT/filepath`.
  - Detecta a extensão para escolher a linguagem do bloco de código (apenas para formatação).
- **Saída**:
  - `# <filepath>` + bloco de código com conteúdo do arquivo.

#### `search_code`

- **Função**: busca texto ou regex nos arquivos do projeto usando **ripgrep** (`rg`).
- **Parâmetros**:
  - `query`: texto ou regex.
  - `path_filter` (opcional): subpath onde buscar (ex.: `src/app/features`).
  - `file_type` (opcional): extensão (ex.: `ts`, `html`, `scss`, `md`).
  - `max_results` (opcional, padrão 30): número máximo de matches.
- **Como funciona**:
  - Monta comando `rg` com:
    - globs para ignorar `node_modules`, `dist`, `.git`, `coverage`, `.angular`, etc.
    - limite de resultados.
  - Executa com `execSync` e converte caminhos absolutos em caminhos relativos ao `PROJECT_ROOT`.
- **Saída**:
  - Linhas no formato ripgrep:
    - `caminho:linha:conteúdo`.

#### `list_modules`

- **Função**: lista “módulos/features” do projeto.
- **Comportamento**:
  - Se existir `src/app`, usa essa pasta como raiz.
  - Caso contrário, usa `src/`.
  - Lista diretórios de primeiro nível (ignorando pastas internas padrão como `node_modules`, `dist` etc.).
- **Saída**:
  - Algo como:
    - `- pricing/  [components, services]`.

#### `read_config`

- **Função**: lê arquivos de configuração da raiz do projeto.
- **Parâmetros**:
  - `filename`: ex.: `tsconfig.json`, `angular.json`, `package.json`.
- **Comportamento**:
  - Lê `PROJECT_ROOT/filename`.
- **Saída**:
  - `# <filename>` + conteúdo em bloco de código.

---

### Como buildar e rodar localmente

#### 1. Instalar dependências

```bash
npm install
```

#### 2. Build

```bash
npm run build
```

Isso usa o `tsconfig.json`:

- `rootDir`: `src/`
- `outDir`: `dist/`
- `strict`: `true`

Gerando pelo menos:

- `dist/index.js`
- `dist/index.d.ts`

#### 3. Executar o servidor MCP

Via linha de comando:

```bash
node dist/index.js
```

Na prática, quem normalmente inicia esse processo é um **cliente MCP** (por exemplo, o Cursor) usando transporte **stdio**:

- Comando: `node`
- Args: `["dist/index.js"]`
- Env opcional:
  - `PROJECT_PATH`: raiz do projeto que o servidor deve enxergar.
  - `PROJECT_NAME`: nome amigável do projeto (senão usa o nome da pasta).

---

### Como reutilizar o mesmo build em vários repositórios

Você pode:

1. **Um build por repositório (mais simples)**
   - Copiar/clonar o `mcp-project-explorer` dentro do repo.
   - Rodar `npm install` + `npm run build`.
   - Configurar o MCP do Cursor com `node dist/index.js` usando o `cwd` apontando para o repo.
   - `PROJECT_ROOT` será o próprio repo (via `process.cwd()`).

2. **Um build único, vários repositórios (mais avançado)**
   - Ter uma pasta “infra MCP” com o build, ex.: `/opt/mcp/mcp-project-explorer/dist/index.js`.
   - Em cada repo, configurar o MCP do Cursor com:
     - Comando: `node`
     - Args: `["/opt/mcp/mcp-project-explorer/dist/index.js"]`
     - Env: `PROJECT_PATH` = caminho do repo atual.
   - Assim, **o mesmo binário** atende vários projetos, mudando apenas `PROJECT_PATH`.

---

### Ideia para uso na nuvem (conceitual)

Hoje o servidor usa apenas `StdioServerTransport`, ou seja, funciona como um processo local iniciado pelo cliente (ex.: Cursor).

Para uso na nuvem (acesso via URL), o caminho seria:

- Adicionar um transporte HTTP/SSE ou WebSocket no lugar (ou além) do stdio.
- Subir o servidor em um ambiente cloud (container, VM, Cloud Run etc.).
- Clonar/montar o(s) repositório(s) alvo nesse ambiente.
- Ajustar `PROJECT_PATH` para cada instância/projeto que você quiser expor.
- Configurar o cliente MCP para se conectar à URL HTTP/SSE/WebSocket desse servidor.

Essa parte de transporte de rede ainda não está implementada neste projeto, mas a lógica interna já é baseada em `PROJECT_ROOT`, então a migração é relativamente direta.

---

### Resumo rápido para explicar para o time

- **O que é**: servidor MCP genérico para explorar docs, regras, estrutura e código de um projeto.
- **Como escolhe o projeto**: via `PROJECT_PATH` ou diretório de trabalho do processo.
- **Por que funciona em vários repos**: o binário é único, a raiz (`PROJECT_ROOT`) é configurável em runtime.
- **O que oferece**: ferramentas para listar/ler docs e rules, ver árvore de diretórios, buscar código (ripgrep), ler configs e listar módulos.
- **Onde roda hoje**: processo local via stdio; pode ser estendido para HTTP/SSE/WebSocket para rodar na nuvem.

