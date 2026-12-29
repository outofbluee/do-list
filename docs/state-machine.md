# Máquinas de estados do DO List

Uma máquina de estados descreve como eventos mudam o estado de um objeto. Uma transição pode ter uma condição, como exigir que a tarefa exista. Uma autotransição executa uma ação e preserva o estado de origem.

## Comportamento atual

A entidade `Todo` persiste o campo `boolean done`. A API cria toda tarefa com `done = false`. A interface usa `PATCH /todos/{id}/done` para solicitar o estado desejado e `DELETE /todos/{id}` para excluir. O backend oferece `PATCH /todos/{id}` para edição.

## Comunicação da interface

| Estado ou evento | Comportamento |
| --- | --- |
| Carregamento inicial | A lista ainda não foi confirmada. A interface indica carregamento e bloqueia os controles. |
| Sucesso | Uma lista válida substitui a anterior na ordem recebida. Uma lista vazia confirmada exibe “No tasks yet.” |
| Escrita em andamento | A interface mantém a lista e bloqueia novas operações na página. Só o sucesso da criação limpa o formulário e restaura P3. |
| Falha | A interface mantém os campos e a lista anterior, se houver, e libera os controles. A falha inicial não indica lista vazia. |
| Atualização manual | “Refresh list” executa um GET após falhas, sem repetir a escrita. |

O bloqueio vale para uma página. Outras abas e clientes podem alterar os dados. Esse fluxo já atende às operações disponíveis e independe da futura máquina de edição visual.

## Ciclo de vida implementado no backend

| Estado de conclusão | Representação | Significado |
| --- | --- | --- |
| `PENDING` | `done = false` | A tarefa está aberta. |
| `COMPLETED` | `done = true` | A tarefa foi concluída. |

Os eventos abaixo seguem o [ADR 0001](adr/0001-task-state-model.md). Consulte os [contratos HTTP](architecture.md#endpoints-existentes) para os campos de cada operação.

| Origem | Evento | Condição | Destino e efeito |
| --- | --- | --- | --- |
| Início do ciclo | `CREATE` | Dados de criação válidos. | `PENDING`. Cria a tarefa com `done = false`. |
| `PENDING` | `COMPLETE` | Tarefa existente e pendente. | `COMPLETED`. Define `done = true`. |
| `COMPLETED` | `REOPEN` | Tarefa existente e concluída. | `PENDING`. Define `done = false`. |
| `COMPLETED` | `COMPLETE` | Tarefa já concluída. | `COMPLETED`. Retorna sucesso sem nova escrita. |
| `PENDING` | `REOPEN` | Tarefa já pendente. | `PENDING`. Retorna sucesso sem nova escrita. |
| `PENDING` | `EDIT` | Tarefa existente e dados de edição válidos. | `PENDING`. Atualiza os campos editáveis e preserva `done = false`. |
| `COMPLETED` | `EDIT` | Tarefa existente e dados de edição válidos. | `COMPLETED`. Atualiza os campos editáveis e preserva `done = true`. |
| `PENDING` | `DELETE` | Tarefa existente. | Fim do ciclo. Remove a tarefa. |
| `COMPLETED` | `DELETE` | Tarefa existente. | Fim do ciclo. Remove a tarefa. |

`EDIT` exige uma tarefa existente e preserva seu estado de conclusão. A edição abrange nome, descrição e prioridade. A interface de edição está prevista para o CP03 e o vencimento para o CP04.

A exclusão encerra o ciclo de vida da tarefa e remove seu registro. Uma nova tentativa de excluir a mesma tarefa mantém o efeito da exclusão e retorna HTTP 404 com `TODO_NOT_FOUND`. O início e o fim do diagrama são marcadores conceituais.

```mermaid
stateDiagram-v2
    [*] --> PENDING: CREATE
    PENDING --> COMPLETED: COMPLETE
    COMPLETED --> PENDING: REOPEN
    COMPLETED --> COMPLETED: COMPLETE
    PENDING --> PENDING: REOPEN
    PENDING --> PENDING: EDIT
    COMPLETED --> COMPLETED: EDIT
    PENDING --> [*]: DELETE
    COMPLETED --> [*]: DELETE
```

## Atraso como condição derivada (planejado)

A tarefa está atrasada quando `done` é `false`, há vencimento e a data de vencimento é estritamente anterior à data atual. Uma tarefa com vencimento hoje ainda está no prazo. Uma tarefa concluída ou sem vencimento fica fora da condição de atraso. Reabrir uma tarefa com vencimento passado volta a sujeitá-la à regra. A condição pode mudar com a passagem do tempo mesmo sem alteração no registro.

O atraso será calculado a partir dos dados da tarefa. `LocalDate` é a opção em avaliação para representar o vencimento. O CP04 definirá como determinar a data atual, inclusive o fuso de referência.

## Máquina proposta para a interface de edição

Os estados abaixo descrevem o formulário no navegador. Durante a edição e o salvamento, a interface mantém um rascunho separado dos dados confirmados da tarefa.

| Estado | Significado |
| --- | --- |
| `IDLE` | Formulário fechado. |
| `EDITING` | Formulário aberto com rascunho editável. |
| `SAVING` | Requisição em andamento. A interface bloqueia envios duplicados e aguarda a resposta. |
| `ERROR` | Formulário aberto com rascunho preservado e indicação da falha. |

| Origem | Evento | Destino e efeito |
| --- | --- | --- |
| `IDLE` | Abrir edição. | `EDITING`. Inicializa o rascunho com os dados da tarefa. |
| `EDITING` | Salvar com dados válidos na interface. | `SAVING`. Envia o rascunho. |
| `EDITING` | Salvar com dados inválidos na interface. | `ERROR`. Exibe os erros de validação. |
| `EDITING` | Cancelar. | `IDLE`. Descarta o rascunho. |
| `SAVING` | Receber confirmação da API. | `IDLE`. Atualiza a lista com os dados confirmados. |
| `SAVING` | Receber erro da API ou falha de comunicação. | `ERROR`. Exibe a falha e mantém o rascunho. |
| `ERROR` | Retomar a edição. | `EDITING`. Permite corrigir o rascunho ou reenviá-lo após uma falha transitória. |
| `ERROR` | Cancelar. | `IDLE`. Descarta o rascunho. |

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> EDITING: Abrir edição
    EDITING --> SAVING: Salvar com dados válidos
    EDITING --> ERROR: Dados inválidos
    EDITING --> IDLE: Cancelar
    SAVING --> IDLE: Confirmação da API
    SAVING --> ERROR: Falha no salvamento
    ERROR --> EDITING: Retomar edição
    ERROR --> IDLE: Cancelar
```
