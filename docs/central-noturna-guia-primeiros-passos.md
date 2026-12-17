# Guia da Central Noturna

**Manual de operação do sistema de atendimento e faturamento da RMA Soluções: clientes, contratos, tarifas, equipamentos, lançamentos, peças e fotos, fechamento, pagamento, histórico, suporte com a mascote e rotinas do mês.**

RMA Soluções · Central Noturna · Dezembro de 2026

> **Sobre as imagens deste guia:** as imagens das telas são capturas reais da plataforma, tiradas durante a criação dos exemplos deste guia; a mascote do capítulo 13 é a imagem oficial dela no painel. Nenhuma imagem foi inventada.

---

## Como usar este guia

Este guia acompanha uma pessoa que nunca viu a plataforma. Cada capítulo mostra uma parte do sistema com imagens reais da tela e explica, em linguagem simples, o que fazer e por quê.

O guia foi escrito na ordem em que o trabalho acontece, não na ordem do menu. O menu lateral tem outra ordem (veja o mapa abaixo); os capítulos seguem o trabalho: primeiro o cadastro, depois o dia a dia, depois o fechamento do mês. No início de cada capítulo há uma linha **Menu:** dizendo onde aquele assunto fica no painel.

Você pode ler do começo ao fim na primeira vez e depois voltar direto ao capítulo que precisa. Comece pelo **Início rápido**: em cinco passos você registra a sua primeira visita. Todas as imagens foram tiradas da própria plataforma, durante a criação de dois clientes de exemplo: a **Padaria Aurora** (contrato variável, por hora) e o **Mercado Bom Dia** (contrato com abono).

**Nada aqui é definitivo — quase.** A plataforma não apaga nada por engano: o que você remove vai para a lixeira e pode ser restaurado. O que já foi fechado e pago fica congelado e não muda sozinho. A única ação definitiva é **esvaziar a lixeira** (capítulo 11): antes dela, o sistema cria um backup automático do banco, mas trate-a com cuidado.

### Mapa do menu: onde fica cada assunto deste guia

| Ordem no menu lateral | Módulo | Capítulo deste guia |
|---|---|---|
| 1 | Visão geral | 2 |
| 2 | Lançamentos | 5 e 6 |
| 3 | Equipamentos | 4 |
| 4 | Parâmetros | 3 |
| 5 | Fechamento | 7 e 8 |
| 6 | Histórico | 10 |
| 7 | Lixeira | 11 |
| 8 | Minha conta | 12 |
| 9 | Suporte | 13 |
| — | Notificações (sino, no topo) | 9 |

Se você está procurando um botão na tela, use esta tabela. Se você está aprendendo o trabalho, siga os capítulos em ordem.

### Os quatro conceitos que explicam o resto

| Conceito | O que é, em uma frase |
|---|---|
| **Cliente** | A empresa atendida. Tem nome e CNPJ. |
| **Contrato** | O acordo comercial com aquele cliente: por hora, com abono mensal ou mensal fixo, e o prazo de pagamento. |
| **Vigência** | A tabela de preços do contrato a partir de uma data. Quando o preço muda, cadastra-se uma nova vigência; a anterior continua valendo para o passado. |
| **Lançamento** | Uma visita realizada: dia, horário de entrada e saída, pausas, feriado e equipamentos. |

Se você entender esses quatro, o resto é detalhe. A pergunta que resolve quase toda dúvida é: **"o que estou editando agora pertence a qual cliente e a qual contrato?"** A faixa **Cadeia operacional**, no topo da tela de Parâmetros, responde isso o tempo todo: cliente -> contrato -> tarifas.


---

## Início rápido — a sua primeira visita em 5 passos

*Leia esta página, faça os cinco passos, e só depois volte aos capítulos. Se já existe um cliente cadastrado (por exemplo, o Mercado Bom Dia), comece direto no passo 3.*

1. **Entre.** Abra `rmasolucoes.duckdns.org/app/`, digite seu e-mail e sua senha. Você vai cair na **Visão geral**. (Capítulo 1.)
2. **Cadastre o cliente e o contrato.** Em **Parâmetros**, crie o cliente com nome e CNPJ, crie o contrato (por hora ou com abono) e cadastre a vigência com os três preços por hora e as faixas de horário. Sem isso não existe lançamento. (Capítulo 3.)
3. **Cadastre uma máquina.** Em **Equipamentos**, escolha o cliente, dê um nome à máquina e escolha a categoria. (Capítulo 4.)
4. **Registre a visita.** Em **Lançamentos**, escolha cliente, contrato e mês, preencha data, entrada, saída e pausas, marque a máquina e confira o quadro **Como este total foi calculado** antes de salvar. (Capítulo 5.)
5. **Confira o mês.** Volte à **Visão geral**, selecione o mesmo cliente, contrato e mês e confira os quatro números: horas normais, extras, especiais e o total em reais. Se bater com o que você esperava, o mês está no caminho certo. (Capítulo 2.)

Se algum passo travar, não invente um número para passar adiante: o sistema foi feito para recusar o cálculo quando falta uma informação, e isso é proteção, não erro. Veja o capítulo do passo que travou ou a seção "Se algo der errado" no Apêndice C.

---

## Sumário

0. Início rápido — a sua primeira visita em 5 passos
1. Entrar na plataforma
2. Visão geral: a primeira tela
3. Parâmetros: clientes, contratos, vigências e feriados
4. Equipamentos: a frota do cliente
5. Lançamentos: registrar uma visita
6. Peças e fotos dentro do lançamento
7. Fechamento: do rascunho ao pagamento
8. Contratos com abono e mensal fixo
9. Notificações
10. Histórico
11. Lixeira
12. Minha conta
13. Suporte e a mascote: ajuda sem sair da tela
14. Rotina mensal, perguntas frequentes e glossário
Apêndice A: a plataforma no celular
Apêndice B: o que muda na próxima versão (ainda não implantado)
Apêndice C: contato, suporte e "se algo der errado"

---

# Capítulo 1 — Entrar na plataforma

**Menu: tela de entrada, antes do menu lateral.**

A plataforma abre no navegador, sem instalar nada. O endereço é **rmasolucoes.duckdns.org** e o painel fica em **/app/**. Você entra com o seu e-mail e a sua senha.

[IMAGEM — p04: Tela de entrada da Central Noturna, com os campos de e-mail e senha, a opção "Lembrar sessão" e o botão "Entrar".]

## A sessão dura 8 horas

Depois de entrar, o sistema lembra da sua sessão por um tempo. A sessão tem duração máxima de **8 horas**: depois disso, mesmo que você esteja trabalhando, o sistema pede a senha novamente. Isso é proteção, não é erro.

Se você marcar **Lembrar sessão**, o sistema guarda apenas um token de atualização e o seu e-mail no navegador. A senha nunca fica guardada ali — ela fica no gerenciador de senhas do navegador, se você usar um.

Se ficar muito tempo parado, a sessão também pode pedir a senha novamente. O que já foi salvo continua salvo; o que estava na tela sem salvar precisa ser digitado de novo.

## O botão Ajuda

Em todas as telas existe um botão **Ajuda** no canto superior direito. Ele abre uma explicação curta sobre o que aquela tela faz, sem sair do lugar. Use-o sempre que não souber o que um campo significa: a ajuda daquela tela responde na hora. E, se a dúvida continuar, a mascote do capítulo 13 conversa com você sem sair da tela.

[IMAGEM — p05: A ajuda contextual de um módulo, aberta sobre a tela.]

## No primeiro acesso, defina a sua senha

Se esta é a primeira vez que você entra com a senha inicial, vá a **Minha conta** (capítulo 12) e use o botão para definir uma senha só sua. Em Minha conta você também edita nome e e-mail e pode ativar a verificação em duas etapas.

---

# Capítulo 2 — Visão geral: a primeira tela

**Menu: Visão geral (1.º item do menu lateral).**

A **Visão geral** é o resumo do trabalho. No começo, sem clientes, ela mostra apenas os atalhos e a lista vazia. Com o tempo, ela passa a mostrar quatro números do mês escolhido: horas **normais**, **extras**, **especiais** e o **total em reais**. Também mostra a participação de cada tipo de hora no total e a situação do mês.

[IMAGEM — p06: A Visão geral logo depois de entrar, ainda sem clientes.]

## Um exemplo real, para você reconhecer a tela

Em dezembro de 2026, com o cliente **Mercado Bom Dia** e o contrato de **Abono** selecionados, a Visão geral mostra: **Normal 08h00 (100% das horas), Extra 00h00 (0%), Especial 00h00 (0%), Total R$ 1.640,00 (08h00 · 12/2026)**. O resumo do mês diz: **Lançamentos 3, Com cobrança 1, Sem cobrança 2**.

O total se explica assim: **abono mensal R$ 800,00 + visita de 09/12, das 08h às 12h, 4 horas cobradas x R$ 180,00 = R$ 720,00 + peça da visita de 02/12, R$ 120,00**. Total: R$ 800,00 + R$ 720,00 + R$ 120,00 = **R$ 1.640,00**. As visitas de 02/12 e 04/12 estão dentro do abono e valem **R$ 0,00** de horas. Se o seu total não bater, confira primeiro os seletores de cliente, contrato e mês — e depois o capítulo 5, que mostra como cada visita é calculada.

> **Atenção:** se a Visão geral mostrar a situação do mês como **DRAFT** e a tela de **Fechamento** mostrar **Enviado (SENT)**, confie na tela de Fechamento (capítulo 7), que é a que comanda a situação do mês.

[IMAGEM — F04: A Visão geral com dados atuais de dezembro de 2026: cliente Mercado Bom Dia, contrato Abono, mês 12/2026, Normal 08h00 (100%), Extra 00h00, Especial 00h00, Total R$ 1.640,00; resumo com 3 lançamentos, 1 com cobrança e 2 sem; sino de notificações com 2 não lidas; rodapé "Contrato ativo — Abono + visitas — 2026-12". Captura do painel.]

## Os seletores valem para a tela inteira

Os seletores **Cliente**, **Contrato** e **Mês** valem para a tela inteira. Mude o cliente ali e todo o restante acompanha: os números, o resumo e os atalhos passam a falar daquele cliente, daquele contrato e daquele mês. Antes de interpretar qualquer número, confira os três seletores. Quase todo "número errado" é, na verdade, o cliente ou o mês errado selecionado.

## Os quatro atalhos do topo

- **Novo cliente e contrato**: começa um cadastro do zero.
- **Novo lançamento**: registra uma visita.
- **Fechamento assistido**: leva ao mês para revisar e avançar o fechamento.
- **Histórico**: mostra tudo o que já foi fechado e pago.

No canto superior direito fica o sino de **Notificações** (capítulo 9). Quando há avisos pendentes, ele mostra a quantidade de notificações não lidas. Ao lado ficam o nome do operador conectado e o botão **Sair**.

---

# Capítulo 3 — Parâmetros: clientes, contratos, vigências e feriados

**Menu: Parâmetros (4.º item do menu lateral).**

Este é o capítulo mais importante. É aqui que o trabalho começa: sem cliente, contrato e vigência, não existe lançamento nem fechamento. A tela é dividida em duas colunas. À esquerda ficam os **clientes**. À direita fica tudo o que pertence ao cliente escolhido: os **contratos**, as **tarifas por vigência** e, mais abaixo, os **feriados**, que são globais.

[IMAGEM — p08: A tela de Parâmetros, dividida em clientes à esquerda e contratos, tarifas e feriados à direita.]

## 3.1 Cadastrar o cliente

Preencha o **nome** e o **CNPJ** e clique em **Adicionar**. O CNPJ é obrigatório para clientes novos: ele será usado depois, na hora de conferir o pagamento, porque o comprovante do PIX precisa bater com o CNPJ do cliente.

[IMAGEM — p09: Preenchendo o cadastro do cliente, nome e CNPJ.]

O cliente aparece na lista e fica selecionado. A faixa do topo, chamada **Cadeia operacional**, mostra o caminho: cliente -> contrato -> tarifas. Ela existe para responder sempre a mesma pergunta: *"o que estou editando agora pertence a quem?"*.

[IMAGEM — p10: O cliente criado aparece na lista da esquerda.]

Cliente novo exige CNPJ. Clientes antigos, cadastrados antes dessa regra, podem continuar sem CNPJ — mas o pagamento só é liberado depois que o CNPJ for preenchido. O sistema nunca inventa um CNPJ.

## 3.2 Criar o contrato

Com o cliente selecionado, escolha o **tipo de contrato** e o **prazo de pagamento**. Existem dois contratos em uso, e eles funcionam de forma diferente — não confunda os dois:

| Cliente | Tipo | Desde | Como cobra |
|---|---|---|---|
| **Padaria Aurora** | **Por hora** | 01/2026 | Cada visita é cobrada pelas horas trabalhadas, desde a primeira visita. |
| **Mercado Bom Dia** | **Abono** (contrato `f6f4ec00`) | 01/01/2026 | Abono mensal de **R$ 800,00** + 2 visitas incluídas; as visitas que passarem do limite são cobradas por hora. |

> A **Padaria Aurora** é contrato **por hora, não é abono**. Só o Mercado Bom Dia é abono. A vigência do Mercado Bom Dia começa em **01/01/2026** (contrato Abono · f6f4ec00).

Clique em **Criar contrato**. O contrato nasce ativo e aparece na lista, com um resumo do que ele significa: modalidade, prazo de pagamento e, quando houver, visitas incluídas e abono.

[IMAGEM — p11: Contrato por hora criado para a Padaria Aurora, com o resumo de modalidade e prazo.]

### Onde mora cada dado

| O que | Onde mora | Muda quando |
|---|---|---|
| Modalidade e prazo de pagamento | No contrato | Você edita o contrato |
| Abono mensal e visitas incluídas | No contrato | Você edita o contrato |
| Preço da hora e faixas de horário | Na vigência | Você cadastra uma nova vigência |
| Horas trabalhadas e peças | No lançamento | Você lança ou corrige enquanto o mês está em rascunho |

### E o contrato mensal fixo?

A documentação do projeto prevê ainda o tipo **mensal fixo**: o cliente paga um valor mensal e as visitas comuns já estão incluídas; só os serviços extras são cobrados à parte, e cada lançamento precisa dizer se é **incluído** ou **extra** — o sistema não adivinha. Se a opção não aparecer na tela de criação de contrato, o tipo ainda não está disponível no painel — não assuma que existe.

## 3.3 Cadastrar a vigência de tarifas

A vigência é a tabela de preços. Ela tem uma data de início, os três valores por hora e os horários das faixas. **Normal**: o horário comercial do contrato. **Extra**: a faixa seguinte, em geral o fim do dia e o sábado. **Especial**: a madrugada, o domingo e os feriados.

As tarifas reais dos dois contratos, vistas no painel:

| Contrato | Normal | Extra | Especial | Abono mensal |
|---|---|---|---|---|
| Padaria Aurora (por hora) | R$ 200,00/h | R$ 286,00/h | R$ 330,00/h | — |
| Mercado Bom Dia (abono) | R$ 180,00/h | R$ 240,00/h | R$ 300,00/h | R$ 800,00 |

Estes são os preços **destes dois contratos**, não preços universais. Cada contrato tem a sua própria vigência. As faixas de horário do dia de semana são: Normal **08:00–18:00**, Extra **18:00–22:00**, Especial **22:00–08:00**. No sábado, todas as horas são extras; no domingo e no feriado, todas são especiais (capítulo 5.4).

[IMAGEM — p13: A vigência de tarifas da Padaria Aurora, com as três faixas de preço.]

[IMAGEM — F10: A vigência do Mercado Bom Dia em Parâmetros: abono R$ 800,00, tarifas R$ 180,00 / R$ 240,00 / R$ 300,00, com a data de início 01/01/2026. Captura do painel.]

Ao salvar, a vigência entra no histórico do contrato. **Uma nova vigência nunca muda meses já fechados**: ela vale do dia informado em diante. É assim que um reajuste de preço não estraga o passado.

[IMAGEM — p14: A vigência cadastrada aparece no histórico do contrato.]

**Atenção ao escopo.** As tarifas pertencem ao contrato que está selecionado. Se você trocar de cliente ou de contrato, a lista de vigências muda junto. O texto no topo do quadro sempre diz a qual contrato aquelas tarifas pertencem.

### 3.3.1 Por que existem vigências, e não um preço só

O preço da hora não é uma verdade eterna: ele vale por um período. Se o valor fosse único, um reajuste em janeiro mudaria a conta de agosto do ano passado — e a fatura já enviada ao cliente deixaria de bater. Com vigências, cada mês é calculado com o preço que valia naquele mês. A regra é simples e vale para sempre: **a visita usa a vigência mais recente que já começou na data da visita**. Uma visita em 10 de março usa a vigência que começou em 1º de março, mesmo que hoje exista outra com início em abril. Uma visita que atravessa a meia-noite usa a vigência da data de início para a visita inteira, mas a classificação de cada dia segue o seu próprio dia (capítulo 5.7).

### 3.3.2 O que acontece se faltar vigência

Se alguém tentar lançar uma visita em uma data que nenhuma vigência cobre, o sistema recusa e explica o motivo, em vez de calcular com um preço inventado de outro período. A mensagem pede para cadastrar uma vigência que cubra aquela data. É uma trava proposital: número errado com cara de certo é pior que erro visível.

## 3.4 O segundo cliente, agora com abono

O **Mercado Bom Dia** tem contrato de abono: um valor mensal fixo de **R$ 800,00** mais **duas visitas incluídas**. As visitas que passarem disso são cobradas pela tarifa normal.

[IMAGEM — p16: Segundo cliente de exemplo criado.]

[IMAGEM — p17: Contrato com abono: um valor mensal mais duas visitas incluídas.]

A vigência do contrato com abono serve apenas para as visitas excedentes. As duas primeiras visitas do mês já estão pagas pelo abono. Em dezembro de 2026 foi exatamente assim: as visitas de 02/12 e 04/12 entraram incluídas (R$ 0,00 de horas) e a visita de 09/12, das 08h às 12h, foi cobrada: 4 horas x R$ 180,00 = **R$ 720,00**. Somando a peça da visita de 02/12 (R$ 120,00), o total do mês é R$ 800,00 + R$ 720,00 + R$ 120,00 = **R$ 1.640,00**.

[IMAGEM — p18: A vigência do contrato com abono, usada só para visitas que passam do que está incluído.]

[IMAGEM — F14: A Visão geral com o detalhamento de "Como este total foi calculado" aberto (parte 1 de 2): Normal 08h00 (100%), Extra 00h00, Especial 00h00, Total R$ 1.640,00; modalidade "Abono com visitas incluídas", abono mensal R$ 800,00, 2 visitas incluídas de 2, 1 excedente. Captura do painel.]

[IMAGEM — F14b: O detalhamento aberto, continuação (parte 2 de 2): faixas do mês (Normal 480 min x R$ 180,00/hora = R$ 1.440,00, informativa); visitas 02/12 e 04/12, 08h–10h, incluídas no abono (R$ 0,00) e 09/12, 08h–12h, cobrada (R$ 720,00); Total do mês R$ 1.640,00. A peça de R$ 120,00 não aparece como linha nesse detalhamento; ela está em Lançamentos > Peças (capítulo 6). Captura do painel.]

## 3.5 Feriados

Os feriados são **globais**: valem para todos os clientes e contratos. Qualquer visita feita em um feriado ativo tem todas as horas classificadas como **especiais**. O painel mostra **17 feriados** cadastrados, todos ativos:

| Data | Nome | Abrangência |
|---|---|---|
| 02/11/2026 | Finados | Nacional |
| 15/11/2026 | Proclamação da República | Nacional |
| 20/11/2026 | Dia Nacional de Zumbi e da Consciência Negra | Nacional |
| 08/12/2026 | Aniversário da cidade (exemplo) | Curitiba |
| 25/12/2026 | Natal | Nacional |
| 01/01/2027 | Confraternização Universal | Nacional |
| 26/03/2027 | Sexta-feira Santa | Nacional |
| 21/04/2027 | Tiradentes | Nacional |
| 01/05/2027 | Dia do Trabalho | Nacional |
| 27/05/2027 | Corpus Christi | Curitiba |
| 07/09/2027 | Independência do Brasil | Nacional |
| 08/09/2027 | Nossa Senhora da Luz dos Pinhais | Curitiba |
| 12/10/2027 | Nossa Senhora Aparecida | Nacional |
| 02/11/2027 | Finados | Nacional |
| 15/11/2027 | Proclamação da República | Nacional |
| 20/11/2027 | Dia Nacional de Zumbi e da Consciência Negra | Nacional |
| 25/12/2027 | Natal | Nacional |

[IMAGEM — p19: A lista de feriados, que vale para todos os clientes e contratos.]

Para cadastrar, informe a data, o nome e a abrangência (Nacional, Paraná ou Curitiba, conforme o formulário).

[IMAGEM — p20: Cadastrando um feriado municipal de exemplo.]

[IMAGEM — p21: O feriado entra na lista e passa a valer para todos os contratos.]

Feriados podem ser **desativados** sem serem apagados: eles continuam no cadastro, mas deixam de classificar novas horas como especiais. A data de um feriado já cadastrado não pode ser alterada, para não bagunçar o histórico.

> **Nota:** não há Carnaval no calendário: os dias facultativos não entram na lista. O feriado de 08/12/2026 está cadastrado com o nome "Aniversário da cidade (exemplo)", exatamente como aparece no painel; se o nome estiver errado, corrija-o com **Editar** na lista (o nome e a abrangência podem ser editados; a data não pode ser alterada).

---

# Capítulo 4 — Equipamentos: a frota do cliente

**Menu: Equipamentos (3.º item do menu lateral).**

Cada cliente tem a sua frota. O equipamento responde *onde* o serviço foi feito — ele não altera o valor da visita. Quem define o preço é o contrato; quem mostra o histórico de uma máquina é a frota.

No painel, hoje, existem **quatro máquinas**: duas do Mercado Bom Dia e duas da Padaria Aurora:

| Máquina | Cliente | Categoria | Situação |
|---|---|---|---|
| Balcão Refrigerado | Mercado Bom Dia | Refrigeração | Sem histórico (nenhuma visita) |
| Câmara Fria 1 | Mercado Bom Dia | Refrigeração | Em uso (1 visita, última 02/12/2026) |
| Forno Turbo 1 | Padaria Aurora | Linha / Flow | Em uso (2 visitas, última 05/01/2027) |
| Laminadora de Massa | Padaria Aurora | Linha / Flow | Sem histórico (nenhuma visita) |

A frota é mostrada **por cliente**: escolha o cliente no seletor no topo de Equipamentos. Não há uma visão com todos os clientes ao mesmo tempo.

O detalhe de cada máquina mostra só **Nome** e **Categoria** na seção "Identificação", além dos contadores (visitas, última visita, contratos no histórico), do histórico de visitas e do histórico de peças. Não existem campos de modelo, série ou localização.

Uma máquina aparece como **"Sem histórico"** quando nenhuma visita foi registrada com ela — isso não significa que a máquina é nova. O **Balcão Refrigerado** e a **Laminadora de Massa** estão assim hoje; a **Câmara Fria 1** já tem a visita de 02/12 no histórico (capítulo 6) e o **Forno Turbo 1** tem duas visitas (01/12/2026 e 05/01/2027). Enquanto os lançamentos não tiverem máquina associada, a frota fica vazia de histórico — e as peças também não podem ser cadastradas (capítulo 6).

[IMAGEM — F19: O detalhe da "Câmara Fria 1" aberto (parte 1 de 2): Em uso, 1 visita, última 02/12/2026, 1 contrato no histórico; histórico de visitas com 02/12/2026, 08h–10h, 02h00, e histórico de peças com a "Resistência da câmara", 02/12/2026, 2 fotos. Captura do painel.]

[IMAGEM — F19b: A frota atual do Mercado Bom Dia (parte 2 de 2): os cartões "Câmara Fria 1" (Em uso, 1 visita, última 02/12/2026) e "Balcão Refrigerado" (Sem histórico, nenhuma visita registrada). Captura do painel.]

## 4.1 Por que cadastrar as máquinas

Sem a máquina, um atendimento é só um dia com horas. Com a máquina, ele vira uma linha do histórico daquele equipamento: quantas visitas recebeu, quando foi a última, quais peças foram trocadas e em que mês. É isso que permite responder, meses depois, "o que já foi feito nesta câmara fria".

| A máquina serve para | Não serve para |
|---|---|
| Saber onde o serviço aconteceu | Definir preço da hora |
| Ver o histórico de visitas e de peças | Substituir o contrato ou a vigência |
| Ligar a peça ao equipamento | Gerar cobrança sozinha |

## 4.2 Cadastrar uma máquina

Escolha o cliente, dê um nome à máquina e escolha a categoria. A categoria serve para agrupar e filtrar a frota: linha de produção, refrigeração ou apoio.

[IMAGEM — p23: Preenchendo o cadastro da máquina, nome e categoria.]

## 4.3 Ler a frota

Cada cartão mostra três coisas: o nome, a categoria e a situação — **Em uso**, quando a máquina já recebeu visita, ou **Sem histórico**, quando nenhuma visita foi registrada com ela. Abaixo aparecem a contagem de visitas e a data da última. Os três botões de cada cartão têm funções distintas e ficam sempre na mesma linha: **Ver histórico** (ícone de relógio) — abre o detalhe da máquina. **Editar** (ícone de lápis) — renomeia ou muda a categoria. **Remover** (ícone de lixeira) — apaga a máquina.

Uma máquina que já tem visita **não pode ser removida** nem movida para outro cliente. O histórico das visitas precisa ser preservado. É por isso que o botão de remover aparece desabilitado nesses casos.

## 4.4 O detalhe da máquina

Ao abrir o histórico, aparece o painel completo do equipamento:

- **Resumo:** quantas visitas, qual foi a última e quantos contratos diferentes já usaram essa máquina.
- **Identificação:** nome e categoria, editáveis.
- **Histórico de visitas:** cada atendimento com data, horário, duração e o contrato usado.
- **Histórico de peças:** as peças trocadas, com data e contrato — incluindo as fotos de antes e depois (capítulo 6).
- **Abrir Lançamentos:** leva direto ao módulo de visitas do cliente.

[IMAGEM — p25: O detalhe da máquina — resumo, identificação, histórico de visitas e histórico de peças.]

## 4.5 Onde ficam as fotos, afinal

Esta é a dúvida mais comum, então vale ser explícito: **as fotos ficam no módulo Lançamentos, dentro da peça, e não no módulo Equipamentos**. O equipamento mostra o histórico de peças da máquina — e, por ele, você chega às fotos — mas as fotos são anexadas na peça, dentro do lançamento. O motivo e o funcionamento completo estão no capítulo 6.

---

# Capítulo 5 — Lançamentos: registrar uma visita

**Menu: Lançamentos (2.º item do menu lateral).**

Lançamento é o registro do trabalho feito. Cada visita vira horas normais, extras ou especiais, e cada faixa tem o seu preço. Escolha o **cliente**, o **contrato** e o **mês**. O formulário fica à esquerda; a lista do mês, à direita.

[IMAGEM — p27: Um lançamento comum — entrada, saída, almoço de uma hora e a máquina em que o serviço foi feito.]

## Os campos do lançamento

| Campo | O que preencher |
|---|---|
| **Data** | O dia da visita. |
| **Tipo** | Cobrado, sem cobrança ou ausência (veja 5.8). |
| **Início e Fim** | O horário real de entrada e saída. |
| **Pausas** | Almoço e janta, quando houver (veja 5.5). |
| **Feriado** | Liga a classificação especial quando o dia é feriado. Se a data já estiver no calendário de feriados, o sistema classifica sozinho; a caixa serve para um feriado que não está no calendário. |
| **Equipamentos** | Quais máquinas foram atendidas. **Associe sempre a máquina**: sem ela, a visita fica "Sem máquina", a frota não ganha histórico e as peças não podem ser cadastradas (capítulo 6). |

Antes de salvar, o quadro **Como este total foi calculado** mostra a conta linha por linha. Use-o para conferir antes de gravar.

[IMAGEM — F22: A lista de dezembro de 2026 do Mercado Bom Dia com os três lançamentos: 02/12 e 04/12 sem cobrança (dentro do abono) e 09/12, 08h–12h, cobrada. A visita de 02/12 mostra a máquina Câmara Fria 1. Captura do painel.]

## 5.1 O mesmo horário em um feriado

Uma visita de quatro horas em um dia comum vale pelas horas normais. No feriado, as mesmas quatro horas viram especiais, com o preço especial. Veja a diferença no quadro de cálculo.

[IMAGEM — p28: O lançamento salvo na lista do mês, com o valor calculado.]

[IMAGEM — p29: O mesmo horário em um dia de feriado — as horas viram especiais.]

## 5.2 Sábado e domingo

No sábado, as horas são classificadas como extras. No domingo, como especiais.

[IMAGEM — p30: Sábado — as horas são contabilizadas como extras.]

## 5.3 O mês completo

Com os lançamentos salvos, a lista da direita mostra o mês inteiro. Cada linha traz a data, a máquina, o tipo, o horário, o valor e três ações: **Peças** (abre o painel da visita), **Editar** e o botão de excluir.

[IMAGEM — p31: O mês com os três lançamentos e o total parcial.]

## 5.4 Como o sistema decide se a hora é normal, extra ou especial

O sistema não olha só o relógio: ele olha o **tipo de dia** e o **horário**. A ordem de prioridade é esta — o primeiro caso que valer decide tudo:

| Dia | Todas as horas viram |
|---|---|
| Feriado ativo | **Especiais**, em qualquer horário |
| Domingo | **Especiais**, em qualquer horário |
| Sábado | **Extras**, em qualquer horário |
| Dia de semana | Depende do horário: normal, extra ou especial, conforme as faixas da vigência |

Em um dia de semana, cada minuto trabalhado cai em uma faixa e é contado separadamente. Por isso uma visita de 08:00 às 19:00 gera horas normais até o fim da faixa normal e horas extras no que passar dela. E uma visita que começa antes das 08:00 gera horas especiais no começo: por exemplo, uma visita de 07:30 às 12:00 tem 30 minutos especiais e 4 horas normais.

## 5.5 Almoço e janta

As pausas são descontadas do tempo total. O almoço desconta primeiro das horas **normais**; a janta, primeiro das **extras**. Quando aquele tipo de hora não existe na visita, o desconto vai para a faixa disponível. Esse detalhe parece pequeno, mas muda o valor: descontar uma hora de almoço das horas normais é diferente de descontar das especiais, porque cada faixa tem um preço. O quadro de cálculo mostra exatamente de onde a hora foi retirada.

A duração padrão da pausa é de **60 minutos**. A documentação do projeto prevê pausas com minutos variáveis por lançamento (em vez de 1 hora fixa) em uma próxima versão — enquanto isso não estiver no painel, vale a regra de 60 minutos descrita aqui. A conta sempre fecha: horas normais + extras + especiais = horas líquidas trabalhadas.

## 5.6 A anatomia do valor de uma visita

O painel **Como este total foi calculado** desmonta a conta em quatro linhas: quanto é hora normal, quanto é extra, quanto é especial e quanto é peça. Ele existe para você conferir sem refazer nada à mão e para explicar o valor ao cliente quando ele perguntar.

Dois exemplos com as tarifas reais dos contratos:

- **Mercado Bom Dia, 09/12, 08h–12h:** 4 horas normais x R$ 180,00 = **R$ 720,00**. É a única visita cobrada de dezembro em horas; as outras duas estavam dentro do abono.
- **Mercado Bom Dia, 02/12:** horas dentro do abono (R$ 0,00) + peça Resistência da câmara R$ 120,00 = **R$ 120,00** de material.
- **Padaria Aurora (exemplo):** 4 horas normais x R$ 200,00 = R$ 800,00 + uma peça de R$ 85,00 = **R$ 885,00**.

O arredondamento é feito visita por visita, para centavos, e só depois os valores são somados no fechamento do mês.

## 5.7 Visitas que atravessam a meia-noite

Quando a visita cruza a meia-noite (por exemplo, das 23:00 às 02:00), o sistema divide a duração em duas partes: do início até as 24:00, valem as regras do primeiro dia; da 00:00 ao fim, valem as regras do dia seguinte. Isso importa quando a sexta à noite vira sábado, ou o sábado à noite vira domingo ou feriado. A vigência usada é a da data de início da visita.

### 5.7.1 Visita com mais de 12 horas: o painel pede para conferir

Se o tempo entre a entrada e a saída passar de **12 horas brutas**, o painel mostra uma janela chamada **Atendimento longo** antes de salvar. Horas brutas são o tempo inteiro entre a entrada e a saída, antes de descontar almoço ou janta.

A janela mostra a data e a hora em que a visita começa, a hora em que termina, se o fim é no mesmo dia ou no dia seguinte (com a data) e a duração total. Por exemplo, uma visita que começa às 12:00 e termina às 08:00 do dia seguinte dura 20 horas brutas, então o painel pede para conferir.

Confira a data e os horários. Se estiverem certos, confirme para salvar. Se você cancelar, nada é salvo e pode corrigir o lançamento. É só um aviso para evitar erro de digitação: não é um limite do sistema e uma visita longa de verdade pode ser salva depois da confirmação.

Uma visita de exatamente 12 horas não mostra esse aviso. Lançamentos de **Ausência** também não mostram, porque não houve atendimento.

## 5.8 Os três tipos de lançamento

| Tipo | Horas calculadas | Valor | Quando usar |
|---|---|---|---|
| **Cobrado** | Sim (normal / extra / especial) | Horas x tarifa (+ peças) | A visita normal de trabalho. |
| **Sem cobrança** | Registrado, sem valor | R$ 0,00 | Visita incluída no abono, garantia ou retorno. Informe o motivo: *Incluso no contrato*, *Garantia/Retorno* ou *Sem cobrança*. |
| **Ausência** | 0 | R$ 0,00 | O cliente faltou ou não houve atendimento. Fica registrado como ocorrência, sem gerar horas nem cobrança. |

Em dezembro de 2026, as visitas de 02/12 e 04/12 do Mercado Bom Dia são **Sem cobrança** (dentro do abono) e a de 09/12 é **Com cobrança**. É assim que o resumo do mês chega a "Lançamentos 3, Com cobrança 1, Sem cobrança 2".

## 5.9 Corrigir enquanto o mês está aberto

Cada visita tem o botão **Peças**, além de **Editar** e excluir. Enquanto o mês não for fechado, tudo pode ser corrigido. Depois do envio para conferência, o mês congela (capítulo 7). Se precisar corrigir um mês fechado, reabra o fechamento com um motivo registrado (capítulo 7.9).

> **Regra de ouro:** lance a visita no mesmo dia, com o horário real. O sistema calcula o que foi trabalhado, sem cobrar o tempo que não existiu — e sem inventar horas que não foram registradas.

---

# Capítulo 6 — Peças e fotos: a prova do serviço

**Menu: Lançamentos (2.º item) -> botão Peças na linha da visita.**

Toda peça trocada tem um custo e pertence a uma visita. A peça é a prova do que foi feito: fica guardada com o mês e não muda depois do fechamento. Cada peça pode ter até **5 fotos de antes e 5 de depois**.

## 6.1 Onde a peça é cadastrada

As peças **não ficam em Equipamentos**: ficam aqui, em Lançamentos, dentro da visita. O motivo é que a peça prova um trabalho feito numa data, com um custo e um atendimento — ela pertence à visita, não à máquina em abstrato. Por isso o caminho começa sempre pela visita.

**Passo 1 — associe a máquina ao lançamento.** Sem máquina associada, o botão de peças fica desabilitado e o painel mostra: *"Associe uma máquina ao lançamento para adicionar peças"*. A visita de 02/12 do Mercado Bom Dia já tem a **Câmara Fria 1** associada, por isso aceita peças.

**Passo 2 — clique em Peças na linha da visita.** Preencha o formulário com os campos que o painel mostra:

| Campo | O que preencher |
|---|---|
| **Descrição** | O nome da peça (ex.: resistência, disjuntor, correia). |
| **Quantidade** | Quantas unidades foram usadas. |
| **Preço unitário** | O custo de cada unidade. |
| **Desconto** | Desconto aplicado, se houver. |
| **Total** | Calculado a partir de quantidade, preço e desconto. |
| **Máquina** | A máquina que recebeu a peça (ex.: Câmara Fria 1). |
| **Observações** | O que foi feito na visita. |

[IMAGEM — p34: Cadastrando a peça: nome, custo, máquina e observação. Depois de salvar, cada peça ganha um quadro com dois lados: Antes · 0/5 e Depois · 0/5.]

## 6.2 Um exemplo real: a peça da visita de 02/12/2026

Na visita de 02/12/2026 do Mercado Bom Dia existe hoje uma peça cadastrada:

| Dado | Valor |
|---|---|
| Peça | Resistência da câmara |
| Custo | R$ 120,00 (1 unidade) |
| Origem | Reposição — Estoque |
| Máquina | Câmara Fria 1 |
| Observação | Resistência substituída durante a visita de 02/12 |
| Fotos | Antes (1/5) e Depois (1/5) — 2 fotos no total |

[IMAGEM — F26: O painel de Peças da visita de 02/12 com a peça "Resistência da câmara", R$ 120,00, máquina Câmara Fria 1, e o visor de fotos com Antes (1/5) e Depois (1/5). Captura do painel.]

## 6.3 As fotos de antes e depois

Cada peça ganha um quadro com dois lados: **Antes · 0/5** e **Depois · 0/5**. Cada lado aceita até 5 fotos. Quando há foto anexada, o contador sobe: com 1 foto de cada lado, o quadro mostra **Antes (1/5)** e **Depois (1/5)**, cada um com **"4 disponível(is)"**, e a miniatura da foto aparece dentro do próprio quadro.

Os botões de cada lado são **"Adicionar foto (Antes)"** e **"Adicionar foto (Depois)"**, com campo de arquivo e o texto **"Fotos JPG/PNG até 5 MB cada"**. Cada foto tem o seu botão **Excluir (×)**, para apagar só aquela foto.

[IMAGEM — p36: A mesma peça depois de anexar as duas fotos: contagem 1/5 em cada lado e um botão de excluir por foto. Abaixo, o formulário "Adicionar peça" com Nome, Custo, Máquina e Observações. (exemplo da Padaria Aurora).]

[IMAGEM — p35: As duas fotos anexadas à peça, com o contador em 1/5 de cada lado e o botão de excluir por foto.]

**O que as fotos devem mostrar:**

| Foto | O que deve mostrar |
|---|---|
| **Antes** | O problema como foi encontrado: a peça queimada, o vazamento, o desgaste, a fiação comprometida. |
| **Depois** | O mesmo ponto já corrigido: a peça nova instalada, limpa e testada. |

Exemplo: **Antes** — resistência carbonizada pelo excesso de calor. **Depois** — peça nova instalada e testada no local.

[IMAGEM — p37a: Antes — resistência carbonizada pelo excesso de calor. Foto real.]

[IMAGEM — p37b: Depois — peça nova instalada e testada no local. Foto real.]

### Subir e excluir uma foto

Clique em **Adicionar foto (Antes)** ou **Adicionar foto (Depois)** e escolha o arquivo: o contador sobe na hora e a miniatura aparece dentro do próprio quadro. Para apagar só uma foto, clique no **Excluir (×)** dela: o contador volta a baixar e as outras fotos não mudam. Subir e excluir só funcionam enquanto o mês está em rascunho (veja a regra abaixo).

### A regra que trava tudo: o mês precisa estar em rascunho

Peças e fotos só podem ser alteradas enquanto o mês está em **rascunho**. Quando o mês **não** está em rascunho, o painel mostra o aviso:

> "O mês não está em rascunho. Reabra o fechamento para alterar peças ou fotos."

E todos os botões — adicionar foto, excluir foto, editar e excluir peça, e o formulário de nova peça — ficam **desabilitados**. Isso não é um erro: é a trava que garante que a fatura e o que foi mostrado ao cliente sejam a mesma coisa. Para corrigir qualquer coisa num mês enviado, reabra o fechamento com um motivo registrado (capítulo 7.9) e envie de novo depois.

### Uma limitação real: a foto não amplia

Ao clicar na miniatura da foto, **nada acontece**: não abre janela ampliada, lightbox ou visualizador. As fotos só são vistas em miniatura, dentro da própria tela de Peças. Se precisar ver um detalhe da foto, abra o arquivo original fora do painel. Esta limitação vale para os dois lados, Antes e Depois.

## 6.4 Como as peças entram no cálculo

O valor de uma visita tem duas partes: as **horas trabalhadas**, calculadas pela vigência do contrato, e o **custo das peças**, somado por inteiro. A conta fica assim:

**Total da visita = horas normais x preço normal + horas extras x preço extra + horas especiais x preço especial + soma das peças**

Exemplo real (Mercado Bom Dia, dezembro de 2026): abono R$ 800,00 + visita de 09/12, 4 horas normais x R$ 180,00 = R$ 720,00 + peça da visita de 02/12, R$ 120,00 = **R$ 1.640,00**.

Exemplo (tarifas da Padaria Aurora): 4 horas normais (R$ 800,00) + resistência de R$ 85,00 = **R$ 885,00**.

No fechamento, o quadro **Como este total foi calculado** separa as duas coisas. Assim você vê quanto veio de mão de obra e quanto veio de material, sem precisar refazer a conta.

[IMAGEM — p38: O detalhamento do fechamento separa as horas do serviço e o custo das peças.]

## 6.5 Regras de arquivo

- Só são aceitos **JPEG e PNG**, de até **5 MB por arquivo** (o texto que aparece no painel é "Fotos JPG/PNG até 5 MB cada").
- O sistema confere o **conteúdo real do arquivo**, não só o nome: um PDF renomeado para `.jpg` é recusado. Converta para JPEG ou PNG de verdade e tente de novo.
- Peças e fotos só podem ser alteradas enquanto o mês está em **rascunho**. Depois do envio para conferência, elas ficam congeladas junto com o resto do mês.
- A foto é a prova visual, mas quem entra no valor é o **custo da peça**. A foto não tem valor em reais.
- Cada peça pode ter no máximo **5 fotos de antes e 5 de depois**. Com 1 foto de cada lado, o quadro mostra 1/5 e "4 disponível(is)".

---

# Capítulo 7 — Fechamento: do rascunho ao pagamento

**Menu: Fechamento (5.º item do menu lateral).**

Fechar o mês é transformar as visitas em uma cobrança. O caminho tem **quatro estados** e cada mudança fica registrada no histórico. Escolha o cliente e o mês. A tela mostra o total e o botão para criar o rascunho.

[IMAGEM — F28: A tela de Fechamento do Mercado Bom Dia, 12/2026, em Enviado, total R$ 1.640,00, com os botões "Marcar como faturado", "Abrir PDF A4" e "Resumo para WhatsApp", e o campo "Reabrir com motivo registrado" com o botão "Reabrir". Captura do painel.]

> O fechamento tem **quatro estados**: **DRAFT (Rascunho), SENT (Enviado), BILLED (Faturado) e PAID (Pago)**.

## 7.1 Criar o rascunho

O rascunho congela os lançamentos do mês: a partir daqui, o total não muda sozinho. É a hora de revisar.

[IMAGEM — p39: A tela de fechamento antes de criar o rascunho do mês. (exemplo da Padaria Aurora, total R$ 3.721,00).]

[IMAGEM — p40: O rascunho criado — o mês congela os lançamentos e mostra o total.]

## 7.2 Enviar para conferência

O envio libera o registro da fatura externa. A fatura externa é o documento oficial emitido pela **Receita Federal** — a RMA não emite a fatura e não envia fatura ao cliente pelo sistema. O que o sistema faz é calcular o valor esperado, guardar a referência da fatura externa e comparar os dois. O PDF que o sistema gera é um **documento interno de cobrança** ("espelho interno"), para controle da RMA, e pode ser enviado ao cliente pelo WhatsApp se o operador escolher — ele não é uma nota fiscal.

O botão usado para enviar é **"Enviar para conferência"**.

[IMAGEM — p41: O mês enviado para conferência, à espera da fatura externa.]

## 7.3 Registrar a fatura externa

Informe o número, o total e a data de emissão. O sistema compara o total da fatura com o total apurado e mostra a diferença, se houver. Não há recálculo automático, e o que acontece depende do lado da diferença:

- **Fatura igual ao total apurado:** tudo confere, e o mês pode ser marcado como faturado.
- **Fatura menor que o total apurado:** ela fica registrada como evidência, mas o mês **não** pode ser marcado como faturado nem pago enquanto faltar valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo.
- **Fatura maior que o total apurado:** o painel avisa a diferença para você conferir, mas não bloqueia. A fatura externa continua sendo o valor oficial a cobrar, e o mês pode ser faturado e pago por esse valor.

Veja também o exemplo resolvido em 7.8.

[IMAGEM — p42: Registrando a fatura externa.]

## 7.4 Marcar como faturado

Com a fatura registrada, o mês passa para faturado e o pagamento é liberado.

[IMAGEM — p43: O mês faturado, com o pagamento liberado.]

## 7.5 Registrar o pagamento

O pagamento é sempre manual: ele acontece fora do sistema, no banco, e você registra o que recebeu. Informe o valor recebido, o CNPJ do pagador e uma referência PIX única. Depois, confirme.

[IMAGEM — p44: Registrando o pagamento manual, com o CNPJ do pagador e a referência PIX.]

[IMAGEM — p45: O mês pago e encerrado.]

**Pago é o fim do caminho.** O mês fica congelado, com a fatura, o pagamento e todo o histórico de quem fez o quê. Se precisar corrigir algo, é possível reabrir com um motivo registrado (7.9).

## 7.6 Os quatro estados de um mês

| Estado | O que significa | O que dá para fazer |
|---|---|---|
| **DRAFT — Rascunho** | O mês foi aberto e congela os lançamentos. | Revisar, corrigir visitas, peças e fotos. |
| **SENT — Enviado** | O mês foi para conferência. | Registrar a fatura externa; reabrir com motivo. |
| **BILLED — Faturado** | A fatura externa foi registrada. | Registrar o pagamento recebido. |
| **PAID — Pago** | O pagamento foi confirmado. | Emitir o PDF interno, enviar o resumo ao cliente, reabrir com motivo. |

Em dezembro de 2026, o mês do Mercado Bom Dia está **Enviado (SENT)**, total **R$ 1.640,00**. Na tela aparecem os botões **"Marcar como faturado"**, **"Abrir PDF A4"** e **"Resumo para WhatsApp"**, além do campo **"Reabrir com motivo registrado"** com o botão **"Reabrir"**. Não há botão "Cancelar envio" nessa tela.

## 7.7 Por que o pagamento precisa de CNPJ e referência PIX

O pagamento é registrado à mão porque ele acontece fora do sistema, no banco. Para que o registro sirva de comprovante, ele pede três coisas: o **valor recebido**, o **CNPJ do pagador** e uma **referência PIX única**. O valor precisa ser o total da fatura — o sistema não aceita pagamento parcial nem arredondado. O CNPJ precisa ser o mesmo do cliente. E a referência não pode repetir: se alguém tentar usar a mesma referência duas vezes, o sistema recusa, porque aquilo indicaria um pagamento duplicado.

| Regra | Motivo |
|---|---|
| Valor igual ao total da fatura | Evita registrar como pago um valor que o cliente ainda deve. |
| CNPJ do pagador = CNPJ do cliente | Garante que o dinheiro veio de quem devia pagar. |
| Referência PIX única | Impede contabilizar o mesmo comprovante duas vezes. |

Quando a fatura externa difere do total apurado, o sistema mostra a diferença em reais e registra a divergência, que também aparece no centro de notificações. Se a fatura for **menor**, o mês fica bloqueado: não dá para marcar como faturado nem registrar o pagamento enquanto faltar valor a cobrar. Se a fatura for **maior**, não há bloqueio: confira os valores e siga, porque a fatura externa é o valor oficial a cobrar.

## 7.8 Exemplo resolvido: a fatura externa veio diferente — Padaria Aurora, 12/2026

Este é um caso real, visto no Histórico. Use-o como modelo sempre que uma fatura divergir:

| Dado | Valor |
|---|---|
| Cliente e mês | Padaria Aurora, 12/2026 |
| CNPJ | 11222333000181 |
| Total calculado pelo sistema | **R$ 3.721,00** |
| Fatura externa (NF 2026-12-001) | **R$ 3.636,00** |
| Diferença | **R$ 85,00 a menos na fatura** (R$ 3.721,00 − R$ 3.636,00) |
| Vencimento | 19/01/2027 |
| Situação | **Pago** em 04/12/2026, antes da regra atual. Hoje, com a fatura R$ 85,00 menor, o painel não deixaria marcar como faturado nem pagar até a fatura ser corrigida ou o cálculo ser refeito |

**Passo a passo para resolver:**

1. **Não corrija o total calculado à mão.** O sistema não deixa você digitar outro total por cima: ele mostra a diferença e registra a divergência. Isso é proposital.
2. **Compare linha por linha.** Abra o detalhamento do fechamento e confira: as visitas e os horários, as horas por faixa (normal / extra / especial), as peças e seus custos, e qual vigência valia na data de cada visita.
3. **Liste as hipóteses e teste uma por uma:**
   - Uma peça contada de um lado só. *(Pista, não conclusão: R$ 85,00 é exatamente o valor da resistência do exemplo do capítulo 6. Confira primeiro se há uma peça de R$ 85,00 em apenas um dos lados.)*
   - Uma visita com o tipo errado (cobrada de um lado, sem cobrança do outro).
   - Uma vigência que começou no meio do mês, com parte do mês em um preço e parte em outro.
   - Arredondamento: cada visita é arredondada para centavos e só depois somada — diferenças de centavos vêm daí, mas R$ 85,00 não é arredondamento.
4. **Decida quem está certo.** Se a fatura externa estiver errada, peça ao contador a correção da fatura. Se o cálculo do sistema estiver errado, reabra o fechamento com motivo (7.9), corrija o lançamento e feche de novo.
5. **Registre a fatura corrigida.** A divergência some e a notificação é resolvida.
6. **Nunca registre um pagamento por um valor diferente.** O pagamento é integral e precisa ser igual ao total da fatura. Se os valores não batem, resolva a divergência primeiro e só depois registre o pagamento.

[IMAGEM — F35: O detalhe do mês da Padaria Aurora, 12/2026 (aberto a partir do Histórico), Pago, Total R$ 3.721,00, Normal 03h00, Extra 06h00, Especial 04h00, 14h00 registradas (parte 1 de 3). Captura do painel.]

[IMAGEM — F35b: O detalhamento do cálculo (parte 2 de 3): faixas (Normal 180 min x R$ 200,00/hora = R$ 600,00; Extra 360 min x R$ 286,00/hora = R$ 1.716,00; Especial 240 min x R$ 330,00/hora = R$ 1.320,00) e as visitas 01/12 (R$ 600,00), 05/12 (R$ 1.716,00) e 08/12 (R$ 1.320,00); Total do mês R$ 3.721,00. Captura do painel.]

[IMAGEM — F35c: Fatura externa e pagamento (parte 3 de 3): Fatura externa NF 2026-12-001, R$ 3.636,00, emitida em 20/12/2026, vencimento 19/01/2027, diferença de R$ 85,00 ("fatura externa R$ 3.636,00 · total apurado R$ 3.721,00"); pagamento manual via PIX, R$ 3.636,00, PIX-2026-12-001, pagador 11.222.333/0001-81, "Pago via PIX no dia 20". Captura do painel.]

## 7.9 Reabrir com motivo

Se precisar corrigir um mês fechado ou pago, reabra o fechamento **com um motivo registrado**. O motivo fica no histórico e explica por que o mês voltou atrás. O pagamento já registrado é preservado no histórico, mas o mês volta a permitir correções. Ao fechar de novo, pode ser necessário confirmar o histórico de pagamentos antes de registrar outro.

Exemplo: para corrigir uma peça da visita de 02/12, reabra o mês com o motivo **"Correção de peça na visita de 02/12"**. O motivo fica registrado no histórico do mês, junto com a mudança de situação (Enviado → Rascunho). Depois da correção, envie o mês de novo com **"Enviar para conferência"** — essa mudança também fica registrada no histórico.

---

# Capítulo 8 — Contratos com abono e mensal fixo

**Menu: Parâmetros (contratos) e Fechamento (cobrança do mês).**

## 8.1 O contrato com abono — Mercado Bom Dia

No contrato com abono, o cliente paga um valor mensal e tem um número de visitas incluídas. As primeiras visitas do mês entram sem cobrança; a partir da terceira, cada uma é cobrada pela tarifa.

[IMAGEM — p47: No contrato com abono, as duas primeiras visitas do mês entram incluídas e a terceira é cobrada à parte.]

Dezembro de 2026, na prática:

| Visita | Tratamento | Valor |
|---|---|---|
| 02/12, 08h–10h | Incluída no abono (horas R$ 0,00) + peça Resistência da câmara | R$ 120,00 (só a peça) |
| 04/12, 08h–10h | Incluída no abono | R$ 0,00 |
| 09/12, 08h–12h | Cobrada: 4 horas normais x R$ 180,00 | R$ 720,00 |
| **Abono mensal** | | **R$ 800,00** |
| **Total do mês** | | **R$ 1.640,00** |

No fechamento, o total é o abono mensal mais as visitas que passaram do limite, mais as peças:

**Total = abono mensal + visitas cobradas após as incluídas + peças**

[IMAGEM — p48: O fechamento do contrato com abono — valor mensal mais a visita excedente.]

A ordem das visitas é a ordem das datas. Se houver duas no mesmo dia, vale a ordem em que foram lançadas.

## 8.2 O contrato por hora — Padaria Aurora

Sem abono e sem visitas incluídas: cada visita cobrada é calculada pelas horas trabalhadas desde a primeira visita, com as tarifas da vigência (Normal R$ 200,00, Extra R$ 286,00, Especial R$ 330,00). É o modelo mais simples: se não há visita, não há cobrança de horas.

## 8.3 O contrato mensal fixo

No mensal fixo, o cliente paga um valor mensal e as visitas comuns já estão incluídas. Os serviços extras são cobrados à parte — e cada lançamento precisa dizer se é **incluído** ou **extra**. O sistema não adivinha: o operador escolhe o tratamento ao criar ou editar o lançamento.

**Total = mensalidade fixa + serviços extras + peças**

**Nota:** o tipo mensal fixo está previsto na documentação do projeto. Confirme na tela de criação de contrato se a opção já aparece; se não aparecer, este modelo ainda não está disponível no painel.

---

# Capítulo 9 — Notificações

**Menu: sino no topo de todas as telas.**

O sino no topo avisa quando algo precisa de atenção: pagamento atrasado, vencimento próximo, fatura divergente ou contrato sem fechamento no mês anterior.

Em dezembro de 2026 havia **2 notificações não lidas**, as duas do mesmo tipo:

| Aviso | Cliente | Mês |
|---|---|---|
| Contrato sem fechamento | Padaria Aurora | 11/2026 |
| Contrato sem fechamento | Mercado Bom Dia | 11/2026 |

Cada aviso oferece dois botões: **Abrir contrato** (leva ao contrato para resolver) e **Dispensar** (marca como tratado).

[IMAGEM — F38: O centro de notificações aberto com os dois avisos de "Contrato sem fechamento" de 11/2026 — Mercado Bom Dia e Padaria Aurora — cada um com os botões Abrir contrato e Dispensar. Captura do painel.]

[IMAGEM — p49: O centro de notificações, com o aviso de fatura divergente do mês fechado.]

## O que cada aviso quer dizer

| Aviso | O que aconteceu | O que fazer |
|---|---|---|
| Contrato sem fechamento | O mês anterior não foi fechado para aquele contrato. | Abra o contrato, confira os lançamentos e crie o rascunho do fechamento. |
| Fatura divergente | O total da fatura externa é diferente do total apurado. | Siga o exemplo resolvido do capítulo 7.8. |
| Pagamento pendente / vencimento próximo | Um mês fechado ainda não foi pago e o vencimento está perto ou passou. | Confira o pagamento com o cliente e registre-o (capítulo 7.5). |

Cada aviso diz o que aconteceu e oferece o caminho: abrir o fechamento ou abrir o contrato. Quando o assunto já foi tratado, clique em **Dispensar**.

[IMAGEM — p50: Um aviso pode ser dispensado quando já foi tratado.]

O aviso volta a aparecer se a situação continuar valendo no próximo mês. Dispensar não altera nenhum valor.

---

# Capítulo 10 — Histórico

**Menu: Histórico (6.º item do menu lateral).**

O **Histórico** guarda todos os meses fechados, de todos os clientes, com a fatura e a situação do pagamento. É a memória do projeto. É diferente do Fechamento: o Fechamento é a tela de trabalho do mês atual; o Histórico é o arquivo global, com filtros, e a tela de gestão da cobrança.

Em dezembro de 2026, o Histórico tem dois registros:

| Cliente | Mês | Total calculado | Fatura externa | Situação |
|---|---|---|---|---|
| Padaria Aurora | 12/2026 | R$ 3.721,00 | NF 2026-12-001, R$ 3.636,00 (diferença R$ 85,00) | Pago (04/12/2026) |
| Mercado Bom Dia | 12/2026 | R$ 1.640,00 | Sem fatura externa | Pendente |

[IMAGEM — F41: O Histórico com os filtros e os dois meses de 12/2026: Padaria Aurora (Pago, R$ 3.721,00 vs. NF R$ 3.636,00) e Mercado Bom Dia (Pendente, R$ 1.640,00, sem fatura externa). Captura do painel.]

## O que cada linha mostra

Cada linha é um contrato em um mês, com: cliente, tipo de contrato, total calculado, número e total da fatura externa, data de vencimento, situação do pagamento e data do pagamento.

## Filtros

Os filtros por cliente, ano, contrato, mês, tipo de contrato e pagamento ajudam a encontrar qualquer mês. Procure pelo cliente ou pelo CNPJ quando não lembrar o mês exato.

## O que dá para fazer em um mês do Histórico

Abra um mês para ver as visitas, a fatura, o pagamento e as ações disponíveis: abrir o mês e a cobrança, baixar o PDF interno, compartilhar pelo WhatsApp, marcar como pago (pagamento integral), reabrir com motivo e ver o histórico do cliente, das máquinas e das peças.

[IMAGEM — p51: O Histórico reúne todos os meses fechados, com fatura e situação de pagamento.]

[IMAGEM — p52: Abrindo um mês do histórico para ver as visitas, a fatura e o pagamento.]

---

# Capítulo 11 — Lixeira

**Menu: Lixeira (7.º item do menu lateral).**

Nada é apagado de imediato. Clientes e contratos removidos vão para a **Lixeira**, onde podem ser restaurados.

[IMAGEM — p53: A lixeira guarda os registros removidos e mostra quem os removeu.]

Ao restaurar, o registro volta com tudo o que tinha: o contrato mantém as suas vigências. Se o cliente estiver na lixeira, o contrato só pode ser restaurado depois dele. A ordem é sempre: primeiro o cliente, depois o contrato.

[IMAGEM — p54: Depois de restaurar, o contrato volta com as vigências preservadas.]

A Lixeira também guarda a **auditoria**: o registro de quem fez o quê. A auditoria registra também os eventos de foto de peça (`part.photo_added`): cada foto anexada deixa um registro no sistema, além de aparecer no visor da peça (capítulo 6.3).

**Esvaziar a lixeira é definitivo.** Antes de excluir de vez, o sistema cria um backup automático do banco. Ainda assim, trate essa ação com cuidado. O histórico financeiro e as peças dos meses fechados são preservados: esvaziar a lixeira não apaga cobranças históricas.

---

# Capítulo 12 — Minha conta

**Menu: Minha conta (8.º item do menu lateral).**

## O que a tela mostra

- **Nome:** Ronaldo
- **E-mail:** rmasolucoes@outlook.com.br
- **Editar dados:** Nome completo e E-mail, com botão **"Salvar dados"** (a senha atual só é pedida quando você altera o e-mail)
- **Alterar senha:** troca a senha de acesso (ao alterar, todas as sessões abertas são encerradas)
- **Verificação em duas etapas:** hoje **Desativada**, com botão **"Ativar verificação em duas etapas"** e código de 6 dígitos do aplicativo autenticador

A tela mostra só isso: não há data de criação da conta, papel, lista de sessões abertas nem zona de perigo com exclusão de conta.

[IMAGEM — p55: A área de Minha conta: dados de acesso com alteração de nome e e-mail, alteração de senha e a seção "Verificação em duas etapas" (Desativada).]

## Editar dados

Altere o nome completo ou o e-mail e clique em **Salvar dados**. A senha atual só é pedida quando o e-mail muda: é uma confirmação de que é você mesmo fazendo a troca.

## Verificação em duas etapas (2FA)

A verificação em duas etapas está **Desativada**. Para ativar, clique em **"Ativar verificação em duas etapas"** e informe o código de 6 dígitos gerado pelo aplicativo autenticador. Com ela ativa, entrar no painel passa a pedir, além da senha, o código do aplicativo. Enquanto a verificação está desativada, a tela não mostra códigos de recuperação.

## Senha

Use **Alterar senha** para criar ou trocar a sua senha. Ao alterar a senha, todas as sessões abertas são encerradas. É preciso entrar novamente.

## Esqueci a senha

Se esquecer a senha, ela precisa ser redefinida pelo responsável técnico do sistema. Não existe, no painel, um caminho de recuperação por conta própria. O contato do responsável técnico está no Apêndice C.

---


# Capítulo 13 — Suporte e a mascote: ajuda sem sair da tela

**Menu: Suporte (9.º e último item do menu lateral). A mascote fica flutuando no canto da tela, em todos os módulos.**

[IMAGEM — F47: A mascote da Central Noturna, o manômetro simpático que acompanha você em todas as telas.]

O painel tem um cantinho de ajuda: o módulo **Suporte** e a **mascote**. A ideia é simples: quando bater uma dúvida no meio do trabalho, você não precisa parar tudo, procurar um telefone ou adivinhar onde fica um botão. A ajuda está dentro do próprio painel.

## O módulo Suporte: o que tem lá

Clique em **Suporte**, o último item do menu lateral. Você vai encontrar três cartões:

- **Suporte técnico:** quem fez o sistema e como falar com ele. Tem um botão para enviar e-mail e outro para abrir a página profissional dele.
- **Guia da Central Noturna:** é este guia, em PDF. Clique em **Baixar guia em PDF** para guardar uma cópia no seu computador ou celular e ler quando quiser, mesmo sem abrir o painel. O arquivo baixado é sempre a versão mais nova que acompanha o painel.
- **Mascote:** aqui você mostra ou esconde a mascote e pode dar um nome a ela, do seu jeito. O nome aparece quando você conversa com ela.

Quem administra o painel também vê, nessa tela, a configuração do ajudante inteligente (o DeepSeek, explicado mais abaixo). Se você só opera o painel, não precisa mexer nisso: a mascote, o tutorial e as respostas sobre a tela funcionam mesmo sem esse ajudante ligado.

## A mascote: onde ela fica e como mexer nela

A mascote é o manômetro sorridente que fica flutuando no canto da tela. Ela aparece em **todos os módulos**: Visão geral, Lançamentos, Fechamento e assim por diante. De vez em quando, quando você está parado lendo, ela faz uma gracinha — olha o relógio, limpa o visor, boceja. É só para fazer companhia; nada disso muda o seu trabalho.

- **Abrir a conversa:** clique nela. Abre uma janelinha de conversa, com um campo para escrever a sua pergunta.
- **Fechar:** clique no botão **Fechar** da janelinha, ou clique na mascote de novo.
- **Mudar de lugar:** se ela estiver na frente de alguma coisa, arraste com o mouse (ou com o dedo, no celular) para outro canto. Ela lembra onde você deixou. Com o teclado, dá para mover com as setas.
- **Esconder:** se preferir trabalhar sem ela, vá em **Suporte**, cartão **Mascote**, e desligue. Para trazer de volta, é só ligar no mesmo lugar.

## Perguntar sobre a tela em que você está

Na janelinha de conversa, escreva a dúvida com as suas palavras, por exemplo: "onde registro uma visita?" ou "como baixo o guia?". A mascote responde em português, de forma curta, e muitas vezes mostra um botão **Mostrar**. Quando aquilo é um módulo, por exemplo **Mostrar Lançamentos**, ela leva você direto para esse módulo. Quando é um botão ou campo da tela, ela aponta com o bracinho exatamente onde fica. Se houver um pagamento pendente bloqueando a troca de tela, ela avisa e não troca de módulo.

A única coisa que ela faz por você é **trocar de módulo quando você pede**. Ela não salva, não apaga, não clica nos botões de trabalho, não fecha mês e não manda mensagem para cliente. Quem decide e executa o trabalho é sempre você. Isso é de propósito, para nada acontecer sem você perceber.

## O tutorial guiado: ela mostra o caminho

Se você quer aprender uma tela do começo, peça o tutorial: escreva **/tuto** na conversa, toque no botão de comandos (a barrinha ao lado do campo de pergunta) e escolha **Tutorial do módulo**, ou vá em **Suporte**, clique em **Ajuda** e depois em **Ver tutorial guiado**.

O tutorial anda passo a passo: a cada passo, a mascote aponta o botão ou o campo da vez e explica para que serve. Você avança com **Seguinte**, volta com **Anterior** e sai quando quiser com **Sair do tutorial**. De vez em quando ela mesma oferece o tutorial da tela em que você está; se não quiser, toque em **Agora não** e ela não insiste.

## O modo livre: quando a pergunta é mais aberta

As perguntas comuns são respondidas com o guia da própria tela, sem sair do painel. Para perguntas mais abertas, existe o **modo livre**: escreva **/livre** antes da pergunta, por exemplo: "/livre tenho alguma coisa pendente este mês?".

Nesse modo, um ajudante inteligente chamado DeepSeek ajuda a montar a resposta a partir das informações do sistema. Por isso, no pé da janelinha aparece um aviso explicando, em palavras simples, o que acontece: **o ajudante recebe só o sentido da sua pergunta e as informações do sistema; a sua pergunta, do jeito que você escreveu, não é enviada.** Se esse ajudante não estiver ligado, o modo livre fica indisponível — mas a conversa sobre a tela e o tutorial continuam funcionando normalmente.

Mesmo assim, vale o cuidado de sempre: **não escreva na conversa senhas, números de cartão, documentos pessoais nem dados sigilosos de clientes.** Para tirar dúvida sobre a tela, isso nunca é necessário.

## Baixar este guia

Para ter o guia sempre à mão: **Suporte** → cartão **Guia da Central Noturna** → **Baixar guia em PDF**. Guarde o arquivo onde for fácil de achar. Quando o painel for atualizado, baixe de novo para ficar com a versão mais nova.

## Quando falar com uma pessoa

A mascote resolve dúvida de "onde fica" e "como faz". Chame o suporte humano (contatos no Apêndice C) quando:

- você não conseguir entrar no painel, ou esquecer a senha;
- aparecer um erro que se repete, mesmo seguindo o guia;
- um número do fechamento não bater e você não encontrar o motivo;
- algo parecer errado nos dados de um cliente.

Ao pedir ajuda, conte qual cliente, qual mês e o que aparece na tela. Uma foto da tela ajuda a resolver bem mais rápido.

---

# Capítulo 14 — Rotina mensal, perguntas frequentes e glossário

**Menu: todos os módulos, em ordem de trabalho.**

## Rotina mensal

Seguindo esta ordem, o mês fecha sem surpresas.

| Quando | O que fazer |
|---|---|
| Todo dia | Registrar as visitas do dia, com horários reais, pausas e equipamentos. |
| Durante o mês | Lançar as peças e anexar as fotos de antes e depois (capítulo 6). |
| Fim do mês | Conferir a Visão geral do mês, criar o rascunho do fechamento e revisar o total. |
| Depois da conferência | Enviar para conferência e registrar a fatura externa com número, total e data. |
| No recebimento | Marcar como faturado e registrar o pagamento com CNPJ e referência PIX. |
| Antes do dia 5 | Abrir as Notificações e resolver o que estiver pendente. |
| Dia 1º | Conferir se o mês anterior foi fechado para todos os contratos — é o aviso "Contrato sem fechamento" do capítulo 9. |

## O que nunca fazer

- Nunca digite outro total por cima do total calculado: resolva a divergência (capítulo 7.8).
- Nunca registre pagamento parcial ou arredondado: o pagamento é integral e igual ao total da fatura.
- Nunca reutilize uma referência PIX: cada pagamento tem a sua.
- Nunca invente um CNPJ: sem CNPJ, o pagamento fica bloqueado até o número ser preenchido.
- Nunca esvazie a lixeira sem conferir o que há dentro.
- Nunca mude a data de um feriado: desative-o, se for o caso.
- Para encerrar uma sessão, use **Sair** no topo do painel.
- Nunca lance uma visita sem associar a máquina: a frota fica sem histórico e as peças ficam bloqueadas.
- Nunca altere peças ou fotos de um mês enviado sem reabrir o fechamento com motivo: o painel trava os botões por um motivo.

## Perguntas frequentes

### Cadastro e contratos

**Preciso de CNPJ para começar?**
Sim, para clientes novos. O CNPJ é o que permite conferir o pagamento depois. Se o cliente ainda não tiver, o cadastro pode existir, mas o pagamento fica bloqueado até o número ser preenchido.

**Posso ter dois contratos para o mesmo cliente?**
Pode, e é comum: um de manutenção mensal e outro de chamados avulsos, por exemplo. Cada contrato tem as suas próprias vigências e o seu próprio fechamento. Na tela de Parâmetros, cada contrato aparece com a data em que começou, para não confundir um com o outro.

**Mudei o preço da hora. E os meses antigos?**
Nada muda. Cadastre uma nova vigência com a data do reajuste. Os meses anteriores continuam com o preço da época, e as faturas já emitidas seguem válidas.

**Apaguei uma vigência errada.**
Enquanto não houver mês fechado usando aquela vigência, você pode excluir e cadastrar de novo. Se já houver mês fechado, o certo é cadastrar uma vigência nova com a data correta.

**O contrato tem abono e agora o cliente quer mais visitas incluídas.**
Edite o contrato e aumente as visitas incluídas. Os meses já fechados mantêm o que foi combinado na época.

**Qual é a diferença entre por hora, abono e mensal fixo?**
Por hora (Padaria Aurora): cada visita é cobrada pelas horas. Abono (Mercado Bom Dia): R$ 800,00 por mês + 2 visitas incluídas; a partir da terceira, cobra-se por hora, e as peças entram à parte. Mensal fixo: mensalidade cobre as visitas comuns; só os extras são cobrados à parte, com cada lançamento marcado como incluído ou extra. Veja o capítulo 8.

### Lançamentos e cálculo

**Por que a Visão geral de dezembro mostra R$ 1.640,00?**
É o Mercado Bom Dia: abono de R$ 800,00 + visita de 09/12, 4 horas x R$ 180,00 = R$ 720,00 + peça da visita de 02/12, R$ 120,00. As visitas de 02/12 e 04/12 estavam dentro do abono e valem R$ 0,00 de horas.

**Esqueci de lançar uma visita e o mês já está fechado.**
Reabra o fechamento com um motivo, lance a visita e feche de novo. A reabertura aparece no histórico do mês.

**O cliente trabalhou menos horas do que o combinado. Como registro?**
Lance a visita com o horário real. O sistema calcula o que foi trabalhado, sem cobrar o tempo que não existiu.

**O cliente faltou. Preciso cobrar?**
Use o tipo **Ausência**: ela fica registrada como ocorrência, não gera horas e não entra na cobrança.

**Fiz um serviço que não será cobrado.**
Use **Sem cobrança**. A visita fica no histórico, com valor zero, e não some do relatório. Informe o motivo: incluso no contrato, garantia/retorno ou sem cobrança.

**Por que o sábado ficou mais caro?**
Porque no sábado todas as horas são classificadas como extras. No domingo e em feriado, como especiais. É a regra do contrato, não um erro de conta.

**Esqueci de marcar o feriado no lançamento. E agora?**
O feriado é global: se a data estiver cadastrada e ativa, a visita já é calculada como especial, mesmo sem marcar nada. A caixa "Feriado" serve para o caso de um feriado que não está no calendário.

**O almoço não foi feito. Devo marcar?**
Não. Marcar almoço desconta uma hora. Se o técnico não parou, deixe desmarcado.

**Dois lançamentos no mesmo dia: pode?**
Pode. Cada visita tem o seu horário e é calculada separadamente.

**Cadastrei a máquina, mas ela aparece "Sem histórico". Por quê?**
Porque nenhuma visita foi registrada com aquela máquina. Associe a máquina no lançamento (capítulo 5) e o histórico passa a existir. A visita de 02/12 do Mercado Bom Dia, por exemplo, já tem a Câmara Fria 1 associada.

### Peças e fotos

**As fotos entram no valor?**
Não. Quem entra no valor é o **custo da peça**. A foto é a prova visual: ela mostra o problema e o resultado, e fica guardada junto da peça no histórico do mês.

**Não consigo adicionar peças. O botão está desabilitado. Por quê?**
Pode ser por dois motivos: (1) o lançamento está "Sem máquina" — associe uma máquina ao lançamento e o botão é liberado (capítulo 6.1); (2) o mês não está em rascunho — nesse caso o painel mostra o aviso "O mês não está em rascunho. Reabra o fechamento para alterar peças ou fotos." e todos os botões ficam travados até a reabertura (capítulo 6.3).

**Onde estão as fotos de antes e depois?**
Em **Lançamentos -> Peças**, dentro da peça: o quadro tem dois lados, **Antes** e **Depois**, cada um com contador de até 5 fotos. Na visita de 02/12 do Mercado Bom Dia, a peça "Resistência da câmara" mostra Antes (1/5) e Depois (1/5). Veja o capítulo 6.3.

**Quantas fotos posso anexar?**
Até cinco de antes e cinco de depois, por peça. Cada arquivo precisa ser JPEG ou PNG e ter no máximo **5 MB** — é o que o painel mostra ("Fotos JPG/PNG até 5 MB cada").

**O arquivo foi recusado mesmo sendo uma imagem.**
O sistema confere o conteúdo real do arquivo, não só o nome. Um PDF renomeado para `.jpg` é recusado. Converta para JPEG ou PNG de verdade e tente de novo.

**A mesma peça foi usada em duas visitas.**
Cadastre em cada visita. Cada peça fica presa ao atendimento em que foi usada, com a sua própria foto.

**Preciso anexar foto sempre?**
Não é obrigatório, mas é a melhor defesa em uma discussão com o cliente. Uma foto de antes e outra de depois respondem quase todas as dúvidas.

**Cliquei na foto e ela não ampliou. É defeito?**
É uma limitação conhecida do painel: clicar na miniatura não abre a foto ampliada. As fotos só são vistas em miniatura, na própria tela de Peças.

### Fechamento e pagamento

**Quantos estados tem o fechamento?**
Quatro: Rascunho (DRAFT), Enviado (SENT), Faturado (BILLED) e Pago (PAID). Não há quinto estado.

**Posso fechar o mês sem nenhuma visita?**
Sim. O fechamento existe também para registrar que não houve movimento.

**A fatura externa veio diferente do total calculado. E agora?**
Siga o exemplo resolvido do capítulo 7.8 (Padaria Aurora, 12/2026, diferença de R$ 85,00). Não corrija o total à mão. Se a fatura for menor que o total apurado, o mês não pode ser faturado nem pago até resolver; se for maior, confira os valores e siga, porque a fatura externa é o valor oficial a cobrar.

**O cliente pagou um valor diferente da fatura.**
O sistema não aceita pagamento parcial. Registre a diferença como uma nova fatura ou ajuste a fatura antes do pagamento.

**Emiti a fatura com o mês errado.**
Reabra o fechamento com motivo, corrija a fatura e envie de novo. O histórico guarda as duas etapas.

**O que acontece se eu reabrir um mês pago?**
O pagamento é preservado no histórico, mas o mês volta a permitir correções. Ao fechar de novo, pode ser necessário confirmar o histórico de pagamentos antes de registrar outro.

**Preciso emitir o PDF?**
É opcional. O PDF interno serve de conferência e de comprovante para enviar ao cliente pelo WhatsApp. Ele é um documento interno de cobrança, não uma nota fiscal.

### Erros e recuperação

**Apaguei um cliente por engano.**
Abra a Lixeira e restaure. Se o contrato também tiver sido removido, restaure o cliente primeiro e depois o contrato.

**Um feriado foi cadastrado errado.**
Desative o feriado: ele deixa de classificar novas horas como especiais. A data não pode ser alterada, para não bagunçar o histórico.

**Duas sessões editaram o mesmo feriado.**
A segunda recebe um aviso de que o dado mudou no meio do caminho e vê a lista atualizada. A alteração não é aplicada por cima da outra. O painel é de operador único (Ronaldo): não há papéis separados.

**A sessão caiu no meio do trabalho.**
Entre novamente. A sessão dura no máximo 8 horas. O que já foi salvo continua salvo; o que estava na tela sem salvar precisa ser digitado de novo.

**Esqueci a senha.**
A senha precisa ser redefinida pelo responsável técnico do sistema. Não há, no painel, recuperação por conta própria. A verificação em duas etapas existe (capítulo 12) e, quando ativa, é uma camada extra de proteção — não um caminho de recuperação de senha.

### Trabalho no celular

**Dá para usar no celular?**
Sim. A plataforma abre no navegador do celular e as telas se reorganizam em uma coluna.

[IMAGEM — p59: A mesma tela no celular — a tabela rola na horizontal e o painel de peças fica em uma coluna.]

No celular, a lista de lançamentos rola na horizontal quando precisa, e o painel de peças empilha as colunas "Antes" e "Depois".

**Dá para tirar a foto direto no celular?**
Sim: ao tocar em "Adicionar foto", o próprio celular oferece a câmera.

[IMAGEM — p60: A mesma tela no celular — o painel de peças em uma coluna.]

## Glossário

| Termo | Significado |
|---|---|
| **Abono** | Um valor mensal fixo, com um número de visitas já incluídas. |
| **Ausência** | Lançamento sem atendimento: 0 horas, R$ 0,00, registrado como ocorrência. |
| **Cadeia operacional** | A faixa no topo de Parâmetros que mostra cliente -> contrato -> tarifas. |
| **Cliente** | A empresa atendida, com nome e CNPJ. |
| **Cobrança** | O valor fechado do mês para um contrato, pendente ou pago. |
| **Contrato** | O acordo comercial: modalidade, prazo de pagamento e, se houver, abono. |
| **Divergência** | A diferença entre a fatura externa e o total apurado pelo sistema. |
| **Espelho interno de cobrança** | O PDF interno do sistema: documento de controle da RMA, não é nota fiscal. |
| **Faixa** | O trecho de horário que define se a hora é normal, extra ou especial. |
| **Fatura externa** | O documento oficial emitido pela Receita Federal, registrado no sistema apenas como referência. |
| **Fechamento** | O mês transformado em cobrança, do rascunho ao pagamento. |
| **Incluída / Extra** | Em contratos com abono ou mensal fixo: visita já paga pela mensalidade, ou visita cobrada à parte. |
| **Lançamento** | Uma visita registrada, com data, horários, pausas e máquinas. |
| **Peça** | O material usado na visita, com custo e fotos. |
| **Rascunho / Enviado / Faturado / Pago** | Os quatro estados do fechamento (DRAFT / SENT / BILLED / PAID). |
| **Sem máquina** | Lançamento sem equipamento associado: não gera histórico de máquina e não aceita peças. |
| **Sem cobrança** | Visita registrada com valor zero (incluída no abono, garantia ou retorno). |
| **Vigência** | A tabela de preços de um contrato a partir de uma data. |

---

# Apêndice A — A plataforma no celular

A plataforma abre no navegador do celular e as telas se reorganizam em uma coluna. A lista de lançamentos rola na horizontal quando precisa, e o painel de peças empilha as colunas.

[IMAGEM — p59: A mesma tela no celular — a tabela rola na horizontal e o painel de peças fica em uma coluna.]

Ao tocar em "Adicionar foto", o próprio celular oferece a câmera. O visor de fotos no celular é o mesmo do computador: Antes e Depois, cada lado com contador de até 5 fotos (capítulo 6.3).

---

# Apêndice B — O que muda na próxima versão (ainda NÃO implantado)

> **Leia com calma:** este apêndice conta ideias que estão sendo estudadas para o futuro do painel. **Nada do que está aqui já aconteceu.** O seu trabalho de hoje continua do jeito que os capítulos anteriores mostraram. Este apêndice existe só para você não ser pego de surpresa se, um dia, alguma dessas mudanças chegar. Também não há data marcada: cada ideia só entra no painel depois de ser avaliada e testada.

## O que já chegou e você já pode usar

Algumas novidades que antes eram só planos já estão no painel e, por isso, saíram deste apêndice e ganharam capítulo próprio:

- **O módulo Suporte e a mascote** (capítulo 13): ajuda dentro do painel, tutorial que aponta os botões, conversa para tirar dúvidas e este guia para baixar em PDF.
- **A barra de rolagem visível** em todas as telas, para você sempre saber onde está na página e conseguir descer e subir sem adivinhar.
- **O visual mais organizado**: botões com cores que fazem sentido (o que apaga ou encerra aparece em vermelho; o que está desligado fica cinza), campos alinhados e textos em tamanho fácil de ler.

Se você já viu essas coisas na tela, está tudo certo: elas fazem parte do painel de hoje.

## Ideias para o futuro, em palavras simples

Para cada ideia, contamos três coisas: **como é hoje**, **o que pode mudar** e **o que você notaria** no dia a dia. Repare que, em todas elas, o seu jeito de trabalhar continua parecido: o que muda é mais o nome das coisas e alguns cuidados a mais, não o serviço em si.

### Os nomes das etapas do fechamento podem ficar mais claros

- **Hoje:** o fechamento do mês passa por etapas com nomes em inglês no sistema: rascunho, enviado, faturado e pago.
- **O que pode mudar:** os nomes podem virar palavras do dia a dia: **aberto** (ainda mexendo), **pendente** (esperando conferência ou pagamento) e **pago** (encerrado).
- **O que você notaria:** só os nomes na tela. O caminho do mês continua o mesmo, e nenhum valor muda por causa disso.

### Os tipos de contrato podem ganhar nomes mais diretos

- **Hoje:** existem o contrato **por hora** e o contrato **com abono** (uma mensalidade que já inclui algumas visitas).
- **O que pode mudar:** os nomes podem deixar mais claro o que cada um é: um contrato de **mensalidade fixa**, em que as visitas comuns já estão incluídas, e um contrato **por hora**, em que o abono pode ou não existir.
- **O que você notaria:** na hora de criar um contrato, as opções se explicam melhor. Os contratos que já existem continuam valendo do mesmo jeito.

### O papel que o sistema gera pode mudar de nome

- **Hoje:** o sistema registra a fatura e gera um documento do fechamento.
- **O que pode mudar:** como a fatura oficial é a nota emitida fora do sistema, o documento gerado aqui pode passar a se chamar **"espelho interno de cobrança"** — ou seja, um resumo para conferência da casa, e não a fatura oficial. Também pode deixar de existir qualquer botão de "enviar ao cliente" a partir dele.
- **O que você notaria:** o nome no documento e a certeza de qual papel é o oficial. Os valores continuam os mesmos.

### O prazo para o cliente pagar pode contar de um jeito mais justo

- **Hoje:** o vencimento segue o prazo combinado no contrato.
- **O que pode mudar:** o prazo pode começar a contar da data em que a fatura oficial foi emitida, com um padrão de 30 dias quando o contrato não disser outra coisa.
- **O que você notaria:** a data de vencimento pode se mover alguns dias, para acompanhar a fatura de verdade, e não uma data antiga.

### As pausas da visita podem ter o tempo real de cada uma

- **Hoje:** a pausa do almoço entra com um tempo padrão de 60 minutos.
- **O que pode mudar:** cada pausa pode ter o seu tempo de verdade — por exemplo, almoço de 45 minutos e janta de 30, na mesma visita.
- **O que você notaria:** ao registrar a visita, você informa o tempo de cada pausa, e a conta das horas fica mais fiel ao que aconteceu.

### Os feriados podem vir de um calendário pronto

- **Hoje:** os feriados são cadastrados um a um no painel.
- **O que pode mudar:** o painel pode trazer um calendário de feriados já pronto, e você só liga ou desliga cada data conforme a realidade da empresa.
- **O que você notaria:** menos digitação no começo do ano e menos risco de esquecer um feriado — o que evita cobrar hora comum num dia que era especial.

### Os avisos podem ficar mais espertos

- **Hoje:** o sino de notificações mostra avisos importantes do painel.
- **O que pode mudar:** o painel pode avisar sozinho, todo dia, coisas como: cobrança esperando há mais de 30 dias, contrato que ficou sem fechamento, vencimento chegando e fatura com valor diferente do esperado.
- **O que você notaria:** menos coisa esquecida. O aviso aparece para você conferir; quem resolve continua sendo você.

### O histórico pode virar uma busca de verdade

- **Hoje:** o histórico guarda os meses já fechados, para consulta.
- **O que pode mudar:** pode dar para procurar por nome do cliente, pelo documento da empresa ou pelo contrato, e acompanhar a cobrança a partir dali.
- **O que você notaria:** achar um mês antigo fica rápido, sem precisar lembrar em que tela ele foi fechado.

### Sobre quem usa o painel

Hoje o painel é usado por uma pessoa só, o Ronaldo, sem cargos separados. Isso não deve mudar: não há plano de criar cargos diferentes nem um segundo operador. Se um dia outra pessoa for ajudar, isso será combinado antes e o guia será atualizado.

## O que continua igual

- Os clientes, contratos, visitas, peças, fotos e valores já registrados **não mudam** por causa dessas ideias.
- Fechamento já pago continua fechado: nenhuma ideia deste apêndice reabre mês encerrado.
- Você continua decidindo tudo: nenhuma mudança futura salva, apaga ou cobra sozinha.
- Quando alguma ideia sair do papel e entrar no painel, o capítulo correspondente deste guia será reescrito e a foto da tela, trocada. Até lá, vale o que os capítulos mostram hoje.

---

# Apêndice C — Contato, suporte e "se algo der errado"

## Contato do responsável técnico

- **Nome:** Wilkin Barban Rosabal — desenvolvedor full-stack, especializado em IA, automação e sistemas auto-hospedados (TypeScript, Python, Docker, Linux). Foi ele quem construiu a Central Noturna.
- **E-mail:** wilkin.barban@gmail.com
- **GitHub:** https://github.com/wilkin-barban
- **Telegram:** @WilkinBR
- **LinkedIn:** https://www.linkedin.com/in/wilkin-barban-rosabal
- **Portfólio:** https://wilkinbarban.duckdns.org/
- **Horário de atendimento:** A combinar com o responsável técnico

Ao pedir ajuda, informe o cliente, o mês e o que aparece na tela — uma captura da tela ajuda a resolver mais rápido.

## Contato da empresa — RMA Soluções

- **Empresa:** RMA Solução e Prestação de Serviços Ltda.
- **Sócio-gerente:** Ronaldo Mendes de Andrade
- **Telefone comercial:** (41) 99776-0585
- **E-mail comercial:** rmasolucoes@outlook.com.br

Problemas no painel — senha, erro, foto que não sobe, fechamento travado — vão para o **responsável técnico, Wilkin Barban Rosabal**, pelos canais da primeira lista. O contato da RMA é o contato **comercial da empresa com os clientes** e não é o suporte do sistema.

## Se algo der errado

| Sintoma | O que fazer | Quando chamar o suporte |
|---|---|---|
| A sessão caiu no meio do trabalho | Entre novamente. O que foi salvo continua salvo. | Se a senha não funcionar, peça a redefinição ao responsável técnico. |
| O lançamento foi recusado | Leia a mensagem: quase sempre falta uma vigência que cubra a data (capítulo 3.3.2). Cadastre a vigência e tente de novo. | Se a vigência existe e o erro continua. |
| O botão de peças está desabilitado | Associe uma máquina ao lançamento (capítulo 6.1) ou confira se o mês está em rascunho (capítulo 6.3). | Se a máquina está associada, o mês está em rascunho e o botão continua desabilitado. |
| O pagamento foi recusado | Confira os três: valor igual ao total da fatura, CNPJ do pagador igual ao do cliente, referência PIX nunca usada. | Se os três estão certos e o sistema ainda recusa. |
| A fatura veio diferente | Siga o capítulo 7.8. Não registre o pagamento antes de resolver. | Se não conseguir identificar a origem da diferença. |
| Um arquivo de foto foi recusado | Converta para JPEG ou PNG de verdade, com até 5 MB. Um PDF renomeado para `.jpg` é recusado. | Se um JPEG/PNG válido for recusado. |
| A foto não amplia ao clicar | Limitação conhecida: as fotos só são vistas em miniatura na tela de Peças (capítulo 6.3). | Se as miniaturas nem aparecem, confira o contador (1/5) e o mês em rascunho. |
| A Visão geral mostra DRAFT e o Fechamento mostra Enviado | Confie na tela de Fechamento (capítulo 2). | Se o Fechamento também mostrar um estado que não corresponde ao histórico do mês. |

---

# Notas

- **Contrato mensal fixo (capítulos 3.2 e 8.3):** previsto na documentação do projeto. Confirme na tela de criação de contrato se a opção aparece; se não aparecer, o tipo ainda não está disponível no painel.
- **Operador único (capítulos 9, 12 e 14):** o painel mostra um só operador (Ronaldo). Não há segundo operador nem papéis separados.

---

# Lista de capturas

Todas as imagens desta lista são capturas reais da plataforma. A coluna **#** indica a figura correspondente no texto.

| # | Capítulo | O que a captura mostra |
|---|---|---|---|
| F01 | 1 | Tela de entrada, campos de e-mail e senha, sem credencial preenchida. |
| F02 | 1 | Ajuda contextual de um módulo, aberta sobre a tela. |
| F03 | 2 | Visão geral sem clientes, só atalhos e lista vazia. |
| F04 | 2 | Visão geral de 12/2026, Mercado Bom Dia, Abono: Normal 08h00 100%, Extra 0, Especial 0, Total R$ 1.640,00; resumo 3 lançamentos, 1 com cobrança, 2 sem; sino com 2 não lidas; rodapé "Contrato ativo — Abono + visitas — 2026-12". Captura real do painel. |
| F05 | 3 | Parâmetros sem clientes. |
| F06 | 3 | Cadastro de cliente, nome e CNPJ. |
| F07 | 3 | Cliente criado na lista da esquerda. |
| F08 | 3 | Contrato por hora da Padaria Aurora com resumo de modalidade e prazo. |
| F09 | 3 | Vigência da Padaria Aurora, três faixas de preço. |
| F10 | 3 | Vigência do Mercado Bom Dia: abono R$ 800,00, tarifas R$ 180,00 / R$ 240,00 / R$ 300,00, com a data de início 01/01/2026 exibida em Parâmetros. Captura real do painel. |
| F11 | 3 | Vigência cadastrada no histórico do contrato. |
| F12 | 3 | Segundo cliente criado (Mercado Bom Dia). |
| F13 | 3 | Contrato com abono: valor mensal + 2 visitas incluídas. |
| F14 | 3 | Visão geral de dezembro do Mercado Bom Dia com o detalhamento de "Como este total foi calculado" aberto: abono R$ 800,00, 2 visitas incluídas, 1 cobrada (09/12, R$ 720,00), Total R$ 1.640,00. Captura real do painel, em 2 partes. |
| F15 | 3 | Lista de feriados com as 17 datas, os nomes e a abrangência exatamente como aparecem no painel (sem Carnaval). |
| F16 | 3 | Cadastro de feriado municipal de exemplo. |
| F17 | 3 | Feriado na lista, valendo para todos os contratos. |
| F18 | 4 | Cadastro de máquina, nome e categoria. |
| F19 | 4 | Frota atual do Mercado Bom Dia: cartões "Câmara Fria 1" (Em uso, 1 visita, última 02/12/2026) e "Balcão Refrigerado" (Sem histórico); detalhe da Câmara Fria 1 aberto com histórico de visitas e de peças. Captura real do painel, em 2 partes. |
| F20 | 4 | Detalhe da máquina — resumo, identificação, histórico de visitas e histórico de peças. |
| F21 | 5 | Lançamento comum: entrada, saída, almoço e máquina. |
| F22 | 5 | Lista de 12/2026 do Mercado Bom Dia: 02/12 e 04/12 sem cobrança, 09/12 08h–12h cobrada; visita de 02/12 com a máquina Câmara Fria 1. Captura real do painel. |
| F23 | 5 | Mesmo horário em feriado: horas especiais. |
| F24 | 5 | Sábado: horas extras. |
| F25 | 5 | Mês com os três lançamentos e o total parcial. |
| F26 | 6 | Painel de Peças da visita de 02/12: peça "Resistência da câmara", R$ 120,00, máquina Câmara Fria 1, visor Antes (1/5) e Depois (1/5). O leiaute do visor está ilustrado nas imagens p35 e p36. Captura real do painel. |
| F27 | 6 | Visor de fotos na peça (Antes 1/5, Depois 1/5, botão de excluir por foto) e as duas fotos reais ampliadas (Antes: resistência carbonizada; Depois: peça nova instalada). |
| F28 | 7 | Fechamento do Mercado Bom Dia, 12/2026, Enviado, total R$ 1.640,00, botões "Marcar como faturado", "Abrir PDF A4" e "Resumo para WhatsApp", campo "Reabrir com motivo registrado" com o botão "Reabrir". Captura real do painel. |
| F29 | 7 | Rascunho criado, mês congelado com o total. |
| F30 | 7 | Mês enviado para conferência. |
| F31 | 7 | Registro da fatura externa. |
| F32 | 7 | Mês faturado, pagamento liberado. |
| F33 | 7 | Registro do pagamento manual (CNPJ + referência PIX). |
| F34 | 7 | Mês pago e encerrado. |
| F35 | 7 | Detalhe do mês da Padaria Aurora 12/2026, Pago: calculado R$ 3.721,00, NF 2026-12-001 R$ 3.636,00, diferença R$ 85,00, com o detalhamento do cálculo, as visitas 01/12, 05/12 e 08/12, a Fatura externa e o pagamento manual via PIX. Captura real do painel, em 3 partes. |
| F36 | 8 | Abono: duas primeiras visitas incluídas, terceira cobrada. |
| F37 | 8 | Fechamento do abono: mensalidade + visita excedente. |
| F38 | 9 | Centro de notificações aberto com os 2 avisos "Contrato sem fechamento" de 11/2026 (Padaria Aurora e Mercado Bom Dia), botões Abrir contrato e Dispensar. Captura real do painel. |
| F39 | 9 | Aviso de fatura divergente no centro de notificações. |
| F40 | 9 | Aviso dispensado após tratado. |
| F41 | 10 | Histórico com filtros e os dois meses de 12/2026 (Padaria Aurora Pago; Mercado Bom Dia Pendente, R$ 1.640,00). Captura real do painel. |
| F42 | 10 | Abrir um mês do histórico: visitas, fatura e pagamento. |
| F43 | 11 | Lixeira com registros removidos e quem removeu. |
| F44 | 11 | Contrato restaurado com as vigências preservadas. |
| F45 | 12 | Minha conta: Ronaldo, e-mail rmasolucoes@outlook.com.br, "Salvar dados", "Alterar senha" e "Verificação em duas etapas" (Desativada). Sem data de criação, papel, sessões nem zona de perigo. |
| F46 | 14/A | Tela no celular: tabela com rolagem horizontal e painel de peças em uma coluna. |
| F47 | 13 | A mascote da Central Noturna (imagem oficial da mascote do painel, não é captura de tela). |

**Conferência final:** os números-chave deste guia — total de dezembro do Mercado Bom Dia R$ 1.640,00; fotos Antes (1/5) e Depois (1/5); vigência do Mercado Bom Dia desde 01/01/2026; fotos JPEG/PNG até 5 MB cada; fechamento com 4 estados; módulo Suporte como último item do menu e mascote flutuante em todos os módulos; divergência da Padaria Aurora R$ 85,00 (R$ 3.721,00 vs. R$ 3.636,00); horários das visitas (02/12 e 04/12, 08h–10h; 09/12, 08h–12h); botões do Fechamento em Enviado; máquinas (Mercado Bom Dia: "Balcão Refrigerado" e "Câmara Fria 1"; Padaria Aurora: "Forno Turbo 1" e "Laminadora de Massa").

*Guia da Central Noturna — dezembro de 2026.*
