---
name: explain-explanation
description: >-
  Break a technical explanation, doc, .md, PR description or report into
  plain language. It does this for each section: a table of the terms and
  pieces it uses, a table of the external tools with the official docs link,
  one everyday analogy with two scenes, a before/after order table, and the
  mechanism rewritten as a small simplified snippet. Use when the user says
  "explain-explanation", "explica esse doc", "não entendi esses conceitos",
  or asks to break down a document instead of one line of code (for one
  line or snippet, use /break).
disable-model-invocation: true
---

# Explain explanation

Turn a dense document into something the user can follow, section by section. This is /break applied to prose: /break splits one line of code into pieces, and this skill splits a document into the concepts it assumes. Reply in the user's language. When the user writes in Portuguese, use the Portuguese headers below.

## Before writing

1. Read the whole document first. Do not explain a section before you know what the later ones depend on.
2. List every term the document uses without defining it: jargon, metrics, acronyms, symbols, file names, flags. Keep them in order of first appearance.
3. When the document names code (functions, files, PRs) and the repository is at hand, check that each symbol you explain still exists and does what the document says. If it changed, explain the current code and say so in one line.
4. Never add numbers that are not in the document or in a measurement you ran. When you explain a number, say what it measures and which direction is better.

## Answer shape

1. One sentence saying the parts of the answer: vocabulary first, then each section of the document in its own order.
2. **Section 0, base vocabulary.** It covers the terms that several sections share. Then the user can read any section without knowing the jargon.
   - The pieces table `Pedaço` | `O que é`, one row per term, in order of first appearance.
   - The tools table, when the document relies on outside tools.
   - One analogy for the single idea most of the document is about. In a performance doc, this is the one cook in the kitchen (the main thread).
3. **One block per section of the document**, numbered and titled as in the document. In each block, in this order:
   1. The pieces table: `Pedaço` | `O que é`. One row per term, symbol or flag the section uses that section 0 did not cover. Project symbols (`sameMessages`, `LIVE_BLOCKS = 60`) go here, with what they do in one sentence.
   2. The tools table: `Ferramenta` | `De onde vem` | `Papel` | `Documentação`. One row per outside tool (a browser API, a CSS property, a framework hook, a protocol, a library). The role is what that tool does in this section. Project code is never a tool.
   3. The analogy (rules below).
   4. The order table: `Ordem` | `Antes` | `Depois` when the section changes a behavior, or `Ordem` | `O que acontece` when it only describes a flow. Use 3 to 5 rows.
   5. The same logic in separate lines, only when the mechanism is code-shaped (grouping, caching, comparing, deferring). Write a short snippet, label it "simplificada", name each variable, and add a table `Linha` | `O que acontece`.
   6. One line with the measured result from the document, when there is one, in plain words ("a thread principal caiu de 69% para 35%").
4. **Pitfalls and caveats in one line each**, when the document has them: a table `#` | `Em português simples`. Point to the section that already explained it instead of repeating.
5. **Close** with one short paragraph that does two things. Name what the document leaves out, if you know (a later change, a removed feature). Then offer the next step: go deeper into one section with the real code (via /break), or save this explanation as a study `.md`.

Keep each table cell to one short sentence. Skip a part of a block when it adds nothing: a section without outside tools has no tools table. A section without a mechanism has no snippet.

## Analogy

Use one everyday analogy per section, when the mechanism is hard to see in the names: moving cost, waiting, repeating work, sending too much, something left running.

- State the shared fact first: "O fato comum: chegam 60 cartas numa hora."
- Two scenes, before and after, in a table `Cena` | `O que acontece` | `No código`.
- Each scene names the exact symbol or number from the document in the last column.
- Use a different analogy for each section. Pick scenes from daily life (a kitchen, a postman, a moving box, a TV broadcast, a desk with open books). Avoid other software.

Example, grouping stream events every 120 ms:

| Cena | O que acontece | No código |
|---|---|---|
| Carteiro ansioso | Cada carta que chega vira uma viagem: 60 viagens. | Um render por evento |
| Carteiro com sacola | Ele junta as cartas e passa a cada 2 minutos. | `createLiveBuffer` (um render a cada 120 ms) |

## Order table

Write the steps in the order they happen at run time, not the order of the document. When a step disappears in the new version, write `—` or "pula" in `Depois`. The order table shows where the work was removed, so the reader sees why the number fell.

## Documentation links

Link the official page of the symbol, not the site home:

- Web APIs, CSS and HTML: `https://developer.mozilla.org/docs/Web/...`
- JavaScript and TypeScript: `https://developer.mozilla.org/docs/Web/JavaScript/Reference/...`
- React: `https://react.dev/reference/react/...`
- Electron: `https://www.electronjs.org/docs/latest/api/...`
- Node.js: `https://nodejs.org/api/...`
- Chrome DevTools Protocol: `https://chromedevtools.github.io/devtools-protocol/tot/...`
- SQLite: `https://www.sqlite.org/...`
- Protocols and standards: the RFC at `https://datatracker.ietf.org/doc/html/rfcNNNN`
- Python, Go, Rust and the other languages: the same sources as /break.
- Third-party libraries: the library's own docs.

## Example (one block)

Document line: "`createLiveBuffer` (`LIVE_TRACE_MS = 120` ms) aplica rajadas de eventos da trilha em um único `setLiveSteps` preservando ordem."

| Pedaço | O que é |
|---|---|
| `createLiveBuffer` | Junta os eventos que chegam e aplica todos de uma vez |
| `LIVE_TRACE_MS = 120` | De quanto em quanto tempo a entrega acontece |
| `setLiveSteps` | Atualiza o estado do React e dispara um render |
| "preservando ordem" | Os eventos entram na tela na ordem em que chegaram |

| Ferramenta | De onde vem | Papel | Documentação |
|---|---|---|---|
| `setTimeout` | API do navegador | Marca a entrega agrupada a cada 120 ms | [setTimeout](https://developer.mozilla.org/docs/Web/API/Window/setTimeout) |

(analogy table as above)

| Ordem | Antes | Depois |
|---|---|---|
| 1º | O evento chega. | O evento chega e vai para a sacola. |
| 2º | Render imediato. | Espera até 120 ms. |
| 3º | Mais um evento chega e há outro render. | Um render aplica o lote inteiro. |

A mesma lógica, simplificada:

```ts
const pendentes = [];
let agendado = null;

function aoChegarEvento(evento) {
  pendentes.push(evento);
  if (!agendado) agendado = setTimeout(aplicar, 120);
}

function aplicar() {
  const lote = pendentes.splice(0);
  agendado = null;
  setLiveSteps((atual) => juntar(atual, lote));
}
```

| Linha | O que acontece |
|---|---|
| `pendentes.push(evento)` | Guarda o evento, sem render. |
| `if (!agendado) ...` | Só marca uma entrega se não houver uma marcada. |
| `pendentes.splice(0)` | Esvazia a sacola e pega todos os eventos. |
| `setLiveSteps(...)` | Um render para o lote inteiro. |

Resultado no documento: a thread principal caiu de 69% para 35%.
