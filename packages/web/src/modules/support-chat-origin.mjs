const sources=Object.freeze({model:'DeepSeek',panel:'Consulta do painel',local:'Guia local'});
export const conversationOrigin=source=>Object.hasOwn(sources,source)?sources[source]:null;
