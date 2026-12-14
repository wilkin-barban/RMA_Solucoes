# Despliegue aislado de la API

Problema: una actualización de backend no debe recrear la web ni tocar el proxy compartido. Riesgo alto: recreación de un servicio y vuelta a una imagen anterior sobre el mismo estado.

## Contrato

- S1: `scripts/deploy.sh --api-only` es explícito; sin opción se conserva el despliegue ordinario. La simulación no ejecuta Docker.
- S2: el preflight real demuestra identidad y configuración del servicio, preservación de ruta web y capacidad de retorno antes de cualquier recreación. Sin prueba, no ejecuta el cambio.
- S3: verifica alcance y salud a través de la web; si falla después del cambio, restaura solo API con la imagen original y la misma configuración, nunca restaura ni modifica volúmenes. Conserva los artefactos para diagnóstico.
- S4: CI ejerce el entrypoint con nombres y credenciales sintéticos; distingue simulación de Compose real.

## Plan
1. Observar RED de S1 por el entrypoint. Reproducir el cierre seguro esperado al faltar un prerrequisito.
2. Implementar el despliegue limitado y su reversión. Probar éxitos y fallos previstos.
3. Registrar el ensayo aislado, limitaciones, CI y runbook. Ninguna operación en producción.

## Evidência

- **RED:** no commit base, o entrypoint ignorou `--api-only` e exibiu um
  deploy completo. A regressão falhou por esse motivo.
- **GREEN local:** o mesmo entrypoint produz um plano limitado, sem acesso ao
  Docker ou ao arquivo de ambiente. Um Docker simulado confirma a recusa em
  situações estática, dinâmica e indisponível, sem comandos de escrita.
  A simulação do deploy padrão permanece completa.
- **Bloqueios de S2/S3:** Nginx estático e arranque com migrações/refresh.
  O apply permanece deliberadamente indisponível. Host de trabalho sem Docker
  nem Podman/socket local; CI deve executar o ensaio de roteamento sintético.
  Não houve deploy nem teste de rollback da aplicação.

## Preparação DNS aprovada separadamente

- S5: o Nginx da web resolve apenas `api:3000` via DNS embutido do Docker
  durante as requisições, mantendo URI/query, cabeçalhos, erro e timeout.
  Isso se implanta uma vez na web antes de uma futura operação só da API.
- RED local estrutural observado no teste da configuração: faltava o
  resolver. GREEN local: 4/4 testes da configuração, preflight e 299
  verificações legadas de retenção passaram.
- RED/GREEN de execução delegado ao job Docker isolado: configuração real
  antiga serve A, B saudável em IP distinto causa 502 na web antiga; a web
  candidata recebe A → B → A pelo edge, sem recriação de web/edge, com query
  e cabeçalhos intactos e comportamento de 404/redirecionamento conservado.
  Evidência executada ainda pendente no momento de abrir o borrador.
