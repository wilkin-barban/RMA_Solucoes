export const probeSpecs = Object.freeze({
  text:{label:'Texto',expected:'OK'},
  vision:{label:'Visão',expected:'AZUL'}
});
const colors=new Set(['AZUL','VERDE','VERMELHO','ROSA','AMARELO','BRANCO','PRETO','LARANJA','ROXO','CINZA','MARROM']);
export const emptyProbes = () => ({text:null,vision:null});

export function probeResult(kind,payload) {
  const expected=probeSpecs[kind].expected;
  if(payload?.kind===kind&&payload.verified===true&&payload.answer===expected){
    return {status:'success',answer:expected};
  }
  return {status:'error',answer:payload?.error==='support_probe'&&kind==='vision'&&colors.has(payload.answer)?payload.answer:null};
}

export function allProbesVerified(proofs) {
  return Object.keys(probeSpecs).every(kind=>proofs[kind]?.status==='success');
}
