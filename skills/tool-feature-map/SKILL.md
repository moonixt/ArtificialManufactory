---
name: tool-feature-map
description: >-
  Coleta todas as ferramentas (tools) direto do código-fonte de qualquer
  codebase de harness de agentes e gera um feature map sincronizado em tldraw
  (.tldr validado no schema oficial) e Markdown (.md) a partir de uma única
  fonte JSON. Use quando o usuário pedir mapa de tools, documentação de
  ferramentas de um harness ou atualização do .tldr e .md de ferramentas.
---

# Feature Map de Tools de Harness (.tldr + .md)

Gera um mapa completo, sincronizado e verificado de todas as ferramentas (tools) expostas por qualquer codebase de harness de agentes — em **tldraw** (`.tldr`) e **Markdown** (`.md`) a partir de um único arquivo JSON estruturado.

Arquivo auxiliar da skill:
- `scripts/build-map.cjs` — valida paridade 100% contra a lista extraída do código, monta o layout balanceado em frames/cards, valida cada registro no `@tldraw/tlschema`, faz round-trip numa `Store` do `@tldraw/store` e grava `<prefix>.tldr` + `<prefix>.md` sincronizados.

## 1. Coletar as tools direto do código-fonte

Nunca liste tools de memória nem só de docs antigas. Localize o registro autoritativo no repositório alvo:

- **MCP TypeScript / JavaScript:** `rg -n 'tools/list|server\.tool\(|registerTool|export const TOOLS'`
- **MCP / Agent SDK Python:** `rg -n '@mcp\.tool|@tool|FunctionTool|Tool\('`
- **Go / Rust / JSON Schema:** `rg -n 'RegisterTool|AddTool|inputSchema|input_schema'`

Extraia direto do código:
1. A lista exata de nomes de tools para um arquivo temporário (ex.: `/tmp/tool-names.txt`, um nome por linha).
2. O commit atual (`git rev-parse --short HEAD`) e a data UTC (`date -u +%Y-%m-%d`).
3. Para cada ferramenta, leia a definição e o handler no código para registrar fatos verificados:
   - **O que faz (`summary`):** 1 frase direta com limites concretos (máx. itens, MB, timeout, escopo).
   - **Tags (`tags`):** adapte ao harness (ex.: `[leitura]`, `[escrita]`, `[só usuário]`, `[aprovação]`, `[espera ≤Ns]`, `[fila]`, `[rotina]`, `[navegador]`, `[externo]`).
   - **Entradas (`inputs`):** parâmetros obrigatórios e opcionais mais importantes (`— (nenhum)` se não houver).
   - **Efeito (`effect`):** tabela/banco, arquivo em disco, evento de UI, processo externo ou retorno.

## 2. Montar a especificação JSON única

Agrupe todas as ferramentas em categorias coesas de domínio (ex.: Memória, Coordenação/Tarefas, Humano no circuito, Segredos/Cofre, Autogestão/Contas, Organização/UI, Conectores/MCP, Rotinas, Skills, Percepção/Arquivos, Feedback/UX, Navegador).

Salve a especificação em um arquivo temporário (ex.: `/tmp/tools-spec.json`):

```json
{
  "harness": "Meu Harness",
  "title": "Meu Harness — Feature Map de Ferramentas (MCP)",
  "lang": "pt",
  "repo": "org/repo",
  "commit": "a1b2c3d4",
  "date": "2026-12-09",
  "breakdown": "18 core + 6 navegador",
  "legend": [
    { "tag": "[leitura]", "meaning": "somente leitura" },
    { "tag": "[escrita]", "meaning": "altera estado ou grava em disco" },
    { "tag": "[aprovação]", "meaning": "exige confirmação do usuário" }
  ],
  "categories": [
    {
      "name": "Memória",
      "color": "violet",
      "columns": 1,
      "tools": [
        {
          "name": "remember",
          "tags": "[escrita]",
          "summary": "Salva nota persistente entre sessões (até 4.000 chars).",
          "inputs": "content, scope?",
          "effect": "Grava na tabela memories; entra no contexto futuro."
        }
      ]
    }
  ]
}
```

Notas de configuração do JSON:
- `lang`: `"pt"` (padrão) ou `"en"`. Use o idioma pedido pelo usuário.
- `color` (opcional): cores válidas do tldraw — `violet`, `blue`, `orange`, `red`, `light-blue`, `light-violet`, `green`, `yellow`, `light-green`, `grey`, `light-red`, `black`. Se omitir, o script escolhe automaticamente da paleta.
- `columns` (opcional): `1` ou `2`. Categorias com 12 ou mais tools usam `2` colunas automaticamente para evitar colunas altas demais.

## 3. Gerar e validar `.tldr` e `.md`

1. Garanta os pacotes oficiais do tldraw numa pasta temporária (fora do repositório alvo):
   ```bash
   mkdir -p /tmp/tool-feature-map-deps && cd /tmp/tool-feature-map-deps
   [ -d node_modules/@tldraw/tlschema ] || (npm init -y && npm install @tldraw/tlschema @tldraw/store @tldraw/utils)
   ```
2. Rode o script da skill passando `--expected-names` para travar paridade 100% contra o código:
   ```bash
   node <pasta-da-skill>/scripts/build-map.cjs \
     --input /tmp/tools-spec.json \
     --out-prefix /caminho/de/saida/<harness>-ferramentas \
     --expected-names /tmp/tool-names.txt
   ```

O que o `build-map.cjs` garante automaticamente:
- **Paridade obrigatória:** falha se qualquer ferramenta estiver faltando, sobrando ou duplicada em relação a `--expected-names`.
- **Índices oficiais:** usa `getIndexAbove` de `@tldraw/utils` (nunca índices fracionários montados na mão).
- **Layout legível:** cabeçalho (`xl` + subtítulo + legenda), frames coloridos balanceados em até 3 colunas + frames largos (`columns: 2`) ao lado, cards com altura calculada pelo texto (`w: 540`) e `richText` em 4 parágrafos estruturados.
- **Validação de schema + Store:** valida cada registro com `schema.validateRecord(...)`, carrega numa `Store`, serializa e faz round-trip com `checkStore.loadStoreSnapshot(...)`.
- **Markdown sincronizado:** gera `<prefix>.md` a partir do mesmo JSON, com resumo, legenda, tabela de visão geral com links âncora e uma tabela detalhada por categoria (escapando `|`).

## 4. Entrega e honestidade

- Entregue os dois arquivos (`<prefix>.tldr` e `<prefix>.md`) no caminho pedido pelo usuário (e anexe no chat se o ambiente tiver ferramenta de anexo).
- Informe a contagem conferida contra o código (`N/N`), o repositório/commit usado e diga explicitamente se o `.tldr` foi validado só via schema/Store ou também aberto visualmente no tldraw.
