# Guia da Central Noturna

**Manual de operação da RMA Soluções: clientes, contratos, tarifas, equipamentos, lançamentos, peças, fotos e anexos, fechamento, pagamento, histórico, suporte, mascote e o aplicativo Android.**

**Versão 2.7 · 30 de dezembro de 2026**

> **Sobre as imagens:** todas as capturas são das telas atuais — do painel web e do aplicativo Android (capítulo 15) —, feitas numa instância de demonstração com dados fictícios: os clientes **Mercado Bom Dia** e **Padaria Aurora** e os valores que aparecem nas telas são os exemplos usados em todo o guia. As imagens antigas, de antes do módulo Suporte e da mascote, foram retiradas para não ensinar uma tela que já não existe.

## Como usar este guia

Leia o **Início rápido**, faça os cinco passos e depois volte ao capítulo que precisar. Os capítulos seguem a ordem do trabalho; no início de cada um há uma linha **Menu:** com o lugar no painel.

> **Atenção — nem tudo pode ser recuperado.** Só **clientes e contratos** vão para a Lixeira. Lançamentos, peças, fotos (com o arquivo), equipamentos sem lançamentos, vigências e feriados, quando excluídos, são apagados de vez. Antes de excluir qualquer coisa, confira o cliente, o contrato e o mês. O capítulo 11 explica o que tem volta e o que não tem.

| Conceito | O que é |
|---|---|
| **Cliente** | A empresa atendida, com nome e CNPJ. |
| **Contrato** | O acordo: por hora, com abono ou mensal fixo, e o prazo de pagamento. |
| **Vigência** | A tabela de preços do contrato a partir de uma data. |
| **Lançamento** | Uma visita: dia, horários, pausas, feriado e máquinas. |

## Mapa do menu

O menu lateral tem esta ordem; os capítulos seguem a ordem do trabalho, que é outra.

| Menu | Módulo | Capítulo |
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
| Topo | Notificações (sino) | 9 |

Se você procura um botão, use esta tabela. Se está aprendendo o trabalho, siga os capítulos em ordem.

## Início rápido — a primeira visita em 5 passos

1. **Entre** em rmasolucoes.duckdns.org/app/ com e-mail e senha.
2. Em **Parâmetros**, cadastre o cliente com CNPJ, o contrato e a vigência com os preços. Se o assistente de cadastro ficar pela metade, use **Retomar cadastro** para continuar de onde parou, em vez de começar outro.
3. Em **Equipamentos**, cadastre a máquina do cliente.
4. Em **Lançamentos**, confira cliente, contrato e mês, registre a visita, marque a máquina e confira **Como este total foi calculado** antes de salvar.
5. Na **Visão geral**, com os mesmos seletores, confira horas e total.

Se faltar uma informação, não invente um número para passar adiante.

Quem trabalha no local do atendimento pode fazer o mesmo trabalho no **aplicativo Android** (capítulo 15): a conta é a mesma, os dados são os mesmos e o que é salvo num aparece no outro.

# Capítulo 1 — Entrar na plataforma

**Menu: tela de entrada.**

![Tela de entrada atual](assets/01-login.png)

Entre com e-mail e senha. **Lembrar sessão neste dispositivo** guarda o e-mail e a sessão, nunca a senha.

A sessão tem limite total de **8 horas**, mesmo trabalhando: não é um limite por ficar parado. Perto do fim, o painel avisa e oferece **Continuar por mais 8 horas**. O que foi salvo continua salvo; o que estava na tela sem salvar precisa ser digitado de novo.

O botão **Ajuda** existe na maioria dos módulos, mas **não** na tela de entrada nem na Lixeira. Se a verificação em duas etapas estiver ativa, a entrada pede o código do aplicativo autenticador — ou um código de recuperação, se você perdeu o aplicativo (capítulo 12).

No primeiro acesso com uma senha inicial, vá a **Minha conta** (capítulo 12) e defina uma senha só sua. Para encerrar a sessão, use **Sair**, no topo do painel.

## No primeiro dia, prepare a recuperação da senha

Esquecer a senha acontece com qualquer pessoa. O painel tem duas formas de você mesmo criar uma senha nova (capítulo 12), mas as duas precisam de uma preparação feita **antes**, enquanto você ainda sabe a senha atual. Por isso, faça estas duas coisas logo no primeiro dia — levam poucos minutos:

1. **Autorize o seu celular no aplicativo Android.** Abra o aplicativo (capítulo 15), entre em **Minha conta** e toque em **Autorizar este celular para recuperar a senha**. O celular pede a sua impressão digital ou o seu rosto — a mesma que você já usa para desbloquear o aparelho. Pronto: se um dia você esquecer a senha, dá para criar uma nova no próprio celular, confirmando com a digital ou o rosto, sem precisar de computador nem de código.
2. **Ative a verificação em duas etapas e guarde os códigos de recuperação.** Em **Minha conta**, no painel, ative a **verificação em duas etapas** (capítulo 12) e **guarde bem os códigos de recuperação** que o painel mostra na hora de ativar — fora do computador, por exemplo anotados num lugar seguro. Esses códigos também servem para recuperar a senha pelo computador.

**Por que fazer as duas coisas, e não só uma?** Porque elas cobrem situações diferentes: o celular autorizado resolve na hora, na sua mão; os códigos guardados resolvem pelo computador, mesmo se o celular não estiver com você ou o aplicativo tiver saído da conta. Quem não fez nenhuma das duas preparações só consegue voltar a entrar com a ajuda do suporte técnico. É como deixar uma cópia da chave com alguém de confiança **antes** de perder a sua: depois de perder, já não dá para fazer a cópia.

# Capítulo 2 — Visão geral

**Menu: Visão geral.**

![Visão geral atual, com Suporte e mascote, dados demo](assets/02-vision-general.png)

Os seletores **Cliente**, **Contrato** e **Mês** valem para a tela inteira. Antes de interpretar qualquer número, confira os três: quase todo "número errado" é o cliente ou o mês errado selecionado. Ao trocar de cliente, espere a tela terminar de carregar antes de clicar em qualquer coisa.

O nome do **Contrato** nos seletores não é só o modelo: ele traz o modelo, o período das vigências e, quando o modelo tem valor mensal, o valor — por exemplo **Mensal fixo · 08/2026–10/2026 · R$ 1.500,00/mês**. É assim que dois contratos do mesmo modelo, de períodos diferentes, nunca se confundem na hora de escolher.

Os atalhos são **Novo cliente e contrato**, **Novo lançamento**, **Fechamento assistido** e **Histórico**. Os números do mês separam horas normais, extras e especiais, e **Como este total foi calculado** abre a conta. Os estados aparecem em português: Rascunho, Em conferência/Enviado, Faturado e Pago.

No fim da tela, o gráfico **Evolução do cliente** desenha os fechamentos do cliente selecionado, somando todos os contratos dele: uma barra por mês, com a parte **já paga** em verde e a **pendente** em laranja, o valor do mês escrito sobre a barra e, logo abaixo, a linha do acumulado — **total**, **pago** e **pendente**. São os mesmos números do painel **Acumulado do cliente** de Parâmetros (capítulo 3), só que mês a mês: serve para enxergar a evolução e o que ainda falta receber sem abrir mês por mês. Cliente que ainda não tem nenhum fechamento não mostra o gráfico.

Este guia não traz totais, quantidades de máquinas ou de feriados "de hoje": esses dados mudam. O que vale é o que o painel mostra para o cliente, o contrato e o mês selecionados.

# Capítulo 3 — Parâmetros: clientes, contratos, vigências e feriados

**Menu: Parâmetros.**

É aqui que o trabalho começa: sem cliente, contrato e vigência, não existe lançamento nem fechamento. À esquerda ficam os clientes; à direita, tudo o que pertence ao cliente escolhido — contratos, tarifas por vigência e, mais abaixo, os feriados globais. A faixa **Cadeia operacional**, no topo, mostra cliente, contrato e tarifas: ela responde o tempo todo "o que estou editando agora pertence a quem?". Confira essa faixa antes de salvar qualquer coisa nesta tela.

## 3.1 Cliente e CNPJ

Preencha **Nome do cliente** e **CNPJ** e clique em **Adicionar**. O cliente aparece na lista e fica selecionado. Cliente novo **exige CNPJ válido**; sem CNPJ ele não pode ser criado. Um cliente antigo, cadastrado antes dessa regra, pode continuar sem CNPJ, mas o pagamento fica bloqueado até o CNPJ ser preenchido. O sistema nunca inventa um CNPJ.

O CNPJ pode ser **alfanumérico**: 12 posições com letras e números, seguidas de 2 dígitos de controle. Pode digitar com ou sem pontos, barra e hífen; as letras são guardadas em maiúsculas. Na lista de clientes e nas outras telas, ele aparece sempre formatado, com a pontuação. Se o painel recusar, confira se copiou o documento inteiro, sem trocar letra por número parecido.

Se quiser, preencha também o **Endereço** e o **WhatsApp** do cliente. Os dois são **opcionais**: servem só para você ter o contato à mão na lista de clientes e na tela do cliente, e podem ficar em branco ou ser preenchidos depois, em **Editar**. Nada no sistema depende deles — sem endereço e sem WhatsApp o cliente funciona igual.

Na tela do cliente fica também o painel **Acumulado do cliente**: ele soma todos os fechamentos do cliente que já saíram do rascunho, de todos os contratos — **total**, **já pago** e **pendente** —, com uma barra por mês e a leitura contrato a contrato. É o lugar de responder «quanto este cliente já movimentou?» sem abrir mês por mês. Os mesmos totais aparecem numa faixa no **Histórico** quando o filtro deixa um cliente só (capítulo 10). Cliente que ainda não tem nenhum fechamento não mostra o painel.

## 3.2 Contrato: os três modelos

Na criação, escolha o modelo com calma:

| Modelo | Como cobra |
|---|---|
| **Por hora (variável)** | Cada visita Cobrado é cobrada pelas horas, desde a primeira. |
| **Com abono** | Valor mensal + um número de visitas incluídas; as visitas Cobrado acima da cota são cobradas por hora. Peças à parte. |
| **Mensal fixo** | Mensalidade cobre as visitas comuns; só visita **Cobrado + Extra** cobra horas à parte. Peças à parte. |

O procedimento completo de cada modelo está no capítulo 8.

Com o cliente selecionado, escolha o **Tipo de contrato**, a modalidade quando ela aparecer, o **Prazo de pagamento (dias)** e clique em **Criar contrato**. O contrato nasce ativo, com um resumo do que ele significa. Um cliente pode ter mais de um contrato; cada contrato tem as suas próprias vigências e o seu próprio fechamento, por isso confira sempre qual está selecionado. O cartão de cada contrato mostra o selo **Vigente** ou **Encerrado**, que sai das datas das vigências: vigência aberta ou ainda valendo, **Vigente**; todas as vigências já terminadas, **Encerrado**. O selo é só uma leitura dessas datas — não é um botão e não encerra nada: o contrato encerrado continua consultável, com todo o histórico dele.

A mensalidade e o abono precisam ser maiores que zero: se ficarem em R$ 0,00, a tela aponta o campo e não salva — assim o contrato nunca nasce valendo zero por esquecimento. E repare no título do formulário: **Novo contrato** serve só para criar um contrato novo; ele não altera o contrato selecionado acima, mesmo logo depois de uma edição.

| O que | Onde mora | Muda quando |
|---|---|---|
| Tipo, modalidade e prazo | No contrato | Você edita o contrato, se ele ainda puder ser editado |
| Abono, cota ou mensalidade | No contrato | Idem |
| Preço da hora, faixas e pausas | Na vigência | Você cadastra uma nova vigência |
| Horas trabalhadas e peças | No lançamento | Você lança ou corrige com o mês aberto |

> **Contrato com mês já enviado não se edita.** Se qualquer mês do contrato já saiu do rascunho (enviado, faturado ou pago), o sistema bloqueia a edição do contrato inteiro — qualquer campo — e não existe "versão nova do contrato" automática. Preço de hora se muda com uma **nova vigência**. Para mudar abono, cota, mensalidade ou prazo de um contrato nessa situação, fale com o suporte técnico antes de tentar outro caminho; não crie contrato duplicado sem combinar.

## 3.3 Vigência de tarifas

Os campos são **Vigente desde** (e **Válida até**, opcional), os três preços **Normal, Extra e Especial (R$/h)**, as faixas (**Início normal**, **Fim normal**, **Fim extra**) e as pausas (**Almoço** e **Janta**, em minutos). As tarifas são as deste contrato, não preços universais: ao trocar de cliente ou de contrato, a lista de vigências muda junto. Por isso existem vigências, e não um preço só: um reajuste em janeiro não pode mudar a conta de agosto do ano passado. Para reajustar, cadastre uma nova vigência com a data do reajuste; os meses anteriores continuam com o preço da época. A visita usa a vigência mais recente que já começou na data da visita; visita que atravessa a meia-noite usa a vigência da data de início. Uma nova vigência não muda meses já enviados.

**Pausas:** almoço e janta têm duração configurável na vigência, de 0 a 1440 minutos. A tela de lançamento ainda rotula as caixas como "(1h)", mesmo se a vigência tiver outro valor — o que vale é o valor da vigência. Confira a prévia do cálculo: o quadro mostra os totais por faixa, mas não mostra de qual faixa a pausa foi retirada, e não presuma que o desconto "pula" para outra faixa quando aquela não existe na visita. Se o total não baixar como você espera, pare e confira horários e vigência antes de salvar.

**Se faltar vigência** para a data: cadastre primeiro a vigência que cobre a data. O assistente de cadastro bloqueia esse erro; no formulário principal a prévia mostra o problema. Visita **Cobrado** sem vigência que cubra a data **não é salva**: o painel recusa e pede para cadastrar a vigência primeiro. Só ausência, visita sem cobrança e visita incluída no abono podem ser guardadas sem vigência, porque valem R$ 0,00 de horas.

Excluir uma vigência é **definitivo** (não vai para a Lixeira).

**Como as vigências se encadeiam.** Você não precisa fechar a vigência antiga ao cadastrar a nova: se a anterior está aberta (sem **Válida até**), ela termina sozinha no dia anterior ao início da nova — tanto faz se você deixar o **Válida até** da nova vazio ou preenchido. Se a vigência anterior já tem **Válida até** preenchida e esse prazo cobre a data da nova, o sistema recusa por sobreposição: ele não encurta sozinho um prazo que foi definido com data explícita; nesse caso, escolha um início depois do fim da anterior ou fale com o suporte técnico. O sistema não aceita duas vigências cobrindo a mesma data, nem deixar datas sem tarifa ao editar ou excluir — se a mudança deixasse um buraco, ele recusa e explica o motivo. A única vigência do contrato não pode ser excluída. E nenhuma vigência pode ser criada, editada ou excluída se isso mexer num mês que já foi enviado: mês fechado não muda.

## 3.4 Feriados

Os feriados são globais: visita em feriado ativo tem todas as horas **especiais**. O painel já vem com um calendário de feriados oficiais cadastrados; você pode cadastrar outros, editar nome e abrangência, desativar e também **Excluir**. Cuidados:

- Feriado oficial excluído pode **voltar** ao calendário; se ele não deve valer, prefira **desativar**.
- Desativar ou ativar um feriado **recalcula os meses abertos** que têm visita naquela data. Meses já enviados não mudam.
- A caixa **Feriado** do lançamento não cria feriado: se a data não estiver no calendário, o sistema recusa. Primeiro cadastre o feriado aqui, depois lance a visita.

Para cadastrar, informe data, nome e abrangência (Nacional, Paraná ou Curitiba). A **data de um feriado já cadastrado não pode ser alterada** — nome e abrangência podem. Se uma data foi cadastrada errada, desative-a. Se duas sessões editarem o mesmo feriado, a segunda é avisada de que o dado mudou e vê a lista atualizada, sem aplicar a alteração por cima da outra. Se a data estiver cadastrada e ativa, a visita já é calculada como especial, mesmo sem marcar nada no lançamento.

# Capítulo 4 — Equipamentos

**Menu: Equipamentos.**

![Equipamentos do cliente demo, painel atual](assets/04-equipamientos.png)

A frota é por cliente. Cada máquina tem **Nome** e **Categoria**, contadores de visitas e histórico de visitas e peças. Não há campos de modelo, série ou localização. "Sem histórico" quer dizer apenas que nenhuma visita foi registrada com ela.

**Cadastrar:** escolha o cliente no seletor do topo (não há visão com todos os clientes ao mesmo tempo), em **Adicionar equipamento** informe a **Máquina** e a **Categoria** — Linha / Flow, Refrigeração ou Outros — e clique em **Adicionar à frota**. A máquina responde onde o serviço foi feito; ela não define preço nem gera cobrança sozinha.

Cada cartão mostra nome, categoria, situação (**Em uso** ou **Sem histórico**), contagem de visitas e data da última, com três ações: **Ver histórico**, **Editar** e **Remover**. O detalhe traz o resumo (visitas, última visita e contratos no histórico), a identificação editável, o histórico de visitas, o histórico de peças com as fotos e o botão **Abrir Lançamentos**. Dá para buscar máquina pelo nome, filtrar por categoria e ordenar a frota.

Máquina com visita não pode ser removida nem movida para outro cliente. Máquina sem lançamentos, ao ser removida, é apagada de vez — não vai para a Lixeira.

As fotos **não** ficam aqui: ficam em Lançamentos, dentro da peça (capítulo 6). Daqui você chega ao histórico da máquina.

# Capítulo 5 — Lançamentos

**Menu: Lançamentos.**

![Lançamentos do cliente demo, painel atual](assets/03-lanzamientos.png)

Confira **cliente, contrato e mês** antes de digitar. Preencha data, tipo, início, fim, pausas e marque sempre a máquina: sem máquina, a visita fica "Sem máquina", a frota não ganha histórico e as peças ficam bloqueadas. Se o cliente tiver uma única máquina vinculada, ela já vem marcada. Confira a prévia **Como este total foi calculado** e só então salve. Depois de salvar, confira a linha na lista do mês antes de lançar outra: o formulário volta vazio, pronto para a visita seguinte, e a prévia só aparece de novo quando você digitar o horário dela. No formulário, os campos vêm aos pares e do tamanho do que guardam: **Data** ao lado de **Tipo**, **Início** ao lado de **Fim**.

| Campo | O que preencher |
|---|---|
| **Data** | O dia da visita, em DD/MM/AAAA. |
| **Tipo** | Cobrado, Sem cobrança ou Ausência (5.3). |
| **Início e Fim** | O horário real de entrada e saída. |
| **Pausas e feriado** | Almoço e janta quando houve pausa de verdade; Feriado só para data que já está no calendário (3.4). |
| **Equipamentos** | Quais máquinas foram atendidas. Associe sempre a máquina. |
| **Observação** | O que foi feito, quando ajudar a entender depois. |

A lista do mês mostra cada visita com data, máquina, tipo, horário e valor, e as ações **Peças**, **Editar** e excluir. Dois lançamentos no mesmo dia podem: cada visita tem o seu horário e é calculada separadamente. O que o sistema não aceita é a visita exatamente repetida — mesmo dia, mesmo horário de início e fim e mesmo tipo de uma visita que já existe: ele avisa e não salva, para a mesma visita não entrar duas vezes na conta do mês. Se lançou por engano, edite a visita que já existe; se foi um segundo atendimento no mesmo dia, lance com o horário real dele. Se o técnico não parou para almoçar, não marque almoço. Lance a visita no mesmo dia, com o horário real — nem cobrando tempo que não existiu, nem inventando horas que não foram registradas.

**A conta do mês fica debaixo do total.** Quando o mês tem peças ou mensalidade/abono, uma linha logo abaixo do total do mês mostra de onde ele vem, parte por parte: **Mensalidade** (ou **Abono**) **+ Visitas + Peças**, cada uma com o seu valor. E a visita que tem peça mostra, debaixo do valor dela, a anotação **+ peças R$ …**: o valor da visita continua sendo só as horas dela — a peça entra no total do mês, e é essa anotação que liga uma coisa à outra. Se a soma das visitas da lista ficar menor que o total do mês, confira essa linha antes de procurar erro: quase sempre a diferença é uma peça. Vale igual no painel e no aplicativo.

## 5.1 Como a hora é classificada

| Dia | Horas |
|---|---|
| Feriado ativo ou domingo | Especiais, em qualquer horário |
| Sábado | Extras, em qualquer horário |
| Dia de semana | Por minuto, conforme as faixas da vigência |

Visita que atravessa a meia-noite é dividida: até as 24:00 valem as regras do primeiro dia; depois, as do dia seguinte. A vigência é a da data de início.

Em dia de semana cada minuto cai na sua faixa: uma visita que começa antes do início da faixa normal gera minutos especiais no começo, e o que passar do fim da faixa normal vira extra. Isso importa quando a sexta à noite vira sábado, ou o sábado vira domingo ou feriado. O quadro **Como este total foi calculado** desmonta a conta por faixa e peças, para você conferir sem refazer nada à mão e explicar o valor ao cliente.

## 5.2 Visita com mais de 12 horas

Se o tempo entre entrada e saída passar de **12 horas brutas** (antes de descontar pausas), o painel mostra **Atendimento longo**, com início, fim, se termina no dia seguinte e a duração total. Confira e confirme só se estiver certo; cancelar não salva nada. Exatamente 12 horas não avisa; **Ausência** também não. Ao editar uma visita sem mudar os horários, o painel pode não perguntar de novo.

![Janela Atendimento longo, dados demo: 20 horas brutas, com Cancelar e Confirmar](assets/11-atendimento-longo.png)

> **Início igual ao fim não salva.** Com os dois horários iguais, o sistema recusa a visita e avisa que o início e o fim são o mesmo horário: não é uma visita de 24 horas nem uma visita de 0 minutos. Se a visita foi longa de verdade, registre os horários reais — a visita pode atravessar a meia-noite, com o fim no dia seguinte — e, se não couber, fale com o suporte técnico.

## 5.3 Os três tipos

| Tipo | Valor | Quando usar |
|---|---|---|
| **Cobrado** | Horas × tarifa, conforme o contrato (+ peças) | Visita normal — **inclusive as incluídas no abono** (capítulo 8). |
| **Sem cobrança** | R$ 0,00 de horas | Garantia, retorno ou cortesia, com o motivo. Não consome cota do abono. |
| **Ausência** | R$ 0,00, 0 horas | Não houve atendimento. Não consome cota do abono. |

## 5.4 Quando dá para corrigir ou excluir

Dá para escrever no mês quando **ainda não há fechamento** ou quando o fechamento está em **rascunho**. Depois do envio para conferência, o mês congela; para corrigir, reabra com motivo (7.6).

Excluir um lançamento é **definitivo**. Se a visita tiver peças vinculadas, o sistema recusa com uma mensagem explicando o motivo: primeiro resolva as peças (e as fotos), sabendo que excluí-las também é definitivo, ou corrija a visita em vez de apagar.

# Capítulo 6 — Peças e fotos

**Menu: Lançamentos → Peças, na linha da visita.**

A peça pertence à visita. Sem máquina associada, o botão fica desabilitado com o aviso correspondente; quando a visita tem uma única máquina, ela já vem selecionada.

A peça real tem só estes campos: **Nome, Custo, Máquina e Observações**. Não há quantidade, preço unitário, desconto nem origem: se foram duas unidades, o custo é o valor total da peça, e o detalhe pode ir em Observações.

O caminho, passo a passo: **1)** associe a máquina ao lançamento — sem ela, as peças ficam bloqueadas; **2)** clique em **Peças** na linha da visita, preencha os campos e clique em **Adicionar peça**; **3)** cada peça ganha o quadro de fotos, com os lados **Antes** e **Depois** e o contador de cada um (por exemplo, 1/5). A mesma peça usada em duas visitas se cadastra em cada visita, com a sua própria foto. A foto não é obrigatória, mas é a melhor defesa numa discussão com o cliente: **Antes** mostra o problema como foi encontrado (peça queimada, vazamento, desgaste) e **Depois**, o mesmo ponto já corrigido, limpo e testado.

Para subir, use **Adicionar foto Antes** ou **Adicionar foto Depois** e escolha o arquivo: o contador sobe e a miniatura aparece no quadro. Para apagar só uma foto, use o **Excluir** dela; as outras não mudam.

No **aplicativo Android** (capítulo 15), a foto pode ser tirada na hora, com a câmera do próprio aplicativo, sem sair dele: toque em **Adicionar** no lado (Antes ou Depois), abra a câmera, toque em **Tirar foto** e confira a foto grande — **Usar foto** guarda e **Tirar outra** repete. A foto tirada entra no mesmo quadro e conta no mesmo limite de 5 por lado; também dá para escolher uma foto que já está no celular, e o aplicativo pergunta se ela é do Antes ou do Depois. Se a permissão da câmera for negada, o aplicativo avisa e a escolha pela galeria continua funcionando.

Cada peça aceita até **5 fotos de Antes e 5 de Depois**, em JPEG ou PNG de até **10 MB** cada. O sistema confere o conteúdo real do arquivo: PDF renomeado para .jpg é recusado.

**A foto amplia:** use **Ampliar** para ver a foto grande e **Baixar foto** para guardar o arquivo. Excluir uma foto apaga também o arquivo, de vez.

![Foto da peça ampliada, dados demo, com Baixar foto e Fechar](assets/12-foto-ampliada.png)

Peças e fotos só mudam quando não há fechamento ou o mês está em rascunho. A foto é a prova visual; quem entra no valor é o custo da peça. **As fotos das peças não vão no PDF do fechamento** (decisão do produto): se o cliente precisar da prova, baixe a foto e envie à parte.

# Capítulo 7 — Fechamento: do rascunho ao pagamento

**Menu: Fechamento.**

![Fechamento em rascunho, cliente demo, painel atual](assets/05-fechamento.png)

## 7.1 Rascunho é vivo, não congela

Criar o rascunho **não** congela o mês. O rascunho é vivo: corrigir uma visita ou uma peça muda o total na hora. O congelamento acontece ao **Enviar para conferência**. Use o rascunho para revisar, não como trava.

O **PDF do rascunho** também é vivo e traz a faixa "Documento de conferência — não é fatura definitiva". Se você corrigir o mês depois de gerar o PDF, o arquivo antigo fica desatualizado: gere de novo.

## 7.2 Enviar, a Fatura externa da Receita Federal e a regra da diferença

Ao enviar para conferência, o mês congela e libera o registro da **Fatura externa da Receita Federal** — a fatura oficial do mês, emitida na Receita Federal, fora do sistema. Informe número, total, emissão e, se quiser, o **vencimento** (opcional).

- **Fatura igual:** pode marcar como faturado.
- **Fatura menor que o apurado:** fica registrada como evidência, mas **bloqueia** marcar como faturado e pagar, enquanto faltar valor a cobrar. O painel mostra um único aviso claro com a diferença.
- **Fatura maior:** o painel avisa a diferença para você conferir, sem bloquear. A fatura externa é o valor oficial a cobrar.

Existe **um só** registro de fatura por mês: não há "fatura complementar". Corrigir a fatura é corrigir esses campos.

**Ordem certa para corrigir a fatura:** em **Enviado** ou **Faturado**, corrija direto na tela. Em **Pago**, primeiro reabra com motivo, envie de novo para conferência e só então corrija — em rascunho, o sistema não aceita fatura.

**Sem a fatura salva, o Marcar como faturado fica bloqueado.** O fechamento é um ciclo, e um passo depende do anterior: primeiro salva-se a **Fatura externa da Receita Federal** — e ela não pode ser menor que o apurado —; só então o **Marcar como faturado** libera; e só depois do faturado é que se registra o **pagamento**.

![Fatura menor que o apurado, dados demo: um único aviso com a diferença e Marcar como faturado bloqueado](assets/13-fatura-menor.png)

**Quando a fatura divergir, resolva nesta ordem:** não corrija o total calculado à mão — o sistema mostra a diferença de propósito. Compare linha por linha no detalhamento: visitas e horários, horas por faixa, peças e custos, e qual vigência valia em cada data. Teste as hipóteses uma por uma: peça contada de um lado só, visita com o tipo errado, vigência que começou no meio do mês. Diferença de centavos pode ser arredondamento; um valor redondo, não. Se a fatura externa estiver errada, corrija ou reemita a fatura; se o cálculo estiver errado, reabra com motivo, corrija e envie de novo. Nunca registre pagamento por valor diferente da fatura.

## 7.3 Os quatro estados

| Estado | O que dá para fazer |
|---|---|
| **Rascunho** (vivo) | Corrigir visitas, peças e fotos; PDF de conferência; enviar. |
| **Enviado / Em conferência** (congelado) | Registrar ou corrigir a fatura; marcar como faturado; PDF; reabrir com motivo. |
| **Faturado** | Corrigir a fatura; registrar pagamento; PDF; reabrir com motivo. |
| **Pago** | PDF; resumo para WhatsApp; reabrir com motivo. |

O PDF interno está disponível em qualquer estado, não só no Pago.

## 7.4 O PDF do fechamento

O PDF A4 traz a **logo da empresa**, as visitas, as faixas e as peças — **sem as fotos das peças**. Ele é documento interno de conferência/cobrança, não é nota fiscal, mesmo quando o título lembra fatura.

Podem aparecer **dois totais**: o **Total a faturar** em destaque é o total **calculado** pelo sistema; a fatura externa oficial aparece em linha separada. Se a fatura foi maior, o valor oficial a cobrar é o da fatura externa — confira as duas linhas antes de enviar a alguém.

## 7.5 Pagamento

O pagamento é manual, integral e igual ao total da fatura externa: valor recebido, CNPJ do pagador igual ao do cliente e referência PIX nunca usada. Sem CNPJ do cliente, sem fatura, ou com fatura menor que o apurado, o pagamento é bloqueado.

O dinheiro acontece fora do sistema, no banco; os três dados são o que faz o registro servir de comprovante. Valor igual ao total da fatura evita dar como pago o que o cliente ainda deve — não há pagamento parcial nem arredondado. CNPJ do pagador igual ao do cliente garante que o dinheiro veio de quem devia. Referência PIX única impede contabilizar o mesmo comprovante duas vezes. Se o cliente pagou valor diferente, resolva a fatura antes de registrar o pagamento. O PDF interno é opcional: serve de conferência e de resumo para enviar, não é nota fiscal.

Hoje esse registro é sempre manual, como descrito acima. Há um plano de automatizá-lo, com o sistema lendo a fatura e o comprovante — está no **Apêndice D**, como desenvolvimento futuro, ainda sem data. Enquanto ele não chega, o caminho é este capítulo.

## 7.6 Reabrir com motivo

Reabrir volta o mês ao rascunho e o motivo fica no histórico. **A fatura anterior continua registrada** e o pagamento anterior fica preservado no histórico: ao enviar de novo, confira se aquela fatura ainda é a certa ou corrija os campos. Depois da correção, envie de novo para conferência.

## 7.7 Exemplo histórico: fatura menor (Padaria Aurora)

> **Exemplo histórico, de antes da regra atual — não é o caminho de hoje.** Num mês antigo da Padaria Aurora, as visitas somavam R$ 600,00 + R$ 1.716,00 + R$ 1.320,00 = **R$ 3.636,00** e havia uma peça de **R$ 85,00**: total apurado **R$ 3.721,00**. A fatura externa foi de R$ 3.636,00 — exatamente sem a peça — e, na época, o mês foi pago assim. As datas daquele registro antigo não fecham entre si e por isso não são reproduzidas aqui. **Hoje** o painel bloquearia faturar e pagar até a fatura ser corrigida ou o cálculo ser refeito. A lição continua valendo: quando a diferença for um valor redondo, procure primeiro uma peça contada de um lado só.

# Capítulo 8 — Abono, por hora e mensal fixo

**Menu: Parâmetros (contrato) e Lançamentos (visitas).**

A ordem das visitas do mês é a ordem das datas; se houver duas no mesmo dia, vale a ordem em que foram lançadas.

## 8.1 Abono: visita incluída se lança como Cobrado

Esta é a regra mais importante do capítulo:

> **Lance as visitas do abono como Cobrado.** O sistema conta só as visitas Cobrado, na ordem das datas, e põe a zero as horas das primeiras, até a cota. Se você lançar as incluídas como "Sem cobrança", elas não consomem a cota e a visita seguinte entra incluída por engano. **Sem cobrança e Ausência não consomem cota.**

Exemplo: abono de R$ 800,00 com 2 incluídas. Três visitas Cobrado no mês: as duas primeiras ficam R$ 0,00 de horas; a terceira, de 4 horas normais a R$ 180,00, vale R$ 720,00. Com uma peça de R$ 120,00, o mês é R$ 800,00 + R$ 720,00 + R$ 120,00 = **R$ 1.640,00**. Peças são cobradas também nas visitas incluídas.

**Dois cuidados com a cota.** Se você lançar depois uma visita com data mais antiga do que outra que já estava lançada, a ordem muda: a incluída passa a ser a mais antiga, e a outra pode passar a cobrar — confira a lista do mês depois de lançar. E a visita incluída vale zero por inteiro: mesmo que ela caia em horário extra, especial, sábado, domingo ou feriado, não entra diferença nenhuma; a cota cobre a visita toda, não só as horas normais.

**O abono não se parte.** O valor do abono mora no contrato, não na vigência: ele é cobrado uma vez por mês, inteiro, mesmo que você cadastre uma vigência nova no meio do mês. A vigência nova muda só o preço das horas das visitas daquele dia em diante — no abono, só das visitas que passam da cota.

## 8.2 Por hora

Cada visita Cobrado é cobrada pelas horas desde a primeira. Sem visita, não há cobrança de horas; peças só existem dentro de uma visita.

## 8.3 Mensal fixo: procedimento completo

1. Em **Parâmetros**, ao criar o contrato, escolha **Mensal fixo** (a outra opção é Variável) e informe a mensalidade. O valor pode ser digitado com vírgula, por exemplo 1.500,00.
2. Cadastre a vigência com os preços por hora: ela vale para os serviços extras.
3. Em cada lançamento desse contrato, escolha o **Tratamento da cobrança**: **Incluído** (visita comum, já paga pela mensalidade) ou **Extra** (serviço à parte). O campo aparece também em Sem cobrança e Ausência, e precisa ser escolhido; mas só **Cobrado + Extra** cobra horas.
4. Confira a prévia: Incluído mostra R$ 0,00 de horas; Extra mostra as horas pelas faixas.

Na lista de lançamentos do mês, a visita incluída aparece marcada como **Incluído** no lugar do valor, e a **Visão geral** separa a contagem do mês em **Cobertas pela mensalidade** e **Com cobrança extra** — nada de R$ 0,00 solto, que parecia erro.

**Total = mensalidade + horas dos extras + peças.** A mensalidade entra **mesmo em mês sem nenhuma visita**. O sistema não adivinha se a visita é incluída ou extra: quem decide é você, em cada lançamento.

![Formulário do contrato Mensal fixo, dados demo: mensalidade 1.500,00 e prazo de pagamento](assets/10-mensal-fixo.png)

# Capítulo 9 — Notificações

**Menu: sino no topo.**

| Aviso | O que significa |
|---|---|
| Contrato sem fechamento | Só aparece se uma **vigência do contrato cobre, total ou parcialmente, o mês anterior** e aquele mês não tem fechamento. Contrato sem vigência naquele mês não gera esse aviso. |
| Fatura divergente | Fatura externa diferente do apurado. Menor bloqueia; maior é para conferir (7.2). |
| Pagamento pendente / vencimento próximo | Mês fechado ainda não pago. |

**Abrir contrato** leva ao lugar de resolver; **Dispensar** marca como tratado e não altera nenhum valor. Se a situação continuar, o aviso pode voltar.

Na prática: contrato sem fechamento, abra o contrato, confira os lançamentos e crie o rascunho; fatura divergente, siga a ordem do capítulo 7.2; pagamento pendente, confira o recebimento com o cliente e registre-o em Fechamento. O sino mostra a quantidade de avisos não lidos.

# Capítulo 10 — Histórico

**Menu: Histórico.**

![Histórico atual, cliente demo](assets/06-historico.png)

O Histórico mostra só meses que **já saíram do rascunho**; rascunho não aparece aqui. Dá para procurar por **cliente ou CNPJ** e filtrar por ano, contrato, mês, tipo de contrato e pagamento. Os meses aparecem **do mais recente para o mais antigo**.

Cada linha é um contrato num mês, com cliente, o contrato identificado pelo nome completo (modelo, período das vigências e valor), total calculado, número e total da fatura externa, vencimento, situação do pagamento e data do pagamento. O Fechamento é a tela de trabalho do mês; o Histórico é o arquivo de todos os clientes.

Quando o filtro deixa **um cliente só**, uma faixa no topo mostra o **Acumulado do cliente** — total, já pago e pendente de todos os fechamentos dele —, os mesmos números do painel da tela do cliente em Parâmetros (capítulo 3).

Em cada mês: **Abrir mês**, **Baixar PDF interno**, **Resumo para WhatsApp** e **Histórico do cliente**. Não há botões de pagar nem de reabrir aqui: isso se faz em **Fechamento**, abrindo o mês.

# Capítulo 11 — Lixeira e exclusões definitivas

**Menu: Lixeira.**

| Vai para a Lixeira (tem volta) | É apagado de vez (sem volta) |
|---|---|
| Clientes e contratos removidos | Lançamentos, peças, fotos com o arquivo, equipamentos sem lançamentos, vigências e feriados |

Nem todo cliente ou contrato pode ir para a Lixeira: cliente com **contrato ativo ou equipamento** é bloqueado; contrato com **qualquer lançamento ou fechamento** também. Isso protege o histórico — cliente faturado não se apaga pela tela.

Ao restaurar, primeiro o cliente, depois o contrato; o contrato volta com as vigências. **Esvaziar a lixeira é definitivo** para o que está nela: antes de excluir de vez, o sistema cria um backup automático do banco, mas trate a ação com cuidado e confira o conteúdo antes. Cobranças históricas e peças de meses fechados não são apagadas ao esvaziar a lixeira.

A auditoria registra eventos específicos do sistema, como fotos de peça adicionadas e mudanças de estado do fechamento. Ela **não** é um registro geral de "quem fez o quê" em todas as telas.

# Capítulo 12 — Minha conta

**Menu: Minha conta.**

No computador, **Dados de acesso**, **Alterar senha** e **Sessões abertas** ficam em três cartões na mesma fila, e a **Verificação em duas etapas** vem logo abaixo, em toda a largura; depois dela fica o cartão **Dispositivos autorizados para recuperar a senha**. A tela mostra também a **data de criação da conta**. Este guia não diz se a verificação está ligada "hoje": confira na sua tela.

![Minha conta atual, dados demo: três cartões na mesma fila e a verificação em duas etapas abaixo](assets/09-minha-conta.png)

- **Editar dados:** nome e e-mail; a senha atual é pedida quando o e-mail muda, e trocar o e-mail encerra as outras sessões.
- **Alterar senha:** encerra todas as sessões abertas.
- **Verificação em duas etapas:** ao ativar com o aplicativo autenticador, o painel mostra **10 códigos de recuperação, uma única vez** — guarde-os fora do computador. Cada código serve uma vez: serve para entrar sem o aplicativo autenticador e também para recuperar a senha com código, no painel ou no aplicativo (veja "Esqueci a senha", logo abaixo). Dá para **regenerar** os códigos (os antigos deixam de valer) e **desativar** a verificação. Ativar a verificação encerra as outras sessões.
- **Dispositivos autorizados para recuperar a senha:** o cartão mostra os celulares que você autorizou no aplicativo Android a redefinir a sua senha com a impressão digital ou o rosto (a forma 1, logo abaixo). Cada celular aparece com o **nome do aparelho**, a data em que foi **autorizado** e a data do **último uso** para redefinir a senha — ou o aviso de que ele ainda não foi usado para isso. Se você trocar de celular, perder o aparelho ou não reconhecer um nome da lista, revogue a autorização ali mesmo: toque em **Revogar autorização**, confirme com a sua **senha atual** e toque em **Confirmar revogação** — o celular perde a autorização na hora, e a senha da conta não muda. Sem nenhum celular autorizado, o cartão mostra **Nenhum dispositivo autorizado**; a autorização é feita no aplicativo Android (capítulo 1), nunca pelo painel.
- **Alterar senha** (quando você sabe a senha atual) é diferente de **Esqueci a senha** (quando você não sabe mais): a troca normal é o cartão **Alterar senha**, acima; a recuperação de quem esqueceu está explicada na seção seguinte.

Nas sessões abertas, **Encerrar** desconecta aquela sessão na hora; na sessão atual, o botão é **Encerrar e sair**.

## Esqueci a senha: as duas formas de recuperar

Se você esqueceu a senha, dá para criar uma nova por conta própria, de duas formas. As duas pedem a preparação do capítulo 1 — feita antes, enquanto você ainda sabia a senha.

**Primeiro, uma coisa que confunde:** o link **Esqueci minha senha** **não fica sempre visível** na tela de entrada. Ele só aparece **depois de 5 tentativas erradas de entrar**, quando o painel bloqueia as tentativas por um tempo, para proteger a conta. Não se assuste: é normal, é assim mesmo. Errou a senha 5 vezes, o painel bloqueia e mostra o link — é por ele que começa a recuperação com código (forma 2). No aplicativo Android acontece o mesmo: o link **Esqueci minha senha** também só aparece na tela de entrada depois das tentativas erradas.

### Forma 1 — pelo celular (aplicativo Android)

É a forma mais simples, e usa o celular que você autorizou no capítulo 1:

1. Abra o **aplicativo Android**. Repare: o aplicativo costuma continuar com a sua sessão aberta, mesmo que você tenha esquecido a senha — é justamente isso que permite recuperar por ele.
2. Entre em **Minha conta** e toque em **Redefinir senha**.
3. Escreva a **senha nova**.
4. Confirme com a **impressão digital ou o rosto**, do jeito que o celular pedir.

Pronto: você continua dentro do aplicativo, já com a senha nova.

Esta forma só funciona se **aquele celular foi autorizado antes** (capítulo 1) e se o aplicativo **ainda está com a sessão aberta**. Se o aplicativo saiu da conta, ou se o celular nunca foi autorizado, use a forma 2 — ou fale com o suporte técnico.

### Forma 2 — com a verificação em duas etapas (no computador ou no aplicativo)

Esta forma usa um código da verificação em duas etapas, e dá para fazer **no computador, pelo painel web**, ou **no celular, pelo aplicativo Android** — o caminho é o mesmo, só muda a tela:

1. Na tela de entrada — do painel, no computador, ou do aplicativo, no celular —, depois das 5 tentativas erradas (como explicado acima), clique ou toque em **Esqueci minha senha**. No aplicativo, a tela que abre se chama **Redefinir senha**.
2. Escreva o seu **e-mail** e **um código**, à sua escolha:
   - o código de **6 números** do aplicativo autenticador, **ou**
   - **um dos códigos de recuperação** que você guardou ao ativar a verificação em duas etapas. Atenção: cada código de recuperação **só pode ser usado uma vez** — depois de usado, ele não serve de novo.
3. Escreva a **senha nova**.

Pronto: a senha muda, e só ela. A **verificação em duas etapas continua ativa**, do mesmo jeito que estava — ela não é desligada nem precisa ser configurada de novo. E você entra na hora com a senha nova, na mesma tela onde fez a recuperação.

### Depois de trocar, todas as sessões fecham

Por segurança, ao criar uma senha nova — por qualquer uma das duas formas — **todas as sessões abertas em outros aparelhos são encerradas**. É proposital: se alguém estivesse dentro da sua conta, essa pessoa sai junto. Você vai precisar entrar de novo, com a senha nova, em cada aparelho.

### E se nenhuma das duas formas funcionar?

Se o celular não foi autorizado **e** você não tem nem o aplicativo autenticador nem nenhum código de recuperação guardado, não há como recuperar por conta própria: nesse caso, a redefinição continua sendo com o **suporte técnico**.

> **Não confunda as duas coisas.** Esta seção é sobre a **senha**. A verificação em duas etapas (o código de 6 números ao entrar) continua sendo pedida na entrada, como sempre — recuperar a senha não muda isso.

# Capítulo 13 — Suporte e a mascote

**Menu: Suporte. A mascote flutua no canto da tela.**

![Módulo Suporte atual, com a mascote no canto](assets/07-soporte.png)

Em **Suporte** ficam: **Suporte técnico** (e-mail e página profissional de quem fez o sistema), **Guia da Central Noturna** (este guia em PDF — o arquivo é o da **versão instalada** no painel, não uma busca automática da "mais nova"), **Aplicativo Android** (o cartão mostra a versão mais nova do aplicativo para celular e o botão para baixar e instalar; o capítulo 15 explica como o aplicativo funciona) e **Mascote** (mostrar, esconder e dar nome). Quem administra o painel vê ainda cartões de configuração do ajudante inteligente; quem só opera não precisa mexer neles.

## O que a mascote faz — e os limites

Clique na mascote para conversar; arraste se ela estiver na frente de um botão. Ela responde sobre a tela e, quando você pede, **troca de módulo** pelo caminho seguro. Ela não salva, não apaga, não fecha mês, não paga e não manda mensagem a cliente.

Os lembretes e o radar de pendências acompanham o estado atual do trabalho: ao criar um fechamento ou registrar uma fatura, o aviso muda na hora. O radar fica na **Visão geral**, recolhido num selo **Radar de pendências · N**: ele não abre sozinho por cima das outras coisas. Toque no selo para abrir o painel — ele cabe na tela, também no celular, e o botão **Fechar radar** fica no topo, sem precisar rolar a página. O radar lista as três pendências mais urgentes; quando há mais, ele avisa com **+N mais pendências** — as outras continuam lá, só não aparecem na lista curta. **Um bloqueio de verdade nunca fica escondido atrás do selo:** se a fatura registrada estiver abaixo do total apurado, o aviso de que o fechamento fica bloqueado para faturar e pagar aparece por inteiro mesmo com o radar recolhido, com o cliente e o mês, até a fatura ser corrigida ou você fechar o aviso.

![A mascote com a conversa aberta, dados demo](assets/14-mascote.png)

Para mexer nela: clique para abrir a conversa e clique de novo, ou em **Fechar**, para fechar; arraste com o mouse ou com o dedo para outro canto — ela lembra onde ficou — e, com o teclado, mova com as setas. Para trabalhar sem ela, desligue no cartão **Mascote**, em Suporte, e ligue no mesmo lugar quando quiser de volta. Escreva a dúvida com as suas palavras, por exemplo "onde registro uma visita?": quando a resposta tiver um botão **Mostrar**, ele leva ao módulo ou aponta o controle, dentro dos limites abaixo. O tutorial avança com **Seguinte**, volta com **Anterior** e sai com **Sair do tutorial**. Para baixar este guia: **Suporte**, cartão **Guia da Central Noturna**, **Baixar guia em PDF**; quando o painel for atualizado, baixe de novo.

Limites reais, para não esperar o que ela não faz:

- Ela **não aponta** controles sensíveis, ambíguos, desabilitados ou fora da vista.
- Se o controle está em outro módulo, ela pode levar você até lá, mas **não aponta o controle depois** da troca.
- O tutorial explica passo a passo, mas **não navega nem aponta em todos os passos**.
- Se um pagamento pendente bloquear a troca de tela, ela avisa e oferece **Continuar navegando mesmo assim**: a decisão é sua.
- O convite ao tutorial aparece no máximo uma vez por sessão; **Agora não** encerra o assunto.

Comandos da conversa: `/tuto` para o tutorial do módulo e `/livre` antes de uma pergunta mais aberta. Se o ajudante inteligente não estiver ligado, o modo livre fica indisponível, mas a conversa sobre a tela e o tutorial continuam funcionando. O aviso no pé da conversa explica o que acontece nesse modo: o ajudante recebe só o sentido da pergunta e as informações do sistema; a pergunta, do jeito que você escreveu, não é enviada. O modo livre depende da configuração do administrador e, nesta versão, **não há um teto de custo configurado** para ele: use quando precisar, não como busca geral. Nunca escreva na conversa senhas, cartões ou dados sigilosos de clientes.

Chame uma pessoa quando não conseguir entrar, um erro se repetir, um total não bater ou algo parecer errado nos dados. Informe cliente, mês e o que aparece na tela.

# Capítulo 14 — Rotina mensal e perguntas frequentes

| Quando | O que fazer |
|---|---|
| Todo dia | Registrar as visitas com horários reais, pausas e máquina. No abono, incluída também é **Cobrado**. |
| Durante o mês | Peças e fotos de antes e depois. |
| Fim do mês | Conferir a Visão geral, criar o rascunho (vivo) e revisar. |
| Depois da conferência | Enviar, registrar a fatura externa e **conferir a diferença: fatura menor bloqueia faturar e pagar**. |
| No recebimento | Marcar como faturado e registrar o pagamento integral, com CNPJ e referência PIX nova. |
| Começo do mês | Abrir as Notificações: "Contrato sem fechamento" só vem de contrato com vigência no mês anterior. |

## O que nunca fazer

- Nunca digite outro total por cima do total calculado: resolva a divergência (7.2).
- Nunca registre pagamento parcial ou arredondado, nem reutilize uma referência PIX.
- Nunca invente um CNPJ, um preço ou um horário para passar adiante.
- Nunca lance visita sem associar a máquina, nem a visita incluída do abono como Sem cobrança.
- Nunca altere peças ou fotos de mês enviado sem reabrir com motivo: os botões travados têm motivo.
- Nunca esvazie a lixeira sem conferir o que há dentro.

## Perguntas frequentes

**Preciso de CNPJ para começar?** Sim: cliente novo sem CNPJ válido não pode ser criado. O CNPJ pode ter letras nas 12 primeiras posições e 2 dígitos no fim, com ou sem máscara. Cliente antigo sem CNPJ continua, com o pagamento bloqueado.

**A visita incluída no abono é "Sem cobrança"?** Não. Lance como **Cobrado**; o sistema zera as horas das primeiras visitas Cobrado até a cota. Sem cobrança e Ausência não consomem cota.

**Mensal fixo sem visita no mês cobra?** Sim, a mensalidade entra mesmo sem visitas. Só Cobrado + Extra cobra horas à parte.

**Criei o rascunho. O total está travado?** Não: rascunho é vivo. Trava ao enviar para conferência. PDF de rascunho antigo pode ficar desatualizado.

**A fatura veio menor. Reabro e corrijo a fatura?** Não nessa ordem: em rascunho o sistema não aceita fatura. Em Enviado ou Faturado, corrija direto; em Pago, reabra, envie de novo e só então corrija. Não existe fatura complementar.

**Posso editar o contrato depois de enviar um mês?** Não: com qualquer mês fora do rascunho, a edição do contrato é bloqueada. Preço muda com nova vigência; o resto, fale com o suporte técnico.

**Apaguei uma visita, peça ou foto por engano.** Essas exclusões são definitivas e não estão na Lixeira. Só clientes e contratos têm restauração.

**Não consigo excluir a visita.** Provavelmente ela tem peças vinculadas, ou o mês já foi enviado. Leia a mensagem: ela diz o motivo e o caminho.

**A foto amplia?** Sim: **Ampliar** e **Baixar foto**. Até 5 por lado, JPEG/PNG de até 10 MB. As fotos não vão no PDF do fechamento.

**Existe aplicativo para celular?** Sim: o aplicativo Android (capítulo 15) faz o mesmo trabalho do painel, com a mesma conta e os mesmos dados. Só a mascote e a conversa do Suporte ficam no painel web.

**A foto da peça pode ser tirada na hora?** No aplicativo, sim: **Adicionar**, câmera, **Tirar foto** e **Usar foto** (capítulos 6 e 15). No painel aberto no navegador do celular, depende do aparelho e do navegador.

**Esqueci de cadastrar o feriado e marquei a caixa Feriado.** A caixa não cria feriado: cadastre a data em Parâmetros primeiro. Ativar ou desativar feriado recalcula meses abertos.

**Início igual ao fim registra 24 horas?** Não: o sistema recusa a visita e não salva. Use os horários reais.

**O PDF tem dois totais. Qual vale?** O destaque é o calculado; a fatura externa, em linha separada, é o oficial a cobrar.

**Perdi o aplicativo autenticador.** Entre com um código de recuperação (cada um serve uma vez) e regenere os códigos em Minha conta.

**Esqueci a minha senha.** Há duas formas de criar uma nova por conta própria (capítulo 12): pelo celular autorizado, em **Minha conta → Redefinir senha**, confirmando com a digital ou o rosto; ou pelo link **Esqueci minha senha** — que só aparece depois de 5 tentativas erradas de entrar, no painel ou no aplicativo —, com o código de 6 números do aplicativo autenticador ou um código de recuperação (cada um serve uma vez). As duas formas pedem a preparação do capítulo 1. Sem celular autorizado e sem nenhum código, a redefinição é com o suporte técnico.

**Esqueci de lançar uma visita e o mês já foi enviado.** Reabra o fechamento com motivo, lance a visita e envie de novo. A reabertura fica no histórico do mês.

**Mudei o preço da hora. E os meses antigos?** Nada muda: cadastre uma nova vigência com a data do reajuste. Se uma vigência foi cadastrada errada e já há mês enviado usando-a, não a apague para "consertar" o passado; fale com o suporte técnico.

**A máquina aparece "Sem histórico".** Nenhuma visita foi registrada com ela. Associe a máquina no lançamento e o histórico passa a existir.

**Por que o sábado ficou mais caro?** No sábado todas as horas são extras; no domingo e em feriado, especiais. É a regra do contrato, não erro de conta.

**O cliente faltou, ou o serviço não será cobrado.** Falta é **Ausência**, registrada como ocorrência, sem horas. Serviço sem cobrança é **Sem cobrança**, com o motivo — nunca para a visita incluída do abono.

## Glossário

| Termo | Significado |
|---|---|
| **Abono** | Valor mensal com visitas incluídas; incluída se lança como Cobrado. |
| **Mensal fixo** | Mensalidade cobre as visitas comuns; Cobrado + Extra cobra à parte. |
| **Rascunho** | Mês vivo, ainda corrigível; congela no envio. |
| **Fatura externa da Receita Federal** | A fatura oficial do mês, emitida na Receita Federal, fora do sistema; registra-se no fechamento. |
| **Vigência** | Preços e pausas do contrato a partir de uma data. |
| **Divergência** | Diferença entre a fatura externa e o total apurado. |

# Capítulo 15 — O aplicativo Android

**Menu: aplicativo Central Noturna, na tela do celular.**

Além do painel no navegador, a Central Noturna tem um **aplicativo para celular Android**. É a mesma conta e são os mesmos dados: o que você salva no aplicativo aparece no painel, e o que salva no painel aparece no aplicativo. Dá para fazer no aplicativo o mesmo trabalho dos outros capítulos — clientes, contratos e vigências, equipamentos, lançamentos, peças e fotos, anexos das visitas, fechamento, histórico, lixeira, feriados e a sua conta. A versão atual do aplicativo é a **1.2.8**.

Este capítulo não repete as regras: elas são as mesmas dos capítulos de cada assunto, e aqui ele mostra **as telas do celular**, com exemplos nos clientes deste guia — o **Mercado Bom Dia** (abono) e a **Padaria Aurora** (por hora).

## 15.1 Baixar e atualizar

Para instalar pela primeira vez, abra o painel no computador, entre em **Suporte** e use o cartão **Aplicativo Android**: ele mostra a versão mais nova e o botão para baixar e instalar.

Quando sai uma versão nova, o aplicativo avisa sozinho: um cartão **Atualização disponível** aparece no **Início** e em **Minha conta**. Toque em **Baixar atualização** — a versão nova baixa em segundo plano — e, quando o cartão disser que está pronta, toque em **Instalar**. Atualizar não apaga nada: a sessão e os dados continuam.

Este guia também está dentro do aplicativo: em **Minha conta**, o cartão **Guia de primeiros passos** tem o botão **Baixar guia (PDF)** — a captura está na seção 15.2.

## 15.2 Entrar: a sessão e a biometria

A entrada é com o mesmo e-mail e a mesma senha do painel. A diferença é a sessão: no aplicativo ela **não tem o limite de 8 horas do painel** (capítulo 1) e o aplicativo só pede a senha de novo se a senha ou o e-mail da conta forem trocados. No uso normal, você abre o aplicativo e já está dentro.

Ao abrir, o aplicativo pode pedir o desbloqueio com a **biometria do aparelho** — a impressão digital ou o rosto que o celular já conhece. É esta tela:

![Tela de entrada do aplicativo: a sessão guardada pede o desbloqueio com a biometria; abaixo, o botão para entrar com e-mail e senha.](assets/15-android-entrada.png)

Se o aparelho **não tem biometria cadastrada** — nem impressão digital, nem rosto —, esta tela nem aparece: o aplicativo abre direto a sessão guardada, sem pedir nada.

Nesta tela, a biometria só abre a sessão que já está guardada; ela não substitui a senha para entrar. (Outra coisa é **Redefinir senha** em Minha conta, com o celular autorizado: lá a digital ou o rosto confirmam a criação de uma senha nova — capítulos 1 e 12.) Se a biometria falhar, toque em **Entrar com e-mail e senha** e preencha o formulário — o mesmo do painel:

![Formulário de entrada do aplicativo, com o mesmo e-mail e a mesma senha do painel web.](assets/16-android-login.png)

Quem liga e desliga a biometria é você, em **Mais → Minha conta**: a chave **Desbloqueio por biometria** fica na mesma tela das suas sessões, da troca de senha e do cartão **Sobre o app**, que mostra a versão instalada — hoje, a **1.2.8**. É também em **Minha conta**, no aplicativo, que fica **Autorizar este celular para recuperar a senha** — a preparação do capítulo 1, que depois permite usar **Redefinir senha** na mesma tela se você esquecer a senha (capítulo 12). O restante de Minha conta funciona como no painel (capítulo 12).

![Minha conta no aplicativo: as sessões, a chave da biometria, a versão instalada e o cartão do guia em PDF.](assets/25-android-conta.png)

## 15.3 As telas do aplicativo

A barra de baixo tem quatro destinos: **Início**, **Lançamentos**, **Fechamento** e **Mais**. Em quase todas as telas, o botão redondo **(+)**, no canto de baixo, cria o item daquela tela — uma visita, um cliente, uma peça.

**Início** é a primeira tela: o total apurado do mês, as pendências que pedem atenção e os seus clientes com o total de cada um. Na captura, dezembro soma **R$ 5.361,00** nos dois clientes — é o mesmo número que o painel mostra, porque os dados são os mesmos.

![Tela inicial do aplicativo: o total do mês, uma pendência do Mercado Bom Dia e os clientes com os totais.](assets/17-android-inicio.png)

**Lançamentos** mostra as visitas do mês do cliente e do contrato escolhidos no topo da tela, com os botões **‹ Anterior** e **Próximo ›** para trocar de mês. O cartão roxo traz o **Total do mês** e, logo abaixo do total, a **linha da composição**: de onde o total sai.

![Lançamentos do Mercado Bom Dia em dezembro: o total do mês e a linha da composição logo abaixo.](assets/18-android-lancamentos.png)

**Exemplo — conferir a conta do mês sem abrir o painel.** Na captura, o Mercado Bom Dia fechou dezembro com **R$ 1.640,00**, e a linha da composição explica o total: **Abono R$ 800,00 · Visitas R$ 720,00 · Peças R$ 120,00**. A visita de 2 de dezembro aparece com **incluída** e **R$ 0,00** — ela usou a cota do abono — e com o acréscimo **+ Peças R$ 120,00** da peça trocada nela; o botão **Peças** da visita abre as fotos dela (seção 15.5), e o botão **Anexos**, ao lado dele, guarda as imagens de evidência da visita (seção 15.6). Como a cota, as visitas excedentes e as peças entram na conta é a regra do capítulo 8: aqui, basta ler a linha. Repare também no aviso no topo: o mês já foi **enviado para conferência** (capítulo 7), por isso a tela não deixa alterar as visitas.

**Exemplo — registrar uma visita.** Com o cliente, o contrato e o mês na tela, toque no botão **(+)** : o formulário **Novo atendimento** já abre nesse cliente e nesse contrato. Preencha a data, o tipo da visita, o início e o fim, as pausas e as máquinas atendidas. Antes de salvar, confira a faixa **Como este total foi calculado — prévia da visita**, no fim do formulário: ela mostra as horas por faixa e o valor enquanto você preenche. Na captura, a visita da Padaria Aurora cai no dia 1º de janeiro, feriado, e a prévia mostra as 9 horas na faixa **Especial** — as faixas e os tipos de visita são os dos capítulos 5 e 6.

![Formulário de visita do aplicativo, já aberto na Padaria Aurora, com a prévia do cálculo no fim da tela.](assets/19-android-nova-visita.png)

**A ficha do cliente** fica em **Mais → Clientes → nome do cliente**. É nela que moram os contratos do cliente — com o botão **Vigências** de cada um — e os equipamentos dele. Cadastrar e editar seguem os capítulos 3 e 4; a tela do celular só muda o caminho.

![Ficha do Mercado Bom Dia no aplicativo: o contrato de abono, as vigências e os equipamentos, com o botão redondo (+).](assets/20-android-ficha-cliente.png)

**Fechamento** reúne o mês em trabalho: o **Total apurado**, a situação e o **Resumo do mês** — horas, abono, visitas incluídas e excedentes e as peças, item a item. Na captura, o resumo do Mercado em dezembro confere com a linha da composição de Lançamentos: são os mesmos **R$ 1.640,00** vistos de outro jeito. Enviar, registrar a fatura externa e marcar o pagamento são os passos do capítulo 7.

![Fechamento do Mercado Bom Dia em dezembro: o total apurado, a situação (Enviado) e o resumo do mês.](assets/21-android-fechamento.png)

Em **Mais** ficam também **Histórico** (capítulo 9), **Lixeira** (capítulo 11) e **Feriados** (capítulo 6), com as mesmas regras do painel.

## 15.4 Quando algo dá errado: a janela de aviso

Quando um salvamento não dá certo ou uma ação não pode ser feita, o motivo aparece numa **janela no meio da tela**, com o que aconteceu e o que fazer. Leia e toque em **Entendi** para fechar; algumas janelas têm **Ver detalhes**, quando há mais informação para mostrar. A janela aparece onde você está olhando: não é preciso rolar a tela até o topo para encontrar o aviso.

**Exemplo.** Na Padaria Aurora, a visita de 5 de janeiro tem a peça **Resistência do forno** lançada nela. Ao tentar **Excluir** essa visita, o aplicativo mostra a janela da captura: **Este lançamento possui peças vinculadas e não foi excluído.** A visita continua lá — para excluí-la, seria preciso excluir a peça antes (capítulo 6).

![A janela de aviso do aplicativo: excluir a visita com peças é recusado, e o motivo aparece no meio da tela.](assets/24-android-erro.png)

Os erros de preenchimento continuam **debaixo do campo** que precisa de correção — por exemplo, um CNPJ que já existe. Nada mudou nas regras: mudou só onde o aviso aparece.

## 15.5 Fotos das peças com a câmera

A tela **Peças** de uma visita — botão **Peças** no cartão da visita, em Lançamentos — mostra cada peça com o nome, a máquina, o valor e os quadros **Antes** e **Depois** com as fotos. Na captura, a peça da visita de 5 de janeiro da Padaria Aurora, com uma foto de cada lado:

![Tela de peças da visita: a Resistência do forno, com as fotos do Antes e do Depois.](assets/22-android-pecas.png)

Para fotografar sem sair do aplicativo, toque no botão **(+)** desta tela e escolha **Foto de antes** ou **Foto de depois**: a câmera do próprio aplicativo abre, com os botões **Tirar foto** e **Cancelar**. Na primeira vez, o celular pede a permissão da câmera — é só permitir. Também dá para mandar uma foto que já está no celular, em **Foto da galeria**. Conferir a foto grande, **Usar foto** ou **Tirar outra**, o limite de 5 fotos por lado e o que acontece ao excluir uma foto são os mesmos do painel: estão no capítulo 10.

## 15.6 Anexos da visita

Além das fotos das peças, a visita pode guardar **anexos**: imagens soltas que servem de evidência daquele atendimento — o local como foi encontrado, o equipamento antes do serviço, um documento da visita. Eles ficam no botão **Anexos** do cartão da visita, em **Lançamentos**, ao lado do botão **Peças**. A diferença para a seção 15.5: as fotos de Antes e Depois são de **uma peça**; os anexos são da **visita inteira**.

Para adicionar, abra os **Anexos** da visita e use um dos botões de **Adicionar anexo**:

- **Câmera**: a câmera do próprio aplicativo abre para fotografar na hora. Na primeira vez, o celular pede a permissão da câmera — é só permitir.
- **Galeria**: escolhe uma imagem que já está no celular.

Vale imagem **JPEG ou PNG, de até 2 MB** cada uma. Cada anexo aparece na lista com a miniatura e o nome: toque nele para ver grande — na janela que abre, **Abrir em outro app** abre a imagem com outro aplicativo do celular — e toque no ícone da **lixeira**, na lista, para excluir; o aplicativo pede a confirmação antes de apagar.

![Tela de anexos da visita de 5 de janeiro da Padaria Aurora: os botões Câmera e Galeria e o anexo já guardado, com a miniatura, o nome e os botões de abrir e excluir.](assets/26-android-anexos.png)

**Mês fechado não aceita anexo novo.** Quando o mês da visita sai do rascunho (capítulo 7), a tela de anexos mostra o aviso **Este mês está fechado e não permite alterar anexos** e os botões de adicionar e excluir somem: os anexos que já estão lá continuam visíveis para consultar, mas nada entra nem sai. Para voltar a mexer nos anexos de um mês assim, primeiro reabra o fechamento (capítulo 7.6).

![Anexos de uma visita de dezembro, mês já enviado: o aviso de mês fechado no topo e nenhum botão de adicionar ou excluir.](assets/27-android-anexos-mes-fechado.png)

No **painel web**, os anexos aparecem em modo **somente leitura**: o botão **Anexos** da linha da visita, em **Lançamentos**, abre as miniaturas; clique em uma para ampliar e baixar a imagem. O painel web não adiciona nem exclui anexos — isso continua exclusivo do aplicativo Android. Por isso, ao tentar excluir uma visita que tem anexos — no painel web ou no aplicativo —, o aviso explica que os anexos precisam ser excluídos primeiro no aplicativo Android. A proteção vale no sistema inteiro: enquanto a visita tiver anexos, ela não é excluída em nenhuma tela.

## 15.7 O que o aplicativo não tem

Duas coisas ficam **só no painel web**:

- A **mascote flutuante** e a conversa dela (capítulo 13).
- O módulo **Suporte** com o chat do ajudante.

O resto — inclusive este guia em PDF, em **Minha conta** — está no aplicativo.

# Apêndice A — No celular

![Painel atual no celular, menu horizontal](assets/08-movil.png)

Este apêndice é sobre o **painel web aberto no navegador do celular**. Para trabalhar no celular, prefira o **aplicativo Android** (capítulo 15), feito para essa tela. No navegador, o menu é **horizontal**, no topo, e as telas viram uma coluna; tabelas largas rolam para o lado. Ao adicionar foto, o celular pode oferecer a câmera ou os arquivos — isso depende do aparelho e do navegador, não é garantido pelo painel. Se a mascote cobrir um botão, arraste-a para outro canto.

# Apêndice B — O que já está no painel e o que está pendente

Versões antigas deste guia listavam como "futuro" coisas que **já existem**: estados do fechamento em português, contrato mensal fixo, busca e filtros do Histórico, calendário inicial de feriados oficiais, pausas configuráveis na vigência, CNPJ alfanumérico, foto ampliada, PDF com logo e o módulo Suporte com a mascote. Tudo isso está descrito nos capítulos, como funciona hoje.

Pendências reais, sem promessa de data: um teto de custo para o modo livre da mascote (hoje não configurado — capítulo 13) e a leitura automática da fatura e do comprovante de pagamento para fechar o mês sem digitação (Apêndice D — ainda em definição com o cliente). Quando algo mudar, o capítulo correspondente será reescrito e a versão deste guia, atualizada.

# Apêndice C — Contato e "se algo der errado"

O canal do painel é o cartão **Suporte técnico**, em Suporte: e-mail de Wilkin Barban Rosabal, desenvolvedor do sistema (wilkin.barban@gmail.com), e a página profissional dele. Não há, no módulo Suporte, um contato comercial nem horário de atendimento combinado; este guia não inventa um.

| Sintoma | O que fazer |
|---|---|
| Sessão terminou | Entre de novo; o limite total é de 8 horas, com aviso e opção de continuar. |
| Esqueci a senha | Recupere pelo celular autorizado ou com o código do autenticador ou um código de recuperação, no painel ou no aplicativo (capítulos 1 e 12). Sem nenhum dos dois, fale com o suporte técnico. |
| Lançamento recusado ou prévia com erro | Confira vigência da data, feriado no calendário e horários. |
| Peças desabilitadas | Associe a máquina; confira se o mês não foi enviado. |
| Não exclui a visita | Peças vinculadas ou mês enviado: leia a mensagem. |
| Fatura menor | Corrija a fatura em Enviado/Faturado, ou reabra para corrigir o cálculo e envie de novo. |
| Pagamento recusado | Fatura existente e não menor, valor integral, CNPJ do cliente e referência PIX nova. |
| Foto recusada | JPEG/PNG de verdade, até 10 MB. |
| Total não bate | Cliente, contrato e mês; depois tipo da visita, cota do abono, tratamento do mensal fixo, pausas, feriado e peças. |

# Apêndice D — Desenvolvimento futuro: fatura e pagamento automáticos

> **Leia com atenção:** nada neste apêndice está funcionando hoje. É um desenvolvimento **planejado**, descrito aqui para o cliente saber o que está sendo preparado. Enquanto ele não for implantado, o trabalho continua exatamente como nos capítulos 7 e 14, com o registro manual da fatura e do pagamento.

Hoje, o fechamento pede digitação em duas pontas: os dados da fatura externa (número, total e datas) e os dados do pagamento (valor, CNPJ do pagador e referência PIX). O plano é o sistema **ler os documentos** e preencher essas duas etapas sozinho:

1. A fatura oficial continua sendo emitida fora do sistema, na **Receita Federal**, como é hoje.
2. Em vez de digitar os dados da fatura, o operador vai **enviar ou importar o PDF dela** no fechamento do mês.
3. Quando o cliente pagar, o operador vai **enviar ou importar o PDF do comprovante de pagamento do banco**.
4. O sistema vai **ler os dois PDFs com a ajuda da inteligência artificial já configurada** no sistema (a mesma tecnologia do ajudante do Suporte) e preencher sozinho: número, total e datas da fatura; valor recebido, CNPJ do pagador e referência do pagamento.
5. Antes de fechar, o sistema confere as **mesmas regras de hoje**: a fatura não pode ser menor que o total apurado (7.2); o valor pago precisa ser o total da fatura; o CNPJ do pagador precisa ser o do cliente; e a referência PIX não pode ter sido usada antes. Conferindo tudo, o mês é marcado como faturado e pago **sem digitação**. Se alguma coisa não conferir, o sistema **avisa e espera** a conferência manual, como acontece hoje com a fatura divergente: nada é fechado sozinho com dado divergente.

**Em que pé está:** o desenho está pronto, mas a implantação está **aguardando a definição, junto com o cliente, de como ele quer que esse fluxo funcione** — por onde os PDFs vão chegar, quem envia cada documento e o que conferir antes de o mês fechar. Sem essa definição combinada, **não há data prometida**. Quando a novidade for implantada e testada, os capítulos 7 e 14 serão reescritos e a versão deste guia, atualizada.

*Guia da Central Noturna · Versão 2.7 · 30 de dezembro de 2026. Todas as capturas são do painel atual, com dados demo.*
