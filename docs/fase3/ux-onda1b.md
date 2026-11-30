# UX da Onda 1B — Plano da semana, Lembretes e notificações (`UX-03`)

> **Issue:** `UX-03` (#120), sub-issue de `MVP-05` (#46).
> **Protótipos:** [`prototipo-ux02-refatoracao/05-cozinha.html`](./prototipo-ux02-refatoracao/05-cozinha.html) (seletor "Plano da semana" no painel) e [`prototipo-ux02-refatoracao/09-lembretes.html`](./prototipo-ux02-refatoracao/09-lembretes.html). A entrada dos Lembretes está em [`07-perfil.html`](./prototipo-ux02-refatoracao/07-perfil.html).
> **Consumidores:** `MVP-05F` (#126, seção Plano da semana) e `MVP-05G` (#127, tela Lembretes).
> **Rastreabilidade:** `US06`, `US08`; `RN12`, `RN13`; `RNF07`, `RNF09`; `A05`, `A07`; `ADR-008`, `ADR-009`, `ADR-015`, `ADR-016`.

Este documento herda, sem repetir, as decisões transversais de [`ux-onda1a.md`](./ux-onda1a.md) §1 (tokens, tom *White Hat*, estados e offline, acessibilidade e os limites de tempo do §1.6) e a revisão de acessibilidade em [`prototipo-ux02-refatoracao/ACESSIBILIDADE.md`](./prototipo-ux02-refatoracao/ACESSIBILIDADE.md).

**Quem vence numa divergência:** este documento vence em comportamento, estados e microcopy; o protótipo HTML vence em layout e hierarquia visual. Os protótipos HTML substituem as molduras do Figma previstas na #120.

**Data fixa dos protótipos:** hoje é segunda-feira, 30/11/2026.

---

## 1. Plano da semana (aba Cozinha)

### 1.1 Lugar

Uma faixa entre o título "Cozinha" e o seletor `Em preparo | Candidatas`, com 12 px acima e abaixo. O seletor e as duas abas não mudam. A faixa ocupa o bloco "Em breve" reservado em `ux-onda1a.md` §6, item 4.

### 1.2 Anatomia

- **Faixa:** 88 px de altura, de borda a borda (o conteúdo começa alinhado aos 20 px da tela). Rola na horizontal com encaixe por dia. Em 360 dp cabem cerca de 5 dias, e o 6º aparece cortado, como dica de que há mais.
- **Período mostrado:** começa no que vier por último entre **hoje** e o **início do plano** e vai até o fim do plano (no máximo 14 dias, numa quinzena). Dias que já passaram não aparecem.
- **Dia (58 × 84 px):** rótulo em cima (14 px), número embaixo (20 px) e uma linha de miniaturas dos pratos (22 px, sobrepostas).
  - Rótulos: "Hoje", "Amanhã" e depois o dia da semana abreviado ("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"). O número aparece sempre, porque numa quinzena o mesmo dia da semana se repete.
  - Até 3 miniaturas; com mais, 2 miniaturas e "+N".
  - Dia sem prato: círculo tracejado (`#8C8370`).
  - Prato cozinhado (`completed`): círculo verde com visto.
- **Hoje:** fundo verde, número creme e rótulo lima suave. Fica **sempre** destacado, com ou sem lembretes e com ou sem permissão de notificação.
- **Pendentes:** primeiro item da faixa, antes de "Hoje", só quando há prato `planned` num dia que já passou. Contorno tracejado verde, ícone de relógio e o texto "Pendentes". Sem vermelho, sem contador e sem "atrasado" (`RN12`, `RNF09`).
- **Folhas:** tocar num dia, em "Pendentes" ou em "Criar plano" abre uma folha inferior. Dentro dela, as vistas trocam (dia → adicionar → voltar) sem abrir outra folha.

### 1.3 Estados

| Estado | Dados | O que aparece | Microcopy |
| --- | --- | --- | --- |
| **Sem plano** | `loadCurrentPlan()` devolve `null` | Caixa da altura da faixa com ícone de calendário e botão | "Planeje seus pratos" · "Criar plano" |
| **Com plano** | Plano vigente com itens | Faixa de hoje até o fim do plano | — |
| **Plano vazio** | Plano vigente sem itens | Faixa com todos os dias tracejados | Na folha do dia: "Nada planejado." |
| **Carregando** | Leitura local em andamento | 6 dias-esqueleto com brilho | Leitor: "Carregando o plano" |
| **Sem rede** | Plano lido offline; uma escrita volta `offline` | Faixa normal; aviso dentro da folha, logo acima do botão; nada muda | "PANELA QUEIMADA · Sem conexão. Nada mudou." O mesmo botão tenta de novo |
| **Erro** | A leitura local falhou | Caixa da altura da faixa | "Não deu para abrir o plano." · "Tentar novamente" |
| **Com pendentes** | Itens `planned` com data anterior a hoje | "Pendentes" antes de "Hoje" | "Pendentes" |
| **Plano futuro** | Nenhum plano contém hoje; existe um que começa depois | A faixa começa no 1º dia do plano; "Hoje" não aparece | — |

**Plano vigente:** o que contém hoje; se nenhum contém, o próximo futuro. Ler o plano funciona offline. Criar plano, adicionar, reagendar e remover exigem rede (Estágio 1, `ADR-008`).

### 1.4 Fluxos passo a passo

**Criar plano**
1. No convite, "Criar plano" abre a folha "Novo plano".
2. "Duração": seletor `Semana | Quinzena` (padrão Semana). "Começa": chips de hoje até daqui a 6 dias (padrão Hoje). Abaixo, o fim calculado: "Até domingo, 6 de dezembro" (`computePlanEndDate`).
3. "Criar plano" vira "Criando…".
4. Deu certo: a folha fecha, a faixa aparece, o aviso "Plano criado" é anunciado e o foco vai para o primeiro dia.
5. Sem rede: aviso inline, nada muda. Sobreposição recusada pela API (`rejected`): "Já existe um plano nessas datas."
- Dados: `createPlan({ period, startDate, retry? })`.
- O início pode ser futuro porque a lista de compras (futura) pode ter o dia de compra no fim de um plano e o preparo no começo do seguinte. Limite aceito: entre hoje e o início de um plano futuro fica um intervalo sem plano.

**Abrir um dia**
1. Tocar num dia abre a folha do dia: etiqueta "Hoje" ou "Amanhã" (só nesses dias) e o título com a data por extenso ("Segunda, 30 de novembro").
2. Cada prato: miniatura, nome, "Reagendar" e "Remover". Prato cozinhado: "Cozinhado", sem botões.
3. Sem pratos: "Nada planejado."
4. Botão principal: "Adicionar prato".

**Adicionar prato**
1. Na folha do dia, "Adicionar prato".
2. Vista "Adicionar prato": "Voltar"; "Candidata" com a lista das candidatas (uma escolha); "Dia" com chips dos dias do plano a partir de hoje, já marcado o dia tocado; botão "Adicionar", desabilitado até escolher a candidata.
   - A API aceita cada prato uma vez por plano. A candidata que já está no plano fica apagada e desabilitada, com "No plano · Qui 3" (leitor: "Guacamole Fresco com Tortilhas de Milho, no plano em quinta, 3 de dezembro"). Se todas estiverem no plano: "Todas as candidatas já estão no plano." A regra fica num predicado só no app, para sair quando o plano aceitar pratos repetidos (ver §4).
3. "Adicionar" vira "Adicionando…".
4. Deu certo: a folha vai para o dia escolhido (pode não ser o tocado) e anuncia "Adicionado para quarta, 2" ("para hoje" e "para amanhã" quando for o caso). A faixa atualiza.
5. Sem rede: aviso inline; nada muda; o mesmo botão reenvia com o mesmo `retry` (`itemId` e `Idempotency-Key`).
6. Sem candidatas: "Nenhuma candidata. Aprove pratos em Descobrir."
- Dados: `addRoutineItem({ planId, dishId, prepDate, retry? })`, que devolve `added`, `offline`, `rejected` ou `failed`.

**Reagendar**
1. Na folha do dia ou em Pendentes, "Reagendar" no prato.
2. Vista "Reagendar": "Voltar"; "{Prato} · {Dia, data}"; "Novo dia" com chips dos dias do plano a partir de hoje (o dia atual do prato fica desabilitado e é lido como "dia atual"); botão "Mover", desabilitado até escolher.
3. "Mover" vira "Movendo…".
4. Deu certo: volta para a vista de origem e anuncia "Movido para sexta, 4". Se era o último pendente, a folha fecha, "Pendentes" some da faixa e o foco vai para o primeiro dia.
5. Sem rede: aviso inline; nada muda.
- Dados: `rescheduleRoutineItem({ itemId, newDate, retry? })`. A cópia local só muda depois da confirmação.

**Remover**
1. "Remover" no prato: a própria linha pergunta "Tirar do plano?" com "Cancelar" e "Remover". O foco vai para "Cancelar".
2. "Remover" vira "Removendo…".
3. Deu certo: a linha some e "Removido do plano" é anunciado. "Cancelar" devolve a linha e o foco ao "Remover" original.
4. Sem rede: aviso inline dentro da linha; nada muda.
- Dados: `removeRoutineItem({ itemId, retry? })`.

**Pendentes**
1. Tocar em "Pendentes" abre a folha "Pendentes" com "Pratos de dias que já passaram." e cada prato com a data original ("Sábado, 28 de novembro"), "Reagendar" e "Remover".
2. Quando o último sai, a folha fecha e o item some da faixa.

### 1.5 Acessibilidade

- Faixa: lista horizontal "Plano da semana". Cada dia é um botão com o rótulo completo ("Hoje, segunda, 30 de novembro. Pad Thai de Camarão", "…Nada planejado", "…, cozinhado") e a dica "Abre o dia". Hoje tem `selected`. Miniaturas ocultas para o leitor.
- "Pendentes" é lido como "Pendentes: pratos de dias que já passaram".
- Chips de dia e candidatas: `accessibilityRole="radio"` com `checked`.
- Folhas: foco no título ao abrir, `accessibilityViewIsModal`, fecham com o voltar do Android e devolvem o foco ao botão que as abriu. Ao trocar de vista dentro da folha, o foco vai para o novo título.
- Avisos de sucesso anunciados (`announceForAccessibility`); erro inline anunciado como alerta, com o foco no botão da ação.
- Toque: os botões das linhas têm 40 px de desenho e 48 dp de área de toque (`hitSlop`); chips com 52 px; linhas de candidata com 56 px.
- Fonte em 200%: a faixa cresce em altura e mostra menos dias; os botões empilham se não couberem.

---

## 2. Lembretes (aberta pelo Perfil)

### 2.1 Entrada

Linha "Lembretes" no Perfil, num cartão abaixo das cozinhas: sino, nome, resumo e seta (56 dp). O resumo é:

| Configuração | Resumo |
| --- | --- |
| Desligados | "Desligados" |
| 1 momento | "No dia, 09:00" |
| 2 momentos | "No dia e na véspera, 09:00" |
| 3 momentos | "3 avisos, 09:00" |

A tela abre empilhada sobre o Perfil, com voltar (48 dp) e o título "Lembretes". A barra de abas continua, com Perfil ativo.

### 2.2 Anatomia

1. **Interruptor:** sino, "Lembrar dos pratos do Plano" e o switch. A linha inteira é o alvo (56 dp).
   - Permissão negada: abaixo, separada por um fio, a linha com sino cortado "Os lembretes não vão aparecer como notificação." e o botão "Abrir configurações".
2. **"Quando avisar"** (só com o interruptor ligado): caixas de marcação "No dia", "Na véspera" e "2 dias antes" (padrão só "No dia"). Ao menos uma fica marcada: a última marcada fica travada, com a dica "Marque outro antes de desmarcar este". Um fio e a linha "Horário" com o valor em destaque ("09:00", padrão) e seta, que abre o seletor nativo de hora (24 h).
3. **Rodapé "Salvar"** (só com mudança ou erro): "Salvar" vira "Salvando…" e depois o aviso "Lembretes salvos." ou "Lembretes desligados.".
4. **"Descartar alterações?"**: ao voltar com mudança não salva, com "Descartar" e "Continuar editando".

Salvar com botão, e não a cada toque, porque salvar lembretes é uma operação online (`reminders.set`, `ADR-008` etapa 1): uma chamada com toda a configuração em vez de uma por toque, e um só lugar para o erro. É o mesmo padrão das cozinhas do Perfil.

### 2.3 Estados

| Estado | O que aparece | Microcopy |
| --- | --- | --- |
| **Desligado** | Só o interruptor | "Lembrar dos pratos do Plano" |
| **Ligar pela 1ª vez** | O Android pede a permissão de notificação **nesse momento**, nunca ao abrir a tela ou o app (`ADR-009` §6) | Diálogo do sistema |
| **Ligado** | Interruptor + "Quando avisar" + "Horário" | "Quando avisar" · "No dia" · "Na véspera" · "2 dias antes" · "Horário" |
| **Escolher horário** | Seletor nativo de hora (`@react-native-community/datetimepicker`, `mode="time"`, `is24Hour`) | — |
| **Permissão negada** | O interruptor continua ligado (o app mostra os pratos do dia dentro dele) e aparece a linha de aviso | "Os lembretes não vão aparecer como notificação." · "Abrir configurações" |
| **Sem rede ao salvar** | Panela queimada pequena no rodapé; o botão vira "Tentar novamente"; nada é alterado | "PANELA QUEIMADA · Sem conexão. Nada foi alterado." |
| **Sair com mudança** | Diálogo | "Descartar alterações?" · "Descartar" · "Continuar editando" |

### 2.4 Acessibilidade

- Título como cabeçalho, com foco ao abrir.
- Switch: "Lembrar dos pratos do Plano, interruptor, ativado/desativado". A linha de permissão negada é lida logo depois dele.
- Caixas: "No dia, caixa de marcação, marcada". Horário: "Horário, 09:00, botão".
- Erro anunciado como alerta, com foco em "Tentar novamente". Diálogos com `accessibilityViewIsModal` e foco no título.

---

## 3. Notificações

Título e corpo curtos. Tocar abre a aba Cozinha, onde hoje já está destacado no Plano.

| Caso | Título | Corpo |
| --- | --- | --- |
| 1 prato | "Prato do Plano" | "Hoje: Moqueca Baiana de Peixe" |
| Vários pratos no mesmo dia | "2 pratos do Plano" | "Hoje: Moqueca Baiana de Peixe, Yakisoba de Legumes e Tofu" |
| Momentos diferentes no mesmo dia (No dia + Na véspera) | "2 pratos do Plano" | "Hoje: Moqueca Baiana de Peixe · Amanhã: Yakisoba de Legumes e Tofu" |

Regras:

- Só o nome do prato e o dia relativo ("Hoje", "Amanhã", "Em 2 dias"), do mais próximo ao mais distante. **Nunca** restrição, alérgeno ou aviso de compatibilidade (`A05`).
- Pratos do mesmo dia são separados por vírgula, porque os nomes do catálogo já usam "e" ("Legumes e Tofu"); dias diferentes, por "·".
- Uma notificação de preparo por dia local: tudo o que cai no mesmo dia vira um texto só. Isso deixa lugar para a de compra no teto de 2 por dia (`MAX_REMINDERS_PER_DAY`).
- Ao salvar, as notificações pendentes são canceladas e as dos próximos 14 dias são agendadas (`REMINDER_WINDOW_DAYS`).
- Texto longo: fechada, a notificação mostra uma linha; aberta, mostra tudo (`BigTextStyle`).
- Nenhum lembrete de inatividade nem de cobrança (`RNF09`).

---

## 4. Pontos em aberto (para #126 e #127)

- **Plano futuro:** a faixa começa no 1º dia do plano e "Hoje" não aparece. Falta decidir se vale um rótulo ("Começa qui, 3") ou se basta a faixa.
- **Próximo plano:** não há entrada na faixa para criar o plano seguinte quando o atual termina ou quando só existe um futuro (por exemplo, um "+" no fim da faixa).
- **Prato concluído e plano:** concluir um prato em "Em preparo" deveria marcar o item do dia como `completed`? Hoje o plano não se liga a "Em preparo".
- **Prato repetido no plano:** a API recusa o mesmo prato duas vezes no mesmo plano ("Este prato já está incluído neste plano de rotina."). É indesejado: quem cozinha pode querer repetir um prato na semana. Vai para uma issue própria (API e mobile); até lá, vale a candidata desabilitada do §1.4.
- **Pendentes de um plano encerrado:** `loadCurrentPlan()` devolve um plano só, e reagendar só aceita datas dentro do plano do próprio prato. Os pratos `planned` de um plano que já terminou somem sem aviso. Também é indesejado e vai para uma issue própria (API e mobile): mostrar esses pratos em Pendentes e permitir movê-los para o plano vigente.
- **Erro genérico (`failed`)** nas ações do plano: sugestão "Não deu para salvar. Tente de novo.", não simulada no protótipo.
- **Permissão negada no Perfil:** a linha "Lembretes" mostra só momentos e horário; decidir se indica também que as notificações estão bloqueadas.
- **Fonte em 200%:** documentada nos protótipos, a conferir no emulador.

---

## 5. Conferência com os critérios da #120

| Critério | Onde |
| --- | --- |
| Anatomia, estados (sem plano, com plano, plano vazio, carregando, sem rede, erro) e microcopy do Plano da semana | §1.2, §1.3 e §1.4; protótipo `05-cozinha.html`, grupo "Plano da semana" |
| Tela Lembretes (desligado, ligado, horário, permissão negada) e os 3 textos de notificação | §2.3 e §3; protótipo `09-lembretes.html` |
| Fluxos de adicionar, reagendar e remover passo a passo | §1.4 |
| Molduras de todos os estados | Protótipos HTML `05-cozinha.html` e `09-lembretes.html` no lugar do Figma (ver comentário na #120) |
