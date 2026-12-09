# QA R7 — PDF A4, vigências e sessões

Base da auditoria: main ec5ffbb. Trabalho e testes em cópia isolada; nenhum lançamento, cliente, fechamento pago ou sessão real foi alterado.

- **R7-OBS-01:** no cenário sintético de sete visitas e duas peças o layout anterior abria outra página junto ao rodapé. O gerador reserva altura real dentro da margem A4 e reduz espaços verticais entre seções e linhas, sem reduzir a fonte do texto nem alterar o modelo financeiro. O PDF de uma página contém as visitas, peças, subtotais, total, pagamento e rodapé. O cenário longo mantém mais de uma página, todas com texto.
- **R6-OBS-05:** sem alteração no código de sessão. A exibição sinaliza expiração e tira o botão da sessão expirada, inclusive quando expira com a tela aberta. A sessão atual válida mantém o botão “Encerrar e sair” e os horários de início, renovação e expiração. A verificação com o relógio e sessões sintéticas não dispara revogação.
- **Parâmetros:** as tarifas Normal, Extra e Especial formam um único grupo responsivo. Chromium confirmou a mesma linha nos tamanhos 1440×900, 900×844 e 390×844; em desktop os dois campos de data também cabem na primeira linha do cadastro.

Testes de PDF confirmam R$ 5.526,17, R$ 1.125,00 e R$ 2.778,00 nos três cenários congelados. As verificações da R7 não abrem nem regeneram PDFs a partir de registros da produção.
