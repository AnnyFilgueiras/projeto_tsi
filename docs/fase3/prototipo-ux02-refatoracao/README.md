# Panelada — protótipos da refatoração de UI (UX-02, #69; UX-03, #120)

Protótipos interativos em HTML. Abra cada arquivo no navegador: o celular à esquerda é clicável e o painel à direita traz o seletor de estados, a especificação das animações e "O que muda em relação à tela atual".

| Arquivo | Tela | Código atual relacionado |
|---|---|---|
| 01-tela-inicial.html | Onboarding · passo 1 (boas-vindas) | `features/profile/ui/onboarding/WelcomeStep.tsx` |
| 02-restricoes.html | Onboarding · passo 2 (alergias e intolerâncias) | `RestrictionsStep.tsx`, `components/AllergenPicker.tsx`, `ConsentCard.tsx` |
| 03-culinarias.html | Onboarding · passo 3 (culinárias) | `PreferencesStep.tsx` |
| 04-descobrir.html | Aba Descobrir | `features/suggestions/ui/DiscoverScreen.tsx`, `SuggestionCard.tsx` |
| 05-cozinha.html | Aba Cozinha, com o Plano da semana | `features/recipe/ui/kitchen/*`; dados do plano em `features/routine/domain/*` |
| 06-colecao.html | Aba Coleção | `features/progress/ui/collection/*` |
| 07-perfil.html | Aba Perfil | `features/profile/ui/ProfileScreen.tsx`, folhas de adicionar/remover |
| 08-receita.html | Receita → Avaliação → Celebração | `features/recipe/ui/RecipeScreen.tsx`, `progress/ui/rating/*`, `progress/ui/celebration/*` |
| 09-lembretes.html | Lembretes (aberta pela linha do Perfil) e textos das notificações | `features/reminders/ui/RemindersScreen.tsx` e `features/reminders/domain/reminder-scheduler.ts` |

## Identidade visual

- Paleta: verde `#19532B` (primária), lima `#9ABC04`, creme `#F3E8CC` (fundo), amarelo `#FFCA26`, laranja `#FB6015`, vermelho `#D42518` (só em erro). Tons de apoio estão nos tokens `:root` de cada arquivo.
- Tipografia sugerida: Nunito, com a escala de `shared/theme`.
- Cantos de 14 px em cartões e botões; botões sem sombra; contornos finos (1–1,5 px).
- Mascote: a panela laranja. Carregando = tampa levantando e vapor; erro = panela queimada (base escura, tampa de lado, fumaça); "Tentar novamente" = a panela queimada sai e entra uma nova.
- A panela é um componente compartilhado: veja `PANELA.md` (estados, animações, onde fica em `shared/ui` e como as telas a disparam).
- Ações principais no rodapé, na zona do polegar.

A especificação do Plano da semana e dos Lembretes (anatomia, estados, fluxos e textos das notificações) está em `docs/fase3/ux-onda1b.md`. A revisão de acessibilidade está em `ACESSIBILIDADE.md`.

Textos marcados como "sugestão" nos painéis não existem no app; textos de alérgenos seguem o fixo de `shared/ui/allergen/copy.ts` (A06).

## Notas para a implementação

### Ícones dos alérgenos (telas de Restrições e Perfil)

- **Hoje:** o sistema não tem ícones nem logos de alérgenos. A API, o contrato e o pacote `@panelada/allergen-rules` conhecem só os 19 códigos (18 da ANVISA, RDC 727/2022 Anexo III, mais `lactose`). Os rótulos e os grupos de exibição já ficam só no app, em `shared/ui/allergen/labels.ts`.
- **Decisão:** os ícones ficam exclusivos do app (front), sem campo novo na API nem no banco. A lista é praticamente legislativa e quase não muda, então não vale servi-los do backend.
- **Onde:** ao lado dos rótulos, num mapa do grupo de exibição para o ícone (por exemplo `ALLERGEN_GROUP_ICONS` em `shared/ui/allergen/`), com os SVGs em `shared/ui/icons`. Um ícone por grupo (7), não por código (19).
- **Se a lista mudar:** um alérgeno novo entra no grupo "Outros" e herda o ícone desse grupo até ganhar um próprio, então a tela nunca fica sem ícone.
- **Reuso:** o mesmo mapa serve para o passo 2 do onboarding, a folha "Adicionar restrição" e os chips do Perfil.

### Imagens dos pratos

Todos os pratos desenhados nos protótipos (o prato visto de cima, com cores diferentes) são **marcadores de lugar**. No app, **toda imagem de prato é uma foto real enviada ao sistema** (ADR-012: WebP baixado e exibido por `DishThumb`, com o armazenamento de fotos da API). A ilustração só serve para mostrar onde e em que tamanho a foto entra.

| Tela | Onde a foto aparece | Formato no protótipo |
|---|---|---|
| Descobrir | topo do cartão da sugestão | ocupa a largura do cartão; a altura se ajusta ao espaço livre (recorte `cover`) |
| Cozinha | miniatura em “Em preparo” e “Candidatas” | 72 × 72 px, cantos de 10 px |
| Coleção · Culinárias | grade de pratos de cada culinária e trilhas de evolução | quadrada, até 76 px (68 px nas trilhas) |
| Coleção · Histórico | miniatura de cada preparo | 52 × 52 px |
| Receita | topo da receita (some no passo a passo) | largura total × 170 px |
| Celebração | trilha da evolução desbloqueada | 52 × 52 px |

Regras para a implementação:

- **Sem foto ou sem internet:** continua valendo o marcador vetorial de hoje do `DishThumb`. Ele deve usar as cores da paleta nova (creme, com a panela ou um prato em laranja) em vez do verde atual.
- **Nada importante sobre a foto:** o selo de alérgenos, o tempo e a dificuldade ficam **abaixo** da foto, como já pede a regra de hoje, porque a legibilidade não pode depender do contraste da imagem. O que fica sobre a foto (o carimbo “QUERO!”/“AGORA NÃO” e a fonte “Receita adaptada de…”) tem fundo creme próprio.
- **Recorte:** as fotos são cortadas para preencher o espaço (`cover`), centralizadas, sem distorcer. Fotos verticais e horizontais precisam funcionar nos dois casos.
- **Prato misterioso:** evolução ainda não revelada nunca mostra a foto, só o “?”, como o nome (#86). A foto aparece junto com o nome, no giro da celebração.
- **Pratos pendentes:** na Coleção, a foto de um prato ainda não preparado aparece em cores normais, sem cinza nem esmaecido, para não mudar a percepção do prato. O que indica "pendente" é só o contorno tracejado, a falta de estrelas e o nome em cinza.
