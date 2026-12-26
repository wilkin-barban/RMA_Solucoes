import { useCallback, useEffect, useRef, useState } from 'react';
import { useDialog } from './DialogProvider.jsx';

export const helpTopics = {
  history: {
    title: 'Histórico', summary: 'Arquivo dos meses fechados de todos os clientes.',
    sections: [
      { label: 'Filtros', explanation: 'Busque por cliente ou CNPJ e filtre por ano, mês, tipo de contrato e pagamento.' },
      { label: 'Valores e ações', explanation: 'O total calculado vem do fechamento congelado. Abra o mês em Fechamento para registrar pagamento ou reabrir com motivo.' }
    ]
  },
  overview: {
    title: 'Visão geral',
    summary: 'Painel executivo com os principais indicadores de horas e faturamento acumulado no mês de apuração.',
    sections: [
      {
        label: 'Seleção de Cliente e Contrato',
        explanation: 'Filtra os totalizadores e gráficos para o cliente e contrato selecionados. Caso o cliente tenha mais de um contrato, selecione o contrato desejado para conferir seus números.'
      },
      {
        label: 'Mês de Apuração',
        explanation: 'Define o período de referência (ano-mês) dos lançamentos computados nas métricas operacionais e financeiras.'
      },
      {
        label: 'Horas Normais, Extras e Especiais',
        explanation: 'Classificação das horas trabalhadas segundo a vigência do contrato: Normal (dentro da faixa diurna padrão), Extra (faixa estendida até o limite noturno) e Especial (noturno avançado, domingos e feriados).'
      },
      {
        label: 'Total Faturado e Modalidades',
        explanation: 'Valor financeiro total do mês. Em contratos «Por hora», corresponde à soma das horas vezes as tarifas vigentes. Em contratos «Abono com visitas», reflete o abono fixo mensal acrescido de eventuais visitas excedentes.'
      },
      {
        label: 'Participação por Categoria',
        explanation: 'Barra visual que indica a proporção percentual entre horas normais, extras e especiais realizadas nos chamados do mês. As cores estão identificadas na legenda: azul = Normal (faixa diurna), laranja = Extra (faixa estendida) e verde = Especial (noturno avançado, domingos e feriados).'
      },
      {
        label: 'Situação Operacional (Status)',
        explanation: 'Fase do fechamento do mês: DRAFT ou Rascunho (aberto para lançamentos e correções; o cálculo acompanha as alterações), SENT ou Enviado (o cliente recebeu para conferência e o valor é congelado), BILLED ou Faturado (nota emitida e cobrança registrada) e PAID ou Pago (cobrança liquidada; ciclo encerrado). O botão de informação ao lado da situação mostra a mesma explicação no painel.'
      }
    ]
  },
  entries: {
    title: 'Lançamentos',
    summary: 'Registro e controle dos atendimentos técnicos e manutenções realizadas em campo.',
    sections: [
      {
        label: 'Data do Atendimento',
        explanation: 'Data da execução do serviço no cliente. Se a data for um feriado cadastrado, todas as horas serão liquidadas na tarifa especial.'
      },
      {
        label: 'Tipo de Atendimento',
        explanation: 'Define o regime do atendimento: «Cobrado» (faturamento normal por horas e materiais), «Sem cobrança» (atendimento em garantia ou cortesia comercial) ou «Ausência» (registro de impedimento de acesso ou cancelamento).'
      },
      {
        label: 'Horários de Início e Fim',
        explanation: 'Hora de início e término da intervenção técnica. Os horários são divididos automaticamente nas faixas normal, extra e especial conforme a vigência ativa na data.'
      },
      {
        label: 'Almoço e Jantar (Refeições)',
        explanation: 'Marca se houve dedução de intervalo de refeição durante o atendimento. Os minutos deduzidos seguem os parâmetros da vigência contratual.'
      },
      {
        label: 'Feriado no Atendimento',
        explanation: 'Indica se a data é feriado. Converte automaticamente todas as horas do atendimento para a tarifa Especial.'
      },
      {
        label: 'Equipamentos Atendidos',
        explanation: 'Associação das máquinas da frota do cliente que receberam manutenção nesta visita.'
      },
      {
        label: 'Peças e Materiais',
        explanation: 'Abra Peças no lançamento para cadastrar nome, custo, observações e uma máquina associada à visita. Edite ou exclua peças enquanto o mês estiver em rascunho; meses enviados exigem reabertura. O custo da peça integra a apuração mensal.'
      },
      {
        label: 'Fotos antes e depois',
        explanation: 'Cada peça aceita até 5 fotos Antes e 5 Depois, em JPEG ou PNG de até 10 MB cada. Use os campos de arquivo para enviar e Excluir foto para remover. As imagens são acessíveis somente com sessão autenticada e não podem ser alteradas após o fechamento.'
      },
      {
        label: 'Prévia de Horas e Valor',
        explanation: 'Cálculo dinâmico exibido em tempo real com a distribuição exata de horas e o valor total estimado antes de salvar o lançamento.'
      }
    ]
  },
  equipment: {
    title: 'Equipamentos',
    summary: 'Gerenciamento do parque de máquinas e ativos instalados na unidade de cada cliente.',
    sections: [
      {
        label: 'Frota do Cliente',
        explanation: 'Lista todas as máquinas cadastradas para o cliente atualmente selecionado. Cada cliente possui sua própria frota.'
      },
      {
        label: 'Máquina (Nome/Identificação)',
        explanation: 'Nome ou identificação operacional do ativo (ex.: Forno Turbo 1, Masseira Espiral 50kg, Balcão Refrigerado).'
      },
      {
        label: 'Categorias de Equipamento',
        explanation: 'Agrupamento do ativo por setor: «Linha / Flow» (equipamentos produtivos em linha), «Refrigeração» (câmaras e balcões frios) ou «Outros» (batedeiras e utilitários).'
      },
      {
        label: 'Filtro de Frota',
        explanation: 'Permite filtrar a visualização por categoria de equipamento ou exibir todas as máquinas simultaneamente.'
      },
      {
        label: 'Uso e histórico',
        explanation: 'Cada máquina mostra quantas visitas já recebeu, a data da última visita e os contratos em que apareceu. Esse vínculo vem dos lançamentos; o equipamento pertence ao cliente, não ao contrato.'
      },
      {
        label: 'Histórico de peças',
        explanation: 'Selecione uma máquina para consultar as peças vinculadas, com a data do lançamento e o contrato.'
      },
      {
        label: 'Contrato no histórico',
        explanation: 'Filtra a frota pelas máquinas que já apareceram em visitas do contrato escolhido. Não altera a propriedade nem a disponibilidade do equipamento para outros contratos.'
      },
      {
        label: 'Busca e ordenação',
        explanation: 'A busca filtra pelo nome da máquina. A ordenação pode priorizar última visita, quantidade de visitas, nome ou categoria.'
      },
      {
        label: 'Editar equipamento',
        explanation: 'Permite corrigir nome e categoria. Se a máquina já tiver histórico, o sistema não permite movê-la para outro cliente.'
      },
      {
        label: 'Adicionar Máquina',
        explanation: 'Cadastra um novo ativo para o cliente ativo no sistema.'
      },
      {
        label: 'Remover Máquina',
        explanation: 'Exclui o equipamento da frota do cliente. Se a máquina já tiver lançamentos vinculados, a exclusão é bloqueada para preservar o histórico das visitas.'
      },
      {
        label: 'Como o equipamento entra no cálculo',
        explanation: 'O equipamento identifica onde o serviço foi feito; ele não altera o valor da visita. O valor vem do contrato: vigência, horas, refeições e feriado. Equipamento sem lançamento não gera cobrança.'
      }
    ]
  },
  parameters: {
    title: 'Parâmetros & clientes',
    summary: 'Configurações de clientes, contratos, vigências de tarifas e feriados globais.',
    sections: [
      {
        label: 'Cadeia Operacional (Cliente → Contrato → Vigências)',
        explanation: 'A parametrização do sistema segue uma hierarquia direta: 1) Cadastre ou selecione um Cliente; 2) Selecione ou crie um Contrato vinculado a esse cliente, definindo sua Modalidade comercial e Abono; 3) Defina as Vigências de tarifas com faixas e valores por hora para esse contrato.'
      },
      {
        label: 'CNPJ do Cliente',
        explanation: 'O CNPJ identifica o cliente e é obrigatório para registrar pagamentos. Ao editar, informe as 12 primeiras posições com dígitos ou letras e os 2 dígitos verificadores numéricos, com ou sem pontuação (ex.: 12.ABC.345/01DE-35); o sistema confere os dígitos verificadores. Clientes antigos que ainda não têm CNPJ podem salvar apenas o nome, mas depois que um CNPJ estiver cadastrado não é possível apagar o CNPJ por este formulário: informe um CNPJ válido ou cancele a edição.'
      },
      {
        label: 'Modalidade do Contrato',
        explanation: 'Define como os serviços deste contrato são faturados: «Por hora desde a primeira visita» (cobrança pura por hora trabalhada multiplicada pelas tarifas da vigência) ou «Abono com visitas incluídas» (valor mensal fixo com franquia de visitas cobertas).'
      },
      {
        label: 'Visitas Incluídas e Abono Mensal (R$)',
        explanation: 'Campos específicos da modalidade de abono: «Visitas incluídas» define quantas visitas estão inclusas na mensalidade contratada; «Abono mensal (R$)» é o valor fixo cobrado no mês independentemente do tempo dessas visitas.'
      },
      {
        label: 'Resumo e Edição de Contratos',
        explanation: 'Permite consultar os dados do contrato selecionado e editar modalidade, visitas incluídas e abono mensal. Contratos com meses já fechados não podem ser alterados sem reabertura prévia.'
      },
      {
        label: 'Histórico de Tarifas por Vigência',
        explanation: 'Cada vigência define as tarifas (Normal, Extra e Especial em R$/h) e as faixas de horário (Início normal, Fim normal, Fim extra) válidas a partir de «Vigente desde». Uma vigência fica em vigor até o início da seguinte — não é necessário criar uma por dia.'
      },
      {
        label: 'Editar e Excluir Vigências',
        explanation: 'Use «Editar» para corrigir valores ou faixas de uma vigência. Use «Excluir» para remover uma vigência incorreta (o período anterior será automaticamente estendido para cobrir o intervalo). Não é permitido excluir a única vigência do contrato nem alterar vigências de meses já fechados.'
      },
      {
        label: 'Feriados (Configuração Global)',
        explanation: 'Os feriados são regras globais do sistema, válidas para todos os clientes e contratos. Qualquer atendimento realizado em uma data de feriado ativo tem suas horas classificadas como especiais (tarifa especial), independentemente do dia da semana. Você pode cadastrar, ativar ou desativar, editar e excluir feriados na lista: «Editar» corrige apenas o nome e a abrangência de um feriado existente, sem mudar a ativação e sem recriar feriados já excluídos. A data não pode ser alterada, porque o histórico de lançamentos e os meses já enviados para conferência dependem dela; para trocar a data, exclua o feriado e cadastre a data correta. Feriados desativados permanecem na lista para consulta, porém deixam de classificar novas horas como especiais; meses em rascunho são recalculados e meses já enviados para conferência mantêm os valores congelados. Se a verificação de uma alteração falhar, o sistema mantém o feriado bloqueado até você confirmar com «Verificar novamente», para nunca gravar um estado desatualizado. Duas pessoas podem editar o mesmo feriado ao mesmo tempo: cada alteração envia a revisão que foi lida e, quando outra pessoa editou antes, o sistema recusa a gravação sem sobrescrever nada, atualiza a lista e pede que você revise os valores atuais antes de editar novamente.'
      }
    ]
  },
  account: {
    title: 'Minha conta',
    summary: 'Dados de acesso do operador: nome exibido, e-mail de login e senha.',
    sections: [
      { label: 'Nome completo', explanation: 'Nome exibido no cabeçalho e nos registros de operação. Pode ser alterado sem confirmação de senha.' },
      { label: 'E-mail de acesso', explanation: 'É o identificador usado no login. Ao alterar o e-mail, informe a senha atual para confirmar a mudança. O novo e-mail precisa ser único.' },
      { label: 'Senha atual', explanation: 'Confirma alterações sensíveis. No formulário de dados, só é necessária quando o e-mail muda.' },
      { label: 'Alterar senha', explanation: 'Exige a senha atual, uma nova senha com pelo menos 8 caracteres e a confirmação. Ao concluir, todas as sessões são encerradas e é necessário entrar novamente.' },
      { label: 'Verificação em duas etapas (MFA)', explanation: 'Opcional. Ao ativar, guarde os 10 códigos de recuperação em local seguro: eles aparecem uma única vez e cada um só pode ser usado uma vez no login, na geração de novos códigos ou na desativação. Gerar novos códigos invalida os anteriores e exige a senha e um código do aplicativo ou de recuperação. Desativar também exige a senha e encerra as sessões.' }
    ]
  },
  closing: {
    title: 'Fechamento',
    summary: 'Demonstrativo mensal, conferência de horas, transição de status, geração de PDF e WhatsApp.',
    sections: [
      {
        label: 'Contrato e Mês de Referência',
        explanation: 'Define a apuração a ser consolidada. As medições de horas e atendimentos são calculadas com base nas vigências ativas daquele período.'
      },
      {
        label: 'Fases do Fechamento (Ciclo Operacional)',
        explanation: 'O fechamento transita por 4 estados: DRAFT ou Rascunho (aberto para lançamentos e correções; o cálculo acompanha o mês) → SENT ou Enviado (enviado ao cliente; o valor é congelado e alterações ficam bloqueadas) → BILLED ou Faturado (nota emitida e cobrança registrada) → PAID ou Pago (liquidado e arquivado).'
      },
      {
        label: 'Criar Rascunho e Congelamento',
        explanation: 'O rascunho acompanha os lançamentos e recalcula o mês em tempo real. O cálculo só é congelado quando o fechamento avança para SENT; a partir daí, alterações exigem reabertura.'
      },
      {
        label: 'Avançar Situação',
        explanation: 'Transiciona o fechamento entre rascunho, enviado e faturado (DRAFT → SENT → BILLED). A situação paga (PAID) não é alcançada por este botão: ela só é registrada pelo formulário de pagamento manual, com valor, CNPJ do pagador e referência PIX conferidos pelo servidor.'
      },
      {
        label: 'Fatura Externa da Receita Federal',
        explanation: 'Copie da fatura emitida fora do sistema o número, o total exato em reais e a data de emissão. O total não é corrigido automaticamente para o total apurado: o vencimento é calculado a partir da emissão mais o prazo de pagamento do contrato. Enquanto a fatura estiver abaixo do total apurado do mês, o painel mostra quanto falta e o fechamento não pode ser marcado como faturado nem pago: corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo. Uma fatura acima do apurado é mostrada para conferência e continua sendo o valor oficial a cobrar. A fatura de um fechamento pago não pode ser alterada: reabra o fechamento para corrigi-la.'
      },
      {
        label: 'Pagamento Manual',
        explanation: 'O pagamento só pode ser registrado quando o fechamento está faturado e a fatura externa já foi registrada. Copie do comprovante o valor exato (sem arredondar centavos), o CNPJ do pagador (o mesmo CNPJ do cliente) e a referência PIX única do recebimento: uma referência já usada é recusada. Se o histórico tiver pagamentos anteriores, confirme a revisão antes de registrar um novo. O CNPJ do cliente precisa estar completo; quando faltar, o formulário leva à edição do cliente em Parâmetros. Enquanto o envio está pendente ou o resultado não foi confirmado, trocar cliente, contrato ou mês, reabrir ou avançar fica bloqueado para não perder o formulário; use «Verificar situação» para consultar o servidor e «Reenviar o mesmo pagamento» apenas quando a verificação permitir. Você nunca fica preso no módulo: «Continuar navegando mesmo assim» ou «Sair mesmo assim» encerram o bloqueio de forma explícita, sem enviar outro pagamento, e avisam que a tentativa original pode ainda ser concluída. A exigência de verificação permanece mesmo ao sair da conta nesta aba. Ao entrar novamente e voltar ao fechamento, a situação é relida do servidor e o formulário permanece bloqueado até uma nova verificação. Essa leitura de reconciliação pode acontecer antes de a tentativa original ser gravada e ainda assim não provar que ela foi recusada; por isso a autoridade é sempre a regra do servidor de um único pagamento por fechamento e de referência PIX única, que recusa uma segunda baixa.'
      },
      {
        label: 'Reabertura de Fechamento',
        explanation: 'Permite reabrir um fechamento enviado ou faturado de volta para DRAFT caso seja necessário corrigir atendimentos ou parâmetros. Exige motivo/justificativa formal.'
      },
      {
        label: 'Gerar PDF do Fechamento',
        explanation: 'Gera o espelho oficial de horas e valores em formato PDF com o logotipo da RMA, detalhamento dos atendimentos e totais para envio formal ao cliente.'
      },
      {
        label: 'Resumo para WhatsApp',
        explanation: 'Monta um texto com o cliente e o mês, a situação atual do fechamento (como Rascunho, Enviado, Faturado ou Pago), o número da fatura externa quando ela já foi registrada, as horas normal, extra e especial, o total do mês e o total de peças. As peças aparecem com o valor somado do mês, inclusive R$ 0,00 quando o mês não tem peças, e também uma a uma, cada uma com o seu valor e o dia da visita em que foi trocada; se um dado ainda não existe, como a fatura de um mês sem registro, ele não é inventado e a linha não aparece. O resumo apenas abre o WhatsApp com o texto pronto: nada é enviado pelo sistema. Revise o conteúdo antes de enviar, porque o texto reflete o estado e a fatura do momento em que foi gerado, e a única ação de envio é a sua no WhatsApp.'
      }
    ]
  }
};

export function HelpDialog({ topic, isOpen, onClose }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const triggerElementRef = useRef(null);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    triggerElementRef.current = typeof document !== 'undefined' ? document.activeElement : null;

    // Focus close button on open
    const focusTimer = setTimeout(() => {
      closeButtonRef.current?.focus?.();
    }, 10);

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current && typeof document !== 'undefined') {
        const focusable = dialogRef.current.querySelectorAll(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      triggerElementRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen || !topic) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-dialog-title"
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-line bg-card-deep text-text shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line-soft px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-bold text-ink" aria-hidden="true">?</span>
            <h2 id="help-dialog-title" className="text-base font-semibold text-text">
              Ajuda · {topic.title}
            </h2>
          </div>
          <button data-support-explain="global-help-close"
            ref={closeButtonRef}
            type="button"
            className="btn text-xs"
            onClick={onClose}
            aria-label="Fechar ajuda"
          >
            Fechar
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 text-sm">
          {topic.summary && (
            <p className="mb-4 text-sm leading-relaxed text-soft">
              {topic.summary}
            </p>
          )}

          <div className="space-y-4">
            {topic.sections.map((section, index) => (
              <div key={index} className="rounded-lg border border-line-soft bg-field p-3">
                <h3 className="text-xs font-semibold text-success">
                  {section.label}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-soft">
                  {section.explanation}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end border-t border-line-soft px-5 py-3">
          <button data-support-explain="global-help-understood"
            type="button"
            className="btn btn-primary text-xs"
            onClick={onClose}
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

export function HelpButton({ moduleId, className = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const dialog = useDialog();
  const setHelpOpen = dialog?.setHelpOpen;
  const close = useCallback(() => { setIsOpen(false); setHelpOpen?.(false); }, [setHelpOpen]);
  useEffect(() => () => { if (isOpen) setHelpOpen?.(false); }, [isOpen, setHelpOpen]);
  const topic = helpTopics[moduleId];

  if (!topic) return null;

  return (
    <>
      <button data-support-target="global-help"
        type="button"
        className={`btn text-xs font-medium ${className}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={`Ajuda: ${topic.title}`}
        onClick={() => { if (dialog?.appDialogOpen) return; setHelpOpen?.(true); setIsOpen(true); }}
      >
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-xs font-bold text-ink" aria-hidden="true">?</span>
        <span>Ajuda</span>
      </button>
      <HelpDialog
        topic={topic}
        isOpen={isOpen}
        onClose={close}
      />
    </>
  );
}
