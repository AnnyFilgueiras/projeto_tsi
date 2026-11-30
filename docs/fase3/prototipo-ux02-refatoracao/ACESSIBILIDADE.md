# Acessibilidade e IHC das telas do Panelada

Nov 29, 2026

As telas propostas já acertam no essencial: uma ação principal por vez, ações no rodapé, estado mostrado por ícone e texto, respeito a "reduzir movimento" e confirmação antes de remover dados. Faltam ajustes em três frentes: 6 combinações de cor abaixo do contraste mínimo, textos pequenos demais para quem lê de longe e a compatibilidade com leitores de tela, que precisa ser especificada tela a tela.

Os critérios seguem a WCAG 2.2 nível AA, conferida na fonte, e as heurísticas de Nielsen. O contraste foi calculado com a fórmula da WCAG sobre as cores reais dos protótipos.

## Quem usa

A persona mais exigente é a Cleusa: lê o celular de longe, com as mãos ocupadas, e depende das informações de alérgenos. Desenhar para ela melhora as telas para as outras duas.

| Persona | Idade | Contexto de uso | O que mais pesa |
| --- | --- | --- | --- |
| Cleusa | 45 | Cozinha todo dia para a família; celular apoiado na bancada, mãos ocupadas ou molhadas; restrições alimentares em casa | Texto legível a uns 50 cm, alvos de toque grandes, tela sem poluição, alerta de alérgeno claro |
| Marina | 27 | Home office; indecisa, perde tempo escolhendo | Uma decisão por vez, poucas opções, retorno rápido de cada ação |
| Rafael | 22 | Iniciante, cozinha por impulso, gosta de jogos de coleção | Sensação de progresso, recompensas visíveis, animações que não atrapalham |

Além das personas, as telas precisam funcionar para pessoas acima de 60 anos, para quem usa leitor de tela, para quem aumenta a fonte do sistema e para quem tem daltonismo (cerca de 8% dos homens, número aproximado).

## Pontos de acessibilidade e IHC

A análise usa três fontes, cada uma com um papel: a WCAG 2.2 nos níveis A e AA, lida pela WCAG2ICT (a orientação da W3C para software fora da web, como apps); as 10 heurísticas de Nielsen; e os requisitos que vêm do contexto de uso das personas. A versão anterior desta seção misturava as fontes e deixava critérios de fora.

Números, níveis e nomes conferidos em 30/11/2026: são 55 critérios A e AA (31 A e 24 AA; o 4.1.1 foi removido na 2.2). Os nomes seguem a [tradução autorizada em português do Brasil](https://www.w3.org/Translations/WCAG22-pt-BR/) (Ceweb.br, 27/03/2025); a aplicação a apps segue a [WCAG2ICT](https://www.w3.org/TR/wcag2ict-22/) (W3C Group Note, 11/12/2025).

### WCAG 2.2, níveis A e AA

Dos critérios A e AA, 45 se aplicam às telas (o 3.2.6 só quando houver ajuda). Os demais não se aplicam porque o app não tem áudio, vídeo, atalhos de tecla, login com senha nem páginas web.

| Critério | Nível | Onde e o que exige nas telas |
| --- | --- | --- |
| 1.1.1 Conteúdo Não Textual | A | Fotos dos pratos com o nome do prato; bandeiras, panela, confete e teia marcadas como decorativas; medalhas e selos com texto |
| 1.3.1 Informações e Relações | A | Grupos de alergia, abas e listas expostos como estrutura (cabeçalho, aba, lista), não só pelo visual |
| 1.3.2 Sequência com Significado | A | Ordem de leitura igual à visual: nos cartões, selo, tempo, nome, culinária |
| 1.3.3 Características Sensoriais | A | Instruções não dependem só de forma ou posição ("toque no círculo verde") |
| 1.3.4 Orientação | AA | **Não conformidade declarada:** o app fica travado em retrato (`apps/mobile/app.json`). Ver "Não conformidades declaradas" |
| 1.3.5 Identificar o Propósito de Entrada | AA | Futuros campos Nome e E-mail do Perfil com tipo declarado, para preenchimento automático |
| 1.4.1 Uso de Cores | A | Selos de alérgenos, chips marcados e erros com ícone e texto além da cor |
| 1.4.3 Contraste (Mínimo) | AA | Texto ≥ 4,5:1; as 3 combinações de texto que falhavam foram corrigidas nos tokens (tabela de contraste) |
| 1.4.4 Redimensionar Texto | AA | Fonte do sistema até 200% sem cortar texto nem perder função |
| 1.4.5 Imagens de Texto | AA | Nenhum texto dentro de imagem; os carimbos "QUERO!" e os rótulos são texto real |
| 1.4.10 Realinhar | AA | A WCAG2ICT adapta o critério a software; na prática, com fonte grande o conteúdo quebra linha em vez de rolar para os lados |
| 1.4.11 Contraste Não textual | AA | Contornos, círculos de marcação e barras ≥ 3:1; as 3 que falhavam foram corrigidas (tabela de contraste) |
| 1.4.12 Espaçamento de Texto | AA | Aumentar entrelinha e espaçamento não corta texto; no app, vale como teste junto com o 1.4.4 |
| 1.4.13 Conteúdo em foco por mouse ou teclado | AA | Os balões da dica e do cadeado podem ser fechados, ficam visíveis enquanto lidos e não escondem outro conteúdo |
| 2.1.1 Teclado | A | Tudo funciona com teclado externo e com acesso por botão (switch), inclusive descartar e aprovar sugestões |
| 2.1.2 Sem Bloqueio do Teclado | A | Folhas inferiores sempre podem ser fechadas pelo teclado e pelo botão voltar |
| 2.2.1 Tempo ajustável | A | Avisos temporários ("Foi para Candidatas") não são o único caminho para a ação |
| 2.2.2 Colocar em Pausa, Parar, Ocultar | A | Animações em loop por mais de 5 s ao lado de conteúdo (panela respirando, vapor, aranha, brilho das medalhas) precisam de forma de parar |
| 2.3.1 Três Flashes ou Abaixo do Limite | A | Nada pisca mais de 3 vezes por segundo, nem o confete da celebração |
| 2.4.2 Página com Título | A | A WCAG2ICT troca por "Software com título", onde a plataforma tem título de tela; cada tela anuncia seu título ("Descobrir", "Cozinha") |
| 2.4.3 Ordem do Foco | A | Foco segue a ordem lógica; ao abrir uma folha vai para ela e volta ao fechar |
| 2.4.4 Finalidade do Link (Em contexto) | A | Botões com nome claro fora de contexto ("Ver" vira "Ver Candidatas" no leitor) |
| 2.4.6 Cabeçalhos e Rótulos | AA | Títulos de seção e rótulos de campo descrevem o conteúdo ("Relato pessoal", "Sua nota") |
| 2.4.7 Foco Visível | AA | Contorno amarelo de foco em todo elemento interativo (já nos protótipos) |
| 2.4.11 Foco não Obscurecido (Mínimo) | AA | O foco não fica escondido sob o rodapé fixo, a barra de abas ou um aviso |
| 2.5.1 Gestos de Acionamento | A | Gestos de mais de um dedo ou de trajeto têm alternativa de um toque |
| 2.5.2 Cancelamento de Acionamento | A | A ação dispara ao soltar o dedo; arrastar o cartão de volta cancela |
| 2.5.3 Rótulo em Nome | A | O nome lido pelo leitor contém o texto visível do botão |
| 2.5.4 Atuação por Movimento | A | Nenhuma ação por sacudir ou inclinar o celular |
| 2.5.7 Movimentos de arrastar | AA | Arrastar o cartão de Descobrir tem os botões como alternativa (já atendido) |
| 2.5.8 Tamanho do Alvo (Mínimo) | AA | Mínimo de 24 × 24 px; o projeto adota 48 dp, mais exigente, como as diretrizes do Android |
| 3.1.1 Idioma da Página | A | App declarado em português para o leitor usar a voz certa |
| 3.1.2 Idioma das Partes | AA | Nomes estrangeiros ("Spaghetti alla Carbonara", "Pad Thai") podem ser marcados no idioma de origem; a WCAG2ICT aplica o critério direto, e só a norma europeia EN 301 549 o dispensa em software |
| 3.2.1 Em Foco | A | Focar um elemento não muda de tela nem abre nada |
| 3.2.2 Em Entrada | A | Marcar um chip ou uma cozinha não salva nem navega sozinho |
| 3.2.3 Navegação Consistente | AA | A WCAG2ICT o aplica só a "conjuntos de software" (raros); mantido como boa prática entre as telas: abas e voltar sempre no mesmo lugar |
| 3.2.4 Identificação Consistente | AA | Pela WCAG2ICT, também só para conjuntos de software; mantido como boa prática: o mesmo nome e ícone para a mesma função em todas as telas ("Tentar novamente", selos) |
| 3.2.6 Ajuda Consistente | A | Pela WCAG2ICT, também só para conjuntos de software; mantido como boa prática: se houver ajuda (explicação dos selos, das trilhas), fica sempre no mesmo lugar |
| 3.3.1 Identificação do Erro | A | Erros descritos em texto: consentimento faltando, sem conexão, falha |
| 3.3.2 Rótulos ou Instruções | A | "Sua nota (obrigatória)", "Relato (opcional)", busca com rótulo |
| 3.3.3 Sugestão de Erro | AA | O erro diz como resolver ("Marque o consentimento para salvar", "Confira o Wi-Fi") |
| 3.3.4 Prevenção de erros (legais, financeiros, de dados) | AA | Remover restrição pede confirmação (dado de saúde) |
| 3.3.7 Entrada Redundante | A | O que foi preenchido não é pedido de novo após erro (seleção e avaliação mantidas) |
| 4.1.2 Nome, Função, Valor | A | Todo controle com nome, papel e estado no leitor de tela (seção Leitores de tela) |
| 4.1.3 Mensagens de Status | AA | Carregando, salvo, erro e "Foi para Candidatas" anunciados sem mover o foco |

Não se aplicam: 1.2.1 a 1.2.5 (áudio e vídeo), 1.4.2 (controle de áudio), 2.1.4 (atalhos de tecla), 2.4.1 (pular blocos; a WCAG2ICT o trata como específico de conjuntos de páginas), 2.4.5 (várias formas de achar uma página; idem), 3.3.8 (autenticação; o MVP usa conta anônima, mas passa a valer quando houver login). O 4.1.1 foi retirado na WCAG 2.2.

### As 10 heurísticas de Nielsen

As heurísticas avaliam a facilidade de uso para todos, não só para pessoas com deficiência. Cinco já eram bem atendidas; três apontavam problemas novos (H3, H6 e H10). H3 e H6 foram resolvidas nos protótipos; H10 virou issue Could.

| Heurística | Como as telas atendem | O que falta |
| --- | --- | --- |
| H1 Visibilidade do estado do sistema | Carregando, salvando e erro sempre com texto; barras com "Passo 2 de 3", "2 de 5" | Nada relevante |
| H2 Correspondência com o mundo real | Vocabulário de cozinha (panela, "fora da panela", trilhas) | "PANELA QUEIMADA" é metáfora; manter o título do erro em linguagem direta |
| H3 Controle e liberdade do usuário | Voltar no onboarding; cancelar nas folhas | Resolvido: "Descartada · Desfazer" por 3,5 s |
| H4 Consistência e padrões | Mesmo botão, selo, panela de erro e folha em todas as telas | Unificar tamanhos de botão dentro de cartões (já ajustado na Cozinha) |
| H5 Prevenção de erros | Confirmação ao remover restrição; botão de salvar só com nota; consentimento antes de salvar | Nada relevante |
| H6 Reconhecer em vez de lembrar | Bandeiras, ícones de grupo e resumo "Fora da panela" | Consentimento resolvido com a etiqueta "Protegidas"; a dica continua só ícone (decisão 6), com balão ao toque |
| H7 Flexibilidade e eficiência | Arrastar ou tocar em Descobrir; busca nas listas longas | Resolvido: tocar de novo na mesma estrela alterna cheia e meia |
| H8 Estética e design minimalista | Selos discretos, menos texto, uma ação principal por tela | Cuidar para que as animações ambientes não disputem atenção com o conteúdo |
| H9 Reconhecer, diagnosticar e recuperar erros | Erros dizem o que houve e o que fazer; "Tentar novamente"; nada se perde | Nada relevante |
| H10 Ajuda e documentação | Folha do selo de alérgenos explica cada estado | **Não há explicação de evoluções, trilhas e badges** para quem chega; uma ajuda curta e sempre no mesmo lugar (liga com o critério 3.2.6) |

### Requisitos do contexto de uso das personas

Estes requisitos não vêm da WCAG nem de Nielsen: vêm das personas do projeto (`docs/fase1/1.1-elicitacao/personas.md`) e do que a literatura chama de limitação situacional, quando o ambiente, e não uma deficiência, dificulta o uso.

| Código | Requisito | De onde vem | O que exige nas telas |
| --- | --- | --- | --- |
| P1 | Uso com as mãos ocupadas ou molhadas | Cleusa: "celular apoiado na bancada, adaptando receita" | Botões grandes no rodapé do passo a passo; avançar sem precisão; tela acesa durante o preparo |
| P2 | Leitura a distância (cerca de 50 cm) | Cleusa, 45 anos; leitura de perto piora a partir dos 40 | Passo atual com letra grande e opção de aumentar só ali |
| P3 | Alvos confortáveis | Cleusa e usuários mais velhos; pressa na cozinha | 48 dp no mínimo (token do projeto), 56 dp nas ações principais |
| P4 | Segurança alimentar evidente | Cleusa: restrições na família; regras §1.4c e A06 | Alerta de compatibilidade visível sem depender de toque, com texto fixo |
| P5 | Poucas opções por vez | Marina: "rolagem infinita e excesso de opções" | Uma sugestão por vez; rodada curta de 5 |
| P6 | Progresso e recompensa visíveis | Rafael: "cozinhar não dá sensação de progresso" | Trilhas, medalhas e celebração, sem atrasar a próxima ação |

## Contraste medido

Das 24 combinações de cor usadas nas telas, 6 ficavam abaixo do mínimo. As 6 foram corrigidas nos protótipos (30/11/2026) com tons da própria paleta, sem mudar a identidade visual.

| Elemento | Cor / fundo | Medido | Mínimo | Correção aplicada |
| --- | --- | --- | --- | --- |
| Rótulo "PANELA QUEIMADA" | #D42518 / creme #F3E8CC | 4,22:1 | 4,5:1 | Token `--vermelho` (#B8231A): 5,23:1; o #D42518 fica só nas ilustrações |
| "NÍVEL 1", separadores "·", "Seu nome aparece aqui" | #A39A7E / creme claro #FBF5E4 | 2,58:1 | 4,5:1 | Token `--tinta-suave` (#4F5745): 6,93:1 |
| Aba inativa e textos sobre creme escuro | #5B6450 / #E6D7B0 | 4,35:1 | 4,5:1 | `--tinta-suave` passa a ser #4F5745 em todo o app: 5,29:1 |
| Círculo de marcação vazio (chips, linhas, consentimento) | #CDBF98 / creme claro | 1,68:1 | 3:1 | Contorno #8C8370: 3,45:1 |
| Contorno do botão secundário | verde a 45% / creme | 2,47:1 | 3:1 | Verde a 70% (#5A805B): 3,69:1; vale também para o contorno dos botões redondos de dica e cadeado (3,55:1 sobre lima suave) |
| Trecho atual da barra da rodada (Descobrir) | lima #9ABC04 / #E6D7B0 | 1,54:1 | 3:1 | Lima com contorno verde de 2 px: 6,36:1 (o mesmo contorno vale para o ponto lima das trilhas) |

Quatro casos ficam abaixo do mínimo, mas são aceitáveis:

- **Trilho vazio da barra de progresso** (1,17:1): a parte preenchida carrega a informação (6,36:1) e há o texto "Passo 2 de 3".
- **Panela laranja** (2,54:1): é ilustração decorativa; o estado está sempre escrito ao lado.
- **Botões desativados** (4,35:1): a WCAG os isenta, mas eles precisam de uma legenda dizendo por que estão desativados, como já acontece na evolução bloqueada.
- **Ponto lima de "pronto para cozinhar"** (1,80:1): só é aceitável porque vem com ícone e texto; sozinho, precisaria de contorno verde.

Passam com folga: texto principal (12,22:1), texto secundário sobre creme (5,09:1) e sobre cartões (5,70:1), verde sobre creme (7,45:1), texto do botão principal (7,45:1), botão ocupado (5,32:1), chip marcado (6,99:1), contador no botão (6,21:1), selos "Não verificado" (5,38:1) e "Declarado pela fonte" (6,35:1), título do alerta de compatibilidade (6,43:1), "Ver" nos avisos (5,93:1) e aviso escuro (12,22:1).

## Leitores de tela

Para o TalkBack e o VoiceOver funcionarem bem, cada elemento precisa de nome, papel e estado, e toda mudança importante precisa ser anunciada. No React Native isso sai de seis recursos, aplicados do mesmo jeito em todas as telas.

1. **Papel e nome:** `accessibilityRole` (botão, aba, caixa de marcação, cabeçalho, imagem) e `accessibilityLabel` em português claro. Botão só com ícone sempre tem nome ("Descartar sugestão", "Remover Amendoim").
2. **Estado:** `accessibilityState` com `checked`, `selected`, `expanded`, `busy` e `disabled`. Um chip marcado é lido como "Lactose, intolerância, caixa de marcação, marcada".
3. **Agrupamento:** um cartão é lido como um item só, em uma frase, em vez de dez pedacinhos soltos.
4. **Anúncios:** `accessibilityLiveRegion` ou `AccessibilityInfo.announceForAccessibility` para carregando, salvo, erro e avisos temporários.
5. **Ilustrações escondidas:** a panela, o confete, a teia de aranha e as bandeiras ficam ocultas para o leitor (`importantForAccessibility="no-hide-descendants"`) quando o texto ao lado já diz o mesmo.
6. **Foco:** ao abrir uma folha, o foco vai para o título dela; ao fechar, volta para o botão que a abriu.

| Tela | O que o leitor precisa anunciar |
| --- | --- |
| Boas-vindas | "Passo 1 de 3"; ao tocar em Começar, "Preparando sua cozinha"; no erro, "Sem conexão. Precisamos de internet neste primeiro acesso" |
| Restrições | Cada grupo como cabeçalho; cada chip como caixa de marcação com o tipo ("intolerância"); o resumo do rodapé ("4 itens fora da panela") quando muda; o erro de consentimento como alerta |
| Culinárias | Busca com rótulo; cada linha como caixa de marcação com nome, país e região; a bandeira fica oculta, porque o nome já diz o país |
| Descobrir | "Sugestão 2 de 5"; o cartão inteiro em uma frase ("Moqueca Baiana de Peixe, Brasileira, 40 minutos, média, alérgenos verificados, abre uma evolução misteriosa"); ações "Quero cozinhar" e "Descartar" no próprio cartão (`accessibilityActions`); "Foi para Candidatas" anunciado |
| Cozinha | "Em preparo" e "Candidatas" como abas; "Pad Thai de Camarão, passo 4 de 7"; selo com a dica "toque para ver detalhes"; "Baixando" e o erro do download anunciados; com alerta, o cartão termina em "Compatibilidade não confirmada" |
| Cozinha (Plano da semana) | Faixa como lista "Plano da semana"; cada dia como botão ("Hoje, segunda, 30 de novembro. Pad Thai de Camarão"), hoje como selecionado; "Pendentes: pratos de dias que já passaram"; chips de dia como opção única; "Adicionado para quarta, 2" anunciado |
| Coleção | Abas; "Italiana, 1 de 3 pratos, recolhida"; "Prato misterioso, ainda não revelado"; "nota 4,0 de 5"; medalha "Primeiro Fogo, conquistado em 15 de novembro" |
| Perfil | "Remover Amendoim"; etiqueta "Protegidas, consentimento em 20 de novembro"; linha "Lembretes, no dia, 09:00"; Nome e E-mail lidos como "em breve, indisponível" |
| Lembretes | Título como cabeçalho; "Lembrar dos pratos do Plano, interruptor, ativado"; "No dia, caixa de marcação, marcada"; "Horário, 09:00"; aviso de permissão lido logo após o interruptor; erro como alerta |
| Receita | Passos como lista, o atual lido como "passo 2 de 3, atual"; alerta de compatibilidade lido logo ao abrir a receita |
| Avaliação | Estrelas como controle ajustável que sobe e desce de 0,5 em 0,5 ("3,5 de 5, Ficou bom"); contador de caracteres só quando perto do limite |
| Celebração | Um resumo em uma frase ao abrir: "Prato concluído. Nota 4,5. Falta 1 prato da culinária Italiana. Evolução desbloqueada: Tagliatelle. Badge Além do Básico." |

## Aplicação tela a tela

São 18 achados: 7 de prioridade alta, que devem entrar já na implementação, 8 médios e 3 baixos. Entram na UX-02 (#69) 17 deles; a ajuda "?" (H10) virou uma issue Could, bloqueada pela Coleção. A coluna "Status" mostra o que já está nos protótipos: os 17 achados da UX-02 foram aplicados; falta conferir a fonte em 200% no app. A coluna "Referência" cita o critério da WCAG, a heurística (H1–H10) ou o requisito das personas (P1–P6).

| Tela | Achado | Referência | Correção | Prioridade | Status |
| --- | --- | --- | --- | --- | --- |
| Todas | Textos de 10 a 12 px ("NÍVEL", "Em breve", selos, contadores, nomes nas grades) são pequenos para ler a 50 cm | 1.4.4, P2 | Nada abaixo de 12 px; corpo ≥ 16 px; textos de apoio ≥ 14 px; rótulos em maiúsculas de 11–12 px só quando curtos | Alta | Aplicado |
| Todas | Com a fonte do sistema em 200%, quebram as pílulas de uma linha, o nome do prato no topo da receita, as 4 abas da Coleção e os resumos dos rodapés | 1.4.4, 1.4.10, 1.4.12 | Permitir duas linhas, abas roláveis e botões que crescem em altura; testar cada tela a 200% | Alta | Aplicado (testar a 200% no app) |
| Todas | 6 combinações de cor abaixo do contraste mínimo | 1.4.3, 1.4.11 | Aplicar as correções da tabela de contraste nos tokens do tema | Alta | Aplicado |
| Receita (passo a passo) | Seguir a receita de longe, com as mãos ocupadas | P1, P2, P3 | Botão "Aa" para letra grande (24–28 px); Anterior e Próximo com 56 dp; tela acesa durante o preparo | Alta | Aplicado |
| Perfil | O X que remove uma restrição tem 32 px (passa nos 24 px da WCAG, não nos 48 dp do projeto) | 2.5.8, P3 | Área de toque de 48 dp (`hitSlop`), sem mudar o desenho | Alta | Aplicado |
| Cozinha | O alerta de compatibilidade só aparece ao tocar no selo | P4, 1.4.1, 4.1.2 | Com alerta, o cartão mostra o aviso compacto "Compatibilidade não confirmada" (texto fixo do §1.4c, A06) entre o prato e os botões, também no rótulo lido pelo leitor; o motivo continua na folha do selo | Alta | Aplicado |
| Descobrir | Cartão lido aos pedaços pelo leitor e arraste sem alternativa no leitor | 1.3.1, 2.5.7, 4.1.2 | Cartão lido como um item, com as ações "Quero cozinhar" e "Descartar" disponíveis no leitor | Alta | Aplicado |
| Descobrir | Descartar uma sugestão não pode ser desfeito | H3 | "Desfazer" no mesmo aviso por 3,5 s depois de descartar | Média | Aplicado |
| Descobrir, Perfil | Dica de curiosidade e consentimento só com ícone e balão temporário | 1.4.13, H6 | Balão abre ao toque e fica até tocar fora; rótulo completo no leitor (já no protótipo); no Perfil, o cadeado virou a etiqueta "Protegidas" | Média | Aplicado |
| Descobrir | O aviso "Foi para Candidatas" some em 3 s levando o atalho "Ver" | 2.2.1, 4.1.3 | O mesmo caminho existe pela aba Cozinha; anunciar o aviso; com leitor de tela ativo, mantê-lo até o próximo gesto | Média | Aplicado |
| Avaliação | Meia estrela exige tocar na metade esquerda, cerca de 23 px | 2.5.8, H7 | Tocar de novo na mesma estrela alterna entre cheia e meia; no leitor, ajuste de 0,5 em 0,5 | Média | Aplicado |
| Coleção (Histórico) | Estrelas de 12 px sem o número da nota | 1.1.1, 1.4.4 | Mostrar o número ao lado ("4,0") | Média | Aplicado |
| Todas com folhas | Foco ao abrir e fechar as folhas | 2.4.3, 2.1.2 | Foco no título ao abrir e de volta no botão ao fechar; botão voltar do Android fecha a folha | Média | Aplicado |
| Todas com a panela | Animações em loop por mais de 5 s (panela, vapor, aranha, brilho das medalhas) e durações acima dos 300 ms do §1.6 | 2.2.2, H8 | Parar os loops após alguns ciclos ou com "reduzir movimento"; exceção no §1.6 só para a ilustração (ver PANELA.md); nunca bloquear toques | Média | Aplicado |
| Todas | O nome da tela nem sempre é anunciado ao chegar nela | 2.4.2 | Cada tela anuncia o título ("Descobrir", "Cozinha", "Avaliar prato") como cabeçalho | Média | Aplicado |
| Erros | "PANELA QUEIMADA" é uma metáfora e pode não ser entendida por todos | H2 | Usar só como rótulo; o título diz o problema em linguagem direta ("Não deu para salvar. Sua seleção continua aqui.") | Baixa | Aplicado |
| Restrições, Culinárias | Ícone ou bandeira voando até a panela | 2.2.2, P6 | Não atrasar o próximo toque; desligar com "reduzir movimento" (já no protótipo); desmarcar no meio cancela o voo | Baixa | Aplicado |
| Descobrir, Coleção | Não há explicação de evoluções, trilhas e badges para quem chega | H10, 3.2.6 | Ajuda curta, sempre no mesmo lugar (por exemplo, um "?" no topo da Coleção) | Baixa | Fora (issue Could) |

## O que as telas já atendem

Estas decisões já estão nos protótipos e devem ser mantidas na implementação.

- **Ações na zona do polegar:** o botão principal fica sempre no rodapé, com 52 a 56 px de altura (P1 e P3).
- **Uma decisão por vez:** uma sugestão por cartão em Descobrir e um botão principal por tela (P5 e H8; ajuda a Marina).
- **Estado com texto e ícone:** selos de alérgenos, carregando, salvando e erros sempre têm texto, nunca só cor ou animação (1.4.1 e H1).
- **Gestos com alternativa:** o arraste do cartão tem os botões "Quero cozinhar" e "Descartar" (2.5.7).
- **Reduzir movimento:** todas as animações mostram uma pose parada quando o aparelho pede menos movimento (2.2.2 e 2.3.1).
- **Nada se perde no erro:** "Sua seleção continua aqui", "Sua avaliação continua aqui" e "Tentar novamente" em todos os erros; folhas não fecham no erro (3.3.7 e H9).
- **Confirmação antes de remover:** remover uma restrição pede confirmação e avisa quando o consentimento também sai (3.3.4 e H5).
- **Busca tolerante:** as buscas ignoram acentos ("japao" acha Japonesa) e mantêm visíveis os itens já marcados (H6 e H7).
- **Progresso numerado:** "Passo 2 de 3", "2 de 5" e "Faltam 2" sempre acompanham as barras (H1).
- **Avaliação acessível pelo teclado:** as estrelas já funcionam como controle ajustável, com setas de 0,5 em 0,5 (2.1.1 e 4.1.2).

## Não conformidades declaradas

- **1.3.4 Orientação (AA):** o app fica travado em retrato (`apps/mobile/app.json`). A paisagem ajudaria com o celular apoiado na bancada, mas exige revisar o layout de todas as telas. Fica registrada como não conformidade e vira uma issue Could, "Suporte a paisagem", começando pela Receita.

## Limites de tempo das animações

O §1.6 de `docs/fase3/ux-onda1a.md` passou a ter três faixas (detalhes em `PANELA.md` §8): transição de interface ≤ 300 ms, feedback de ação ≤ 500 ms e ilustração da panela sem teto, desde que não bloqueie toque, tenha pose parada com "reduzir movimento" e pare os loops ambientes em ~5 s. Só o carregamento segue em loop.

