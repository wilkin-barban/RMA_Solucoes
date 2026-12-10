# Soporte e Mascota — Central Noturna

**Objetivo:** permitir que Ronaldo encontre o suporte, baixe o guia e receba orientação contextual em português do Brasil por uma mascote animada com IA multimodal, sem dar ao modelo autoridade sobre os dados ou as operações da RMA.

**Estado:** especificação criada; implementação, publicação e ativação não autorizadas neste passo. **Risco:** segredo de provedor, saída de dados, autorização, acessibilidade do painel e regressão financeira. **Referência da descoberta:** `main@199faf5a00a5a3e67aa74c25596f15b862afb623`; confirmar o `origin/main` atual antes de implementar. **Próximo passo:** quando Wilkin autorizar, iniciar T1 e manter os demais itens pendentes.

## Specs

### S1 — Módulo Soporte e guia oficial

- Adicionar **Soporte** ao menu do painel autenticado, com Ajuda contextual. Exibir uma seção **Suporte técnico** com nome profissional de Wilkin, portfólio e apenas os canais profissionais verificados e destinados a suporte. Fonte: [portfólio](https://wilkinbarban.duckdns.org/massas-launch). Manter o contato comercial da RMA separado. Não consultar nem extrair conteúdo do portfólio em tempo de execução.
- A ação **Baixar guia em PDF** entrega exatamente `docs/central-noturna-guia-primeiros-passos.pdf` da revisão empacotada, sem confundir com o PDF mais longo enviado na conversa. Mostrar revisão ou data verificável. Conferir antes da distribuição se as capturas não expõem dados indevidos; se exigirem revisão, registrar o bloqueio, sem escolher outro manual silenciosamente.
- Servir o PDF versionado pela aplicação com `application/pdf`, nome estável e regra de acesso explícita. O Nginx atual pode devolver o HTML da SPA para um arquivo ausente; validar bytes e tipo, não só HTTP 200. Soporte e PDF continuam funcionando sem configuração ou disponibilidade de IA.
- **Aceite:** com sessão válida o operador abre o módulo e baixa o arquivo de hash igual ao fonte; se faltar o PDF, não recebe a página HTML como download. Nenhum canal novo recebe mensagens automaticamente.

### S2 — Mascote no painel, não no site público

- Criar de zero uma mascote ligada à marca e ao logo RMA. Direção inicial, não arte aprovada: engrenagem industrial expressiva em azul/laranja, SVG leve, animações para repouso, saudação, escuta, processamento, resposta e aviso. Validar a identidade visual no primeiro protótipo; sem imagem imóvel como experiência padrão.
- Montar uma única instância no shell autenticado (ver `packages/web/src/App.jsx`), visível nos módulos habilitados, inclusive Soporte, sem reiniciar ao navegar. Flutua sobre o conteúdo normal, **não** sobre diálogos, confirmação, sessão expirada ou autenticação. Nunca rouba foco ou bloqueia ação primária.
- Arrastar com mouse/toque, manter no viewport ao redimensionar e lembrar posição por operador/dispositivo sem misturar contas. Menu por clique direito e opção equivalente por botão, teclado e toque: **Ocultar nesta sessão**, **Desativar para mim** e reexibição em Soporte. Preferência pessoal não modifica credencial nem desativa a IA para os demais. Administração tem controle global separado, desligável e independente de S1.
- **Aceite:** navegação, posição, foco/Escape, teclado/toque, telas estreitas, zoom e movimento reduzido funcionam; sem sobreposição a diálogos, vazamento entre sessões ou requisições à IA enquanto desligada. Sem suporte visual ou de chat no site público.

### S3 — Configuração guiada DeepSeek: autenticação, modelos, texto e imagem

- Apenas administrador identificado **no servidor**, com validação da capacidade real de administração e reautenticação recente para alterar/remover. Não assumir que o menu escondido é autorização. Separar gerência do segredo e preferências da mascote dos serviços de conversa/consulta.
- **Chave de API → Conexão e modelos → Testar modelo → Salvar configuração.** Campo mascarado para nova chave, com limite e rejeição de controles/quebras de linha; o backend autentica com DeepSeek e obtém a lista em `GET /models`. Chave como dado, nunca HTML, instrução, URL ou comando. Saída HTTPS fixa para `api.deepseek.com`, sem destinos personalizados ou redirecionamento; nunca permitir ferramentas web do provedor.
- Mostrar os IDs reais retornados e testar o modelo selecionado com **dois casos sintéticos separados**: um de texto e um de imagem não sensível com conteúdo verificável. Referência atual: `deepseek-flash` tem visão documentada; não inferir capacidade pelo nome ou sucesso em texto. Exibir autenticação inválida, saldo, limite, timeout/provedor indisponível e falha de visão como estados distintos.
- **Avançar** só após sucesso comprovado em cada passo. Alterar o candidato invalida suas provas anteriores; vincular validação à sessão, ao candidato e ao ID testado, com expiração, sem aceitar um estado afirmado pelo cliente. A troca só ocorre no final e de forma atômica; cancelar, falhar, expirar ou testar outro modelo preserva a configuração ativa anterior.
- Segredo cifrado no servidor com chave mestra fora da base. Guardar candidato só no servidor por tempo curto; nunca devolver valor já guardado nem sufixo. Exibir apenas **Chave configurada** e metadados não sensíveis (modelo, capacidades verificadas, status). Não gravar chaves ou corpos em logs, URL, telemetria, browser storage, repositório ou memória de trabalho. Definir rotação, revogação, política de backup, limites de custo, tempo, tamanho e concorrência. Desativar IA não apaga a chave; remover chave é ação administrativa distinta.
- **Aceite:** testar usuário sem permissão, sessão expirada, 401/402/429/503, timeout, chave alterada, modelo inválido, teste de texto OK com visão falhando, cancelamento, conflito de troca e sucesso. Provar que chave ativa não aparece em respostas, HTML, console, logs ou estado de navegação.

### S4 — Chat multimodal inteligente, sem RAG nem treinamento inicial

- Primeira entrega completa da mascote inclui **LLM com texto e visão**, não só balões roteirizados. Orientação em pt-BR mesmo para entradas em espanhol. Informar limitações, não inventar telas, status nem regras. Contexto curto por módulo, com ajuda e regras versionadas e verificáveis; não exigir prompt mestre escrito pelo usuário, RAG, base vetorial, fine-tuning ou ingestão do código/manuais brutos. Instruções internas mínimas e testes de casos exemplares; mudar conhecimento versionado quando o negócio mudar.
- Contextualizar por identificador de tela e fatos operacionais permitidos. Tratar texto, imagens, conteúdo recuperado e respostas do modelo como dados não confiáveis. O modelo não escolhe o escopo nem pode executar o que escreve. Renderizar com texto/estrutura validada, sem HTML executável, navegação arbitrária ou ações originadas diretamente pelo modelo.
- Começar visão com imagens sintéticas de Central Noturna e, para o piloto, somente conteúdo não sensível autorizado. Não capturar automaticamente a tela. Remover metadados e validar tipo, tamanho e dimensões; nunca carregar URLs de imagem arbitrárias. Não enviar anexos operacionais reais, fotos de clientes, comprovantes, CNPJ, contatos privados, importes, Pix, credenciais, texto livre armazenado ou payloads com dados privados para DeepSeek. Se um canal de entrada não permite controlar isso de forma verificável, limitar a casos seguros/estruturados em vez de prometer que um filtro identificará tudo.
- Sem memória persistente de conversas no piloto; limpar ao sair ou trocar de conta e limitar contexto. A indisponibilidade da IA deixa Soporte, PDF e ajuda local acessíveis, sem apresentar resposta simulada como resposta do provedor.
- **Aceite:** captura sintética lida corretamente; espanhol → pt-BR; resposta fundamentada nos estados reais das regras, recusa útil quando falta contexto. Exemplos: editar visita de mês bloqueado; **Enviar para conferência** muda estado interno, não notifica cliente; **Resumo para WhatsApp** abre rascunho manual. Verificar isolamento e inspecionar somente payloads de teste sintéticos.

### S5 — Consultas e lembretes de somente leitura

- Inventário exato **a definir durante a implementação**, conforme pedido. Possíveis superfícies: clientes, contratos, equipamentos, lançamentos, peças, fechamento, histórico, lixeira e notificações. Isso não autoriza acesso amplo. Começar sem ferramenta genérica, exigir necessidade, escopo, campos retornados, limites e teste por cada consulta futura; autorizar no servidor em toda chamada e negar por padrão.
- Separar cartões locais autorizados do conteúdo enviado ao modelo. Restringir o modelo a fatos tipados mínimos, sem registros crus. Reaproveitar avisos oficiais do sistema; só os ler. O centro atual também tem operações de atualizar e descartar avisos: **não oferecer essas operações à mascote**. Lembretes apenas no painel, sem disparar WhatsApp/e-mail, modificar notificações ou prometer atendimento.
- **Nunca** criar, editar, apagar, restaurar, reabrir, faturar, pagar ou enviar mensagens. Não implementar pedido de permissão para mutação. Pode explicar como o operador realiza uma ação e oferecer navegação interna permitida, sem acionar a operação. Sem acesso a shell, arquivos, SQL arbitrário, código ou API genérica. Configuração humana de S3 não é ferramenta do modelo.
- **Aceite:** usuário sem escopo, troca rápida de cliente/contrato/mês e logout não expõem estado anterior; entradas não confiáveis não ampliam autoridade nem causam mutação; nenhum segredo ou dado privado aparece na saída ou é enviado ao provedor. Verificar tabela de permissões e invariância da base operacional sintética antes/depois.

### S6 — Pix futuro, limites e entrega

- Leitura de comprovantes Pix é **outra feature**, no módulo financeiro, não um upload ao chat. Preferir extração local no futuro, sinalizar incerteza e comparar campos com fatura externa quando aplicável. Comprovante não confirma crédito; operador confere no banco ou futura integração bancária independente valida a liquidação. Mascote não recebe anexos financeiros nem altera situação do pagamento.
- Não alterar cálculo, valor, lançamento de cliente real, fechamento pago, regras de sessão, APIs existentes, deploy de produção ou site público para entregar este documento. Na futura implementação, isolar fixtures e usar feature flag com IA desligada por padrão; execução real com DeepSeek apenas com dados sintéticos e chave autorizada. Planejar rollback da flag e da imagem, preservar o app e o site público que compartilham a imagem web, e não publicar sem nova autorização.

## Tasks

- [ ] T1 [S1,S6] — Suporte estático, fonte de contato e entrega do PDF; rota: responsável pelo painel/build; commit: pendente.
- [ ] T2 [S2,S6] — Mascote original, shell, preferências e acessibilidade; rota: frontend/UX; commit: pendente.
- [ ] T3 [S3,S6] — Configuração administrativa, segredo e testes independentes de texto/visão; rota: backend + UI administrativa; commit: pendente.
- [ ] T4 [S4,S6] — Chat multimodal com contexto versionado, entradas limitadas e fallback local; rota: integração + testes de comportamento; commit: pendente.
- [ ] T5 [S5,S6] — Delimitar primeiras consultas e avisos, revisar os campos e implementar apenas o subconjunto validado; rota: backend somente leitura + UI; commit: pendente.
- [ ] T6 [S1–S6] — Rodar `npm run check`, testes de autorização/segredo com provedor simulado, navegador desktop/móvel e prova real sintética do provedor; piloto isolado, revisão e autorização separada antes de qualquer publicação; rota: integração/QA; commit: pendente.

## Log

**L1 — Pedido original para este artefato (literal):**

> El PDF es docs/central-noturna-guia-primeiros-passos.pdf y las consultas las veremos en la marcha, lo que quiero ahora es que crees en el proyecto el artefacto ODD con todas las especificaciones y todo lo que hemos visto para la implementación del módulo Soporte.
>
>
> Nota: el ODD por si no sabes que es, es una filosofia con la que trabajo y desarrollo mis proyectos, está documentada aquí [Gentleman-Programming/gentle-ai: Gentle-AI configures the AI coding agents you already use: Claude Code, Cursor, OpenCode, Codex, Pi, and more. Choose persistent memory, Organic-Driven Development, curated skills, MCP servers, personas, and optional bounded review. Open source, no agent lock-in.](https://github.com/Gentleman-Programming/gentle-ai)  y la uso con la herramienta [Gentleman-Programming/gentle-shell-gpui: Gentle Shell desktop app: a native Rust + GPUI workspace for AI coding agents, with tiling panes, terminals, Git, generative UI and an in-app browser. macOS, Windows and Linux. Powered by Gentle AI and Organic Driven Development \(ODD\).](https://github.com/Gentleman-Programming/gentle-shell-gpui)  o [Gentleman-Programming/gentle-shell: Gentle Shell is a Pi-native workspace for AI-assisted development, bringing parallel coding agents, live tasks, Git diffs, persistent memory, and permission controls into one terminal interface. Powered by Gentle AI and Organic Driven Development \(ODD\).](https://github.com/Gentleman-Programming/gentle-shell)  investiga para que crees el artefacto correctamente

**L2 — Decisões da conversa anterior:** “lo de pedir permiso para realizar cambios no va”; “si necessito que tenga un LLM la mascota”; “necesito un modelo que lea imagem y realice otras funciones”. Visão faz parte da primeira entrega do assistente, sem usar comprovantes reais; treinamento inicial não é necessário, e pode ser reavaliado por evidência. PDF e inventário aberto confirmados em L1.

**L3 — Evidência de descoberta:** `App.jsx` oferece shell autenticado; `NotificationCenter.jsx` e `packages/backend/src/routes/notifications.js` distinguem leitura de atualização/descarte; `docker/Dockerfile.web` empacota as duas superfícies web; `docker/nginx.conf` tem fallback SPA; o PDF existe no Git. Formato conferido em [Gentle AI — Intended Usage](https://github.com/Gentleman-Programming/gentle-ai/blob/main/docs/intended-usage.md) e [Usage](https://github.com/Gentleman-Programming/gentle-ai/blob/main/docs/usage.md). Ver também [DeepSeek Models](https://api-docs.deepseek.com/api/list-models/) e [Vision](https://api-docs.deepseek.com/guides/vision/). Nenhum desses pontos constitui evidência de implementação. Ao retomar, reconciliar com a cópia Engram associada a `odd/support-mascot/tasks` antes de editar código; registrar a evidência nova no fim deste log.
