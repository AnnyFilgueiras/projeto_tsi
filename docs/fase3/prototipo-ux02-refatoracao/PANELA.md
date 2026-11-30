# Panela: componente compartilhado e animações

A panela laranja aparece em quase todas as telas dos protótipos: grande no onboarding e nos estados vazios/erro, mini no rodapé (Restrições, Culinárias), na Cozinha, no Perfil e na barra do passo a passo. Para não reimplementar a mesma ilustração e as mesmas animações em cada tela, ela vira **um componente só em `shared/ui`**, e as telas apenas dizem **em que estado** a panela está.

> No React Native não há arquivo CSS. O papel do "CSS da panela" é cumprido por uma tabela de estados em TypeScript (o que cada parte faz em cada estado) e por um componente que a executa.

## 1. Onde fica

```
apps/mobile/src/shared/ui/pot/
├── Pot.tsx            # ilustração (react-native-svg) com as partes nomeadas e as animações
├── pot-states.ts      # tipo PotState + tabela "estado → o que cada parte faz"
├── pot-motion.ts      # durações, curvas e distâncias (tokens de movimento da panela)
├── usePotFlow.ts      # encadeamento entre estados (carregando → queimada → troca → carregando)
└── index.ts           # exporta Pot, PotState, usePotFlow, potStateFor
```

Exportado por `shared/ui/index.ts`, como os demais componentes compartilhados. Nenhuma feature desenha a panela por conta própria.

## 2. Partes da ilustração

Cada parte é um `G` do `react-native-svg`, animável sozinha:

| Parte | O que é |
|---|---|
| `body`, `band`, `rim`, `handles` | corpo laranja, faixa amarela, borda e alças em laranja queimado |
| `burn` | gradiente marrom sobre o corpo (base tostada) |
| `lid` | tampa com puxador; gira a partir da borda esquerda quando queima |
| `steam` | fios de vapor, **desenhados depois da tampa** (sobem na frente dela) |
| `smoke` | baforadas escuras que saem da fresta da tampa |
| `flame` | chamas do fogão (só no tamanho grande) |
| `mitt` | luva térmica e braço (só no tamanho grande, no carregamento e na troca) |

## 3. Estados

```ts
export type PotState =
  | 'idle'      // repouso: tampa "respira" 1–2 px
  | 'loading'   // grande: luva levanta a tampa e sai vapor; mini: tampa sobe e desce com vapor
  | 'saving'    // igual a loading no tamanho mini (salvando)
  | 'burnt'     // erro: base escurece, tampa de lado, fumaça, chama baixa
  | 'swap'      // "Tentar novamente": a queimada sai pela direita e entra uma nova pela esquerda
  | 'cooking'   // passo a passo: vapor leve e contínuo
  | 'celebrate' // celebração: tampa pula e sai vapor (o confete é da tela, não da panela)
  | 'gulp';     // recebe algo (bandeira, prato): tampa abre e fecha com um quique, uma vez
```

`pot-states.ts` descreve, para cada estado, o que acontece com cada parte. É a "folha de estilo" da panela:

| Estado | Tampa | Vapor | Fumaça | Base | Chama | Luva |
|---|---|---|---|---|---|---|
| `idle` | sobe 1–2 px, 3,6 s, em loop | — | — | normal | apagada | fora |
| `loading` | sobe 24 px e inclina 3° no ciclo de 3,4 s | 3 fios, escalonados 0,15 s | — | normal | acesa, tremulando | entra, levanta a tampa, sai |
| `saving` | sobe 6 px e inclina 5°, ciclo de 1,4 s | 2 fios | — | normal | — | — |
| `burnt` | gira 9–12° a partir da borda esquerda, com quique | — | baforadas a cada 0,5 s | escurece em ~1 s | 70%, tremulando devagar | fora |
| `swap` | volta ao lugar ao trocar | — | some com a panela velha | volta ao normal ao trocar | apaga | segura a alça e arrasta (só grande) |
| `cooking` | parada | 2–3 fios leves em loop | — | normal | — | — |
| `celebrate` | pula 16 px e balança | sai depois do pulo | — | normal | — | — |
| `gulp` | abre 9 px e inclina 8°, fecha com quique (0,7 s) | — | — | normal | — | — |

Tamanhos: `size="hero"` (onboarding, estados vazios/erro), `size="mini"` (rodapés, notas de erro em cartões, Cozinha) e `size="rider"` (a panelinha sobre a barra do passo a passo).

## 4. Como as telas disparam

As telas não sabem nada de tampa ou fumaça. Elas passam o estado:

```tsx
<Pot state="loading" size="hero" accessibilityLabel="Preparando sua cozinha" />
```

E, para o que vem do servidor, um conversor único evita que cada tela invente o seu mapeamento:

```ts
// pot-states.ts
export function potStateFor(status: 'idle' | 'busy' | 'offline' | 'failed'): PotState {
  if (status === 'busy') return 'loading';
  if (status === 'offline' || status === 'failed') return 'burnt'; // mesma cena para os dois erros
  return 'idle';
}
```

O texto que acompanha (por exemplo "PANELA QUEIMADA") fica numa cópia compartilhada (`shared/ui/pot/copy.ts`), para não divergir entre telas.

## 5. Encadeamento (`usePotFlow`)

Algumas trocas não podem ser instantâneas, e essa regra fica num lugar só:

- **`loading` → `burnt`:** não cortar no meio do gesto. Espera o fim do ciclo atual (luva solta a tampa e sai) e só então queima.
- **`burnt` → "Tentar novamente":** passa por `swap` (1,2 s mini; 2,0 s grande) e depois volta a `loading`.
- **Qualquer troca de estado da tela:** o texto e o botão antigos somem descendo (0,17 s) e os novos sobem em sequência. Isso é da tela (ou de um `StateTransition` compartilhado), não da panela, mas usa o mesmo relógio do `usePotFlow`.

```ts
const pot = usePotFlow(status);     // devolve o PotState atual, já respeitando os encadeamentos
pot.retry();                         // dispara swap → loading
<Pot state={pot.state} size="mini" />
```

## 6. Animações que dependem da tela

Ficam na tela, mas usam a panela como alvo:

- **Bandeira/prato voando para a panela** (Culinárias, Descobrir → Cozinha): a tela mede a "boca" da panela (`Pot` expõe `measureOpening()`), faz o voo e chama `gulp`. Tudo abaixo da borda é recortado, para o objeto sumir exatamente na boca.
- **Panelinha sobre a barra do passo a passo:** a barra anda em 0,5 s (`MOTION_FEEDBACK_MS`) e a panela (`size="rider"`, `state="cooking"`) balança e solta vapor enquanto se move.

## 7. Como implementar

- **Recomendado:** `react-native-svg` (já está no projeto) + `Animated` do próprio React Native, com `Animated.createAnimatedComponent(G)` para animar cada parte. Não exige dependência nova.
- **Se as animações crescerem:** `react-native-reanimated` (roda na thread de UI) ou um arquivo Lottie/Rive com uma máquina de estados de mesmos nomes (`idle`, `loading`, `burnt`…), o que facilita a edição por quem faz o design. Qualquer uma dessas é uma dependência nova e merece um ADR curto.
- **Movimento reduzido:** `Pot` usa o `useReducedMotion()` que já existe em `shared/ui/motion.ts` e mostra uma pose parada por estado: tampa levantada no `loading`, tampa de lado e fumaça parada no `burnt`.
- **Acessibilidade:** a ilustração é decorativa (`accessibilityElementsHidden`) quando a tela já diz o estado em texto. Quando não diz, recebe um `accessibilityLabel`.

## 8. Limites de tempo (decidido na UX-02, #69)

O §1.6 de `ux-onda1a.md` passa a ter três faixas, e `shared/ui/motion.ts` ganha uma constante para cada uma:

| Constante | Valor | Vale para |
|---|---|---|
| `MOTION_DURATION_MS` | 300 | Transições de interface: folhas, abas, botões, barras de progresso |
| `MOTION_FEEDBACK_MS` | 500 | Resposta a um toque: voo do cartão e da bandeira, avanço da barra do passo a passo |
| `MOTION_AMBIENT_MAX_MS` | 5000 | Teto de loops ambientes da panela (respirar, vapor, fumaça da panela queimada, aranha, brilho das medalhas) |

A ilustração da panela não tem teto de duração por animação (o ciclo do carregamento de 3,4 s, a troca de panela de 1,2 a 2,0 s e a base escurecendo continuam valendo), desde que:

- nunca bloqueie toque (a tela responde durante a animação);
- tenha uma pose parada quando o sistema pede "reduzir movimento";
- pare sozinha em até ~5 s quando for ambiente (WCAG 2.2.2). O **carregamento** é a única exceção e pode seguir em loop enquanto durar.

Nos protótipos, os loops ambientes usam número de repetições em vez de `infinite` (por exemplo, `breathe 3.6s ease-in-out 1`).

## 9. Onde cada estado aparece

| Tela | Tamanho | Estados usados |
|---|---|---|
| Onboarding · boas-vindas | hero | `idle`, `loading` (com luva), `burnt`, `swap` |
| Onboarding · restrições e culinárias | mini (rodapé) | `idle`, `saving`, `burnt`, `swap`, `gulp` |
| Descobrir | hero (vazio/erro) | `celebrate`*, `burnt`, `swap` |
| Cozinha | mini (cartão), hero (vazio/erro) | `idle`, `burnt`, `swap` |
| Coleção, Perfil | mini e hero | `idle`, `burnt`, `swap` |
| Receita · passo a passo | rider | `cooking` (+ balanço ao avançar) |
| Celebração | hero | `celebrate` |

\* Em Descobrir, "Rodada concluída" usa a panela tampada fumegando (variação leve de `celebrate`).
