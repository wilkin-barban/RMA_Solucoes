// The server decides the expected token and returns it with `verified`; the panel used to keep its own
// copy of the tokens and of the colour list, which is drift waiting to happen (R8-D2). It now only needs
// the labels and a shape check for what it displays.
export const probeSpecs = Object.freeze({
  text:{label:'Texto'},
  vision:{label:'Visão'}
});
const plainWord = value => typeof value==='string' && /^[\p{L}]{2,20}$/u.test(value);
export const emptyProbes = () => ({text:null,vision:null});

export function probeResult(kind,payload) {
  if (payload?.kind===kind && payload.verified===true && plainWord(payload.answer)) {
    return {status:'success',answer:payload.answer};
  }
  // A rejected probe may still name the colour it recognized; that word is displayed, never trusted.
  return {status:'error',answer:payload?.error==='support_probe'&&kind==='vision'&&plainWord(payload.answer)?payload.answer:null};
}

export function allProbesVerified(proofs) {
  return Object.keys(probeSpecs).every(kind=>proofs[kind]?.status==='success');
}
