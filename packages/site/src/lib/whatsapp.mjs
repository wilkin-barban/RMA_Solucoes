export function whatsappUrl({ topic = '', detail = '' } = {}) {
  const selected = String(topic).trim();
  const context = String(detail).trim();
  if (!selected) throw new Error('Escolha o tipo de demanda.');
  const message = `Olá, RMA! Preciso de atendimento: ${selected}.${context ? ` Equipamento ou cidade: ${context}.` : ''}`;
  return `https://wa.me/5541997760585?text=${encodeURIComponent(message)}`;
}
