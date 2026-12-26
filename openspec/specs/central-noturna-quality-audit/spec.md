# Central Noturna Quality Audit Specification

## Purpose

Definir el método permanente para decidir si Central Noturna está listo para el cliente: auditoría viva con datos ficticios, cálculos independientes, re-verificación histórica y veredictos que distinguen evidencia de suposición.

## Requirements

### Requirement: Pasada viva posterior al despliegue

Toda remediación que afecte al comportamiento MUST verificarse en el panel real después de su despliegue antes de declararla cerrada. La suite y el CI MUST acompañar la evidencia, pero MUST NOT sustituir la pasada viva.

#### Scenario: Una corrección pasa la suite pero falla al persistir

- GIVEN un endpoint de cálculo que devuelve el error esperado
- WHEN la ruta de guardado no aplica la misma puerta
- THEN la auditoría clasifica el punto como FAIL
- AND no lo cierra por tener tests verdes en otra ruta

### Requirement: Serie QA identificable e independiente

La auditoría MUST crear una serie ficticia nueva e identificable, MUST calcular los esperados a mano antes de observar el panel y MUST NOT tocar clientes reales ni series anteriores sin autorización expresa.

#### Scenario: Matriz mínima de contratos

- GIVEN una pasada completa
- WHEN se crea la serie QA
- THEN incluye Por hora, Abono con incluidas, Mensal fixo y Abono con cero incluidas
- AND cada total se compara al centavo

### Requirement: Punto permanente de vigencias

Toda auditoría MUST probar en vivo vigencias múltiples: cálculo por fecha, solape, día sin vigencia, abono único y entero, encadenamiento con y sin «Válida até», protección de la única vigencia y meses cerrados. La batería MUST correrse en el entorno desechable: producción MUST quedar fuera de toda batería que cree datos, y si excepcionalmente una comprobación exigiera producción, la limpieza de lo creado MUST ser parte de la misma auditoría (regla fijada el 26/12/2026 en `central-noturna-audit-method-history.md`).

#### Scenario: Encadenamiento completo

- GIVEN un contrato QA con una vigencia abierta
- WHEN se crea otra a mitad de mes con fin explícito
- THEN la anterior queda cerrada el día anterior
- AND las visitas anteriores y posteriores usan sus respectivas tarifas

### Requirement: Veredictos y no verificados

Cada punto MUST recibir PASS, FAIL o INCONCLUSO. Todo lo no verificado MUST enumerarse con el motivo y la evidencia que lo cerraría.

#### Scenario: Transición demasiado breve para capturas

- GIVEN una animación cuyo instante de transición no se presenció
- WHEN solo existen capturas anteriores y posteriores
- THEN el punto queda INCONCLUSO
- AND no se presenta como fallo ni como PASS

### Requirement: Guía sincronizada con las reglas

Cuando cambie una regla visible para el operador, la auditoría MUST comprobar que la guía la explica en lenguaje sencillo y MUST verificar el archivo realmente servido o descargado, por páginas y huella cuando sea posible.

#### Scenario: Regla nueva desplegada

- GIVEN un PR que cambia una regla de negocio
- WHEN se hace la pasada posterior
- THEN la guía descargada se compara con la desplegada
- AND cualquier texto que afirme un comportamiento distinto se registra como hallazgo
