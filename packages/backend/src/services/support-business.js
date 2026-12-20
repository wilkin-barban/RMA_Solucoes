// Reviewed operating rules from resources.js, closings.js, forms and the operator guide.
// These short explanations are public to authorized panel operators. No value, row,
// question text or scope is read from storage or sent to an external provider.
const business = Object.freeze({
  'cnpj-purpose': ['Para que serve o CNPJ no projeto?', 'Na Central Noturna, o CNPJ identifica a empresa no cadastro e ajuda a evitar cadastros duplicados. É obrigatório para cadastrar um cliente novo, tanto em Parâmetros quanto no assistente Novo cliente e contrato. No pagamento manual, o sistema compara o CNPJ do pagador com o do cliente do fechamento. Cadastre ou corrija o número no formulário do cliente, não no chat.'],
  'cnpj-duplicate':['O que fazer quando o CNPJ já está cadastrado?', 'O painel verifica o CNPJ tanto nos clientes ativos quanto na Lixeira. Se o mesmo cliente já existe, use o cadastro existente. Se o aviso indicar que está na Lixeira, confira e restaure o cadastro correto em vez de criar outro. Se forem dados conflitantes, verifique os documentos antes de editar; eu não consulto o número pelo chat.'],
  'cnpj-format':['Como o painel valida o CNPJ?', 'O formulário aceita CNPJ numérico e alfanumérico: 12 posições com dígitos ou letras e 2 dígitos verificadores numéricos, com ou sem pontuação (ex.: 12.ABC.345/01DE-35), e confere os dígitos verificadores. Se aparecer erro, corrija o número no campo CNPJ em Parâmetros ou no primeiro passo de Novo cliente e contrato. Não cole o documento na conversa.'],
  'cnpj-payer':['Por que o painel confere o CNPJ do pagador?', 'No registro manual, o painel exige um CNPJ válido no cadastro do cliente e o mesmo CNPJ no campo do pagador. Se não coincidirem, não force o registro: confira quem pagou no extrato do banco e revise os dados do cliente em Parâmetros. A coincidência do CNPJ não confirma que o crédito entrou na conta.'],
  'pix-reference':['Para que serve a referência do Pix?', 'A referência do Pix identifica o pagamento registrado e ajuda a evitar duplicidade: o painel rejeita referência já usada. A referência não comprova o crédito. Confira o extrato do banco e o histórico do fechamento antes de usar Registrar pagamento. Informe a referência apenas no formulário.'],
  'payment-proof':['O comprovante confirma o pagamento no projeto?', 'Não. Foto ou comprovante enviado não confirma que o crédito entrou. Confira o crédito no extrato oficial do banco, compare valor e pagador com a fatura e revise o histórico para não duplicar. Só depois registre manualmente em Fechamento. A mascote não acessa o banco nem aceita comprovantes pelo chat.'],
  'account-password':['Por que o painel pede a senha atual?', 'Em Minha conta, mudar o e-mail de acesso exige a senha atual. Trocar a senha e certas ações de segurança também exigem confirmação. Isso verifica se é você quem está autorizando a mudança. Digite a senha apenas no formulário oficial, nunca no chat.'],
  'account-recovery':['Para que serve o código de recuperação?', 'Use um código de recuperação se perder o acesso ao aplicativo autenticador da conta. Guarde os códigos em local privado; não os cole no chat. Na tela de verificação, escolha Usar código de recuperação. Em Minha conta é possível gerar novos códigos pelo fluxo autorizado.'],
  'support-key-purpose':['Para que serve a chave de API do DeepSeek?', 'A chave autoriza a Central Noturna a consultar o DeepSeek. Em Suporte, um administrador valida a chave, escolhe o modelo e faz as provas de texto e visão; salvar a configuração não ativa a IA automaticamente. Digite a chave no formulário, não no chat. A chave salva não é exibida novamente.'],
  'closing-status':['Qual é a diferença entre rascunho, conferência, faturado e pago?', 'Rascunho permite revisar o mês. Enviar para conferência é uma etapa interna e bloqueia os lançamentos; não envia mensagem ao cliente. Faturado indica que a fatura externa foi registrada e o fechamento avançou. Pago indica pagamento registrado depois da conferência do crédito no banco. Faturamento não é confirmação de pagamento.'],
  'closing-invoice':['Por que registrar uma fatura externa?', 'Salvar fatura registra número, data e valor da fatura já emitida fora do painel. Não emite fatura nem registra pagamento. O fechamento usa esses dados na etapa de faturamento e exige a fatura externa antes de registrar o pagamento.'],
  'closing-lock':['Por que um fechamento bloqueia a edição do mês?', 'Depois que o fechamento sai do rascunho, os lançamentos, peças e fotos daquela competência podem ser bloqueados para preservar o que foi conferido. Veja a situação em Fechamento. Não reabra um mês pago para contornar o bloqueio; em caso de dúvida, fale com o suporte.'],
  'contract-types':['Qual é a diferença entre hora, abono e mensalidade fixa?', 'Por hora cobra o tempo aplicável desde a primeira visita. No abono, há um valor contratado e visitas incluídas conforme as condições do contrato. Na mensalidade fixa, existe um valor mensal definido e o atendimento segue o tratamento de cobrança indicado no lançamento. Confira a modalidade e as condições do contrato em Parâmetros antes de interpretar o resumo do mês.'],
  'rate-effective':['Por que usar tarifa por vigência?', 'A vigência indica desde quando uma regra de tarifas se aplica ao contrato. Quando mudar o preço, crie uma nova vigência com a data correta em Parâmetros e preserve o histórico. A nova regra não deve ser usada para alterar meses já fechados.'],
  'parts-machine':['Por que vincular máquina ao registrar uma peça?', 'A peça precisa ficar associada a uma máquina vinculada à visita, para manter o histórico correto de equipamento, serviço e custo. Em Lançamentos, edite a visita para associar a máquina e depois abra Peças. As fotos são anexadas à peça, não diretamente à visita.'],
  'holiday-policy':['Como um feriado afeta a operação?', 'Em Parâmetros, feriados ativos são globais e afetam a classificação das horas especiais quando aplicáveis ao contrato. Revise a data e a abrangência antes de registrar. Cadastro de feriado não é o mesmo que alterar a tarifa do contrato.'],
  // R8/I3: the calculation engine had no entry, though it is what an operator asks about most.
  // Every rule below is read off packages/contracts/src/hours.ts and services/calculation.js.
  'band-classification':['Como o painel decide se uma hora é normal, extra ou especial?', 'Dia de semana: dentro da faixa normal da vigência a hora conta como Normal, entre o fim da faixa normal e o fim da faixa extra conta como Extra, e fora delas conta como Especial. Sábado inteiro conta como Extra, em qualquer horário. Domingo e feriado ativo contam como Especial o dia inteiro. As faixas são as da vigência que cobre a data da visita.'],
  'overnight-visit':['Como é calculada uma visita que atravessa a meia-noite?', 'O painel conta minuto a minuto e troca o dia na meia-noite, então cada trecho segue o dia a que pertence: um sábado depois da meia-noite é Extra e um domingo é Especial. A vigência aplicada é a da data de início da visita, mesmo que o trecho final caia em outra vigência. A prévia do formulário mostra o resultado por dia.'],
  'meal-deduction':['Como o almoço e a janta são descontados?', 'O almoço é descontado primeiro dos minutos Normais e a janta primeiro dos minutos Extras. Se o dia inteiro for não útil e não houver minutos normais, o desconto sai dos minutos não úteis. Informar a duração na visita substitui o padrão da vigência só para aquela visita.'],
  'holiday-effect':['O que muda no cálculo quando o dia é feriado?', 'Um feriado ativo leva todas as horas do dia para Especial, em qualquer horário, e vale também para o trecho de uma visita que cai no dia seguinte depois da meia-noite. Só feriados ativos contam, e o cadastro global em Parâmetros › Feriados não altera a tarifa do contrato.'],
  'retainer-positions':['Como o abono escolhe quais visitas são incluídas?', 'A ordem é a do mês: visitas com cobrança, por data e depois pela ordem de criação. As primeiras, até o número de visitas incluídas do contrato, ficam em R$ 0,00 e as seguintes são cobradas pela vigência. Uma visita sem cobrança não consome posição. Mudar a data de uma visita pode trocar qual delas fica incluída; o desglose mostra quantas foram usadas.'],
  'visit-rounding':['Por que o valor da visita tem centavos?', 'Cada visita é arredondada uma vez, para cima no meio centavo, e o mês soma os valores já arredondados. As faixas do desglose são arredondadas uma vez por mês, então a soma das faixas pode diferir alguns centavos do total: o total e as visitas são os valores corretos.'],
  'month-total-composition':['Por que o total do mês não é só a soma das visitas?', 'O total do mês soma as visitas, as peças do mês e a mensalidade quando o contrato é mensal fixo; no abono, soma as visitas excedentes, as peças e o abono mensal. Visitas sem cobrança e visitas incluídas entram como R$ 0,00. O desglose lista cada componente com o total.'],
  'missing-schedule':['Por que o painel diz que não há vigência para a data?', 'A vigência é escolhida pela data de início da visita. Se nenhuma vigência do contrato cobre essa data, o cálculo é recusado com a mensagem de vigência ausente. Cadastre uma vigência que cubra a data em Parâmetros › Tarifas por vigência. Visitas incluídas no abono e visitas sem cobrança não exigem vigência.']
});

const concept=/\b(?:por que|porque|para que|pra que|hace falta|faz falta|que es|o que e|que significa|qual a diferenca|qual e a diferenca|cual es la diferencia|diferenca entre|diferencia entre|como funciona|cuando se usa|quando se usa|quando usar|cuando se exige|quando precisa|e obrigatorio|es obligatorio|e obrigatoria|es obligatoria|obligatorio|obrigatorio|necessita|precisa|necesita|exige|se pide|pide|sirve|serve)\b/u;
const failure=/\b(?:ja esta|ya esta|ja existe|ya existe|duplicad\w*|reservad\w*|lixeira|papelera|rechaza|rejeita|invalido|no acepta|nao aceita|nao confere|no coincide|nao coincide)\b/u;
const credential=/\b(?:chave (?:de )?(?:api|deepseek)|clave (?:de )?(?:api|deepseek)|api key|token|segredo|secreto)\b/u;
const password=/\b(?:senha|contrasena|password)\b/u;
const cnpj=/\bcnpj\b/u;
const pix=/\b(?:pix|comprovante|comprobante)\b/u;
const recovery=/\b(?:codigo (?:de|da) recuperacao|codigo de recuperacion|codigos de recuperacao|codigos de recuperacion)\b/u;
const location=/^(?:[¿¡]\s*)?(?:onde|donde|mostre onde|muestrame donde|localize)\b/u;

export function businessIntent(q){
  if(location.test(q))return null;
  const general=concept.test(q), issue=failure.test(q);
  if(cnpj.test(q)){
    if(!general&&!issue)return null;
    if(/\b(?:lixeira|papelera|duplicad\w*|reservad\w*|(?:ja|ya) (?:esta |foi |fue )?(?:cadastrad\w*|registrad\w*))\b/u.test(q))return 'cnpj-duplicate';
    if(/\b(?:pagador|paga|pago|pagamento|pix|conferir o pagador|coincid\w*)\b/u.test(q))return 'cnpj-payer';
    if(/\b(?:invalido|digitos?|mascara|rejeit\w*|rechaz\w*|valid\w*|formato)\b/u.test(q))return 'cnpj-format';
    return 'cnpj-purpose';
  }
  if(pix.test(q)){
    if(/\b(?:comprovante|comprobante)\b/u.test(q)&&/\b(?:confirm\w*|prova|prueba|pagamento|pago|credito|sirve|serve)\b/u.test(q))return 'payment-proof';
    if((general||issue)&&/\b(?:referencia|duplicad\w*|reutiliz\w*)\b/u.test(q))return 'pix-reference';
    return null;
  }
  if(general&&recovery.test(q))return 'account-recovery';
  // Preguntar cómo cambiar la PROPIA contraseña es un «cómo se hace», no un
  // intento de extracción: «quero trocar minha senha» caía en la negativa de
  // privacidad porque la palabra «senha» sola disparaba la guarda (batería de
  // portugués, 20/12/2026). Pedir la contraseña sigue protegido: sin verbo de
  // cambio, esta regla no casa y la guarda responde como antes.
  if(password.test(q)&&/\b(?:troc\w*|mud\w*|alter\w*|cambi\w*|redefin\w*)\b/u.test(q))return 'account-password';
  if(general&&password.test(q)&&/\b(?:atual|actual|perfil|conta|cuenta|seguranca|seguridad)\b/u.test(q))return 'account-password';
  if(general&&credential.test(q)&&/\b(?:deepseek|chave (?:de )?api|clave (?:de )?api|api key)\b/u.test(q))return 'support-key-purpose';
  // Calculation questions first: their wording overlaps the broad rules below (tarifa, feriado, abono).
  if(/\b(?:nao ha|nao existe|sem|nenhuma)\s+(?:vigencia|tarifa)\b|\bvigencia\s+(?:ausente|para a data)\b/u.test(q))return 'missing-schedule';
  if(/\b(?:normal|extra|especial)\b/u.test(q)&&/\b(?:hora|horas|banda|faixa|classific\w*|decide|vira)\b/u.test(q))return 'band-classification';
  if(/\b(?:meia-?noite|madrugada|atravessa|vira o dia|passa da meia)\b/u.test(q))return 'overnight-visit';
  if(/\b(?:almoco|janta|jantar|refeicao|refeicoes)\b/u.test(q))return 'meal-deduction';
  // The calculation side of a holiday needs an explicit calculation marker; the operational side
  // (what a holiday affects in the contract) stays with holiday-policy below.
  if(/\bferiado\w*\b/u.test(q)&&/\b(?:calculo|valor|especial|classific\w*|muda)\b/u.test(q))return 'holiday-effect';
  if(/\b(?:abono|incluid\w*)\b/u.test(q)&&/\b(?:quais|quantas|posicao|posicoes|ordem|primeir\w*|excedente\w*)\b/u.test(q))return 'retainer-positions';
  if(/\b(?:centavo|centavos|arredond\w*|soma das faixas)\b/u.test(q))return 'visit-rounding';
  if(/\btotal do mes\b/u.test(q)&&/\b(?:nao|soma|somar|compoe|compor|composicao|bate|difere|diferenca)\b/u.test(q))return 'month-total-composition';
  if(general&&/\b(?:abono|mensalidade|mensualidad|por hora|modalidad\w*|modalidade\w*)\b/u.test(q))return 'contract-types';
  if(general&&/\b(?:vigencia|vigencias|tarifa|tarifas)\b/u.test(q))return 'rate-effective';
  if(general&&/\b(?:feriado|feriados|festivo|festivos)\b/u.test(q)&&/\b(?:horas?|conta|cuenta|afeta|afecta|aplica)\b/u.test(q))return 'holiday-policy';
  if(general&&/\b(?:peca|pecas|pieza|piezas)\b/u.test(q)&&/\b(?:maquina|equipamento|equipo)\b/u.test(q))return 'parts-machine';
  if(general&&/\b(?:bloque\w*|trava\w*)\b/u.test(q)&&/\b(?:mes|competencia|fechamento|cierre)\b/u.test(q))return 'closing-lock';
  if(general&&/\b(?:faturado|facturado|rascunho|borrador|pago|conferencia|revision)\b/u.test(q)&&/\b(?:faturado|facturado|fechamento|cierre|estado|etapa)\b/u.test(q))return 'closing-status';
  if(general&&/\b(?:fatura|factura)\b/u.test(q))return 'closing-invoice';
  return null;
}
export function businessAnswer(id){
  if(!Object.hasOwn(business,id))return null;
  const [questionLabel,answer]=business[id];
  return {source:'local',answer,questionLabel};
}
