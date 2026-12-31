# ADR 0002 — Vencimento como data civil

**Status** — Aceito.

Uma tarefa pode ter vencimento sem hora associada. O calendário e o fuso do aplicativo devem determinar a virada do dia de forma consistente entre instalações.

O backend usa `LocalDate` e armazena o valor na coluna opcional `todos.due_date` do tipo SQL `DATE`. A API usa `YYYY-MM-DD` com quatro dígitos no ano e aceita datas de `1000-01-01` a `9999-12-31`, incluindo datas passadas. O fuso padrão é `America/Maceio`, com configuração externa. Um `Clock` do Spring produz uma data de referência por lista de resposta.

`overdue` é calculado para tarefas pendentes com vencimento estritamente anterior à data de referência. O atraso acompanha a passagem do tempo sem exigir escrita. `boolean done` continua representando o estado de conclusão. [ADR 0001](0001-task-state-model.md)

Na edição, o vencimento faz parte do conjunto completo de atributos editáveis. Omitir `dueDate` tem o mesmo efeito que enviar `null`. Clientes anteriores que editam tarefas com vencimento precisam passar a enviá-lo para preservá-lo. A integração visual fica no CP04.2 e a validação da evolução do esquema fica no CP04.3. [Contrato REST](../architecture.md#endpoints-existentes)
