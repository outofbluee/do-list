# Máquinas de estados do DO List

Uma máquina de estados descreve como eventos mudam o estado de um objeto. Uma transição pode ter uma condição, como exigir que a tarefa exista. Uma autotransição executa uma ação e preserva o estado de origem.

## Comportamento atual

A entidade `Todo` persiste o campo `boolean done`. No fluxo da interface, a criação omite `done` e o Java usa `false` por padrão. Na lista, o controle de conclusão alterna `done` no objeto em memória e envia a entidade inteira em `PUT /todos`. A exclusão usa `DELETE /todos/{id}`.

A API aceita a entidade diretamente em `POST` e `PUT`. O service usa a mesma operação de persistência nos dois casos, sem aplicar explicitamente as transições abaixo. Uma requisição de criação pode informar `done`, e o `PUT` pode alterar dados da tarefa sem as garantias previstas para o evento `EDIT`. A interface atual ainda carece de um fluxo de edição de dados e de vencimento.

## Ciclo de vida planejado

| Estado de conclusão | Representação | Significado |
| --- | --- | --- |
| `PENDING` | `done = false` | A tarefa está aberta. |
| `COMPLETED` | `done = true` | A tarefa foi concluída. |

Os eventos abaixo representam operações de domínio. O contrato HTTP será detalhado nos checkpoints de implementação.

| Origem | Evento | Condição | Destino e efeito |
| --- | --- | --- | --- |
| Início do ciclo | `CREATE` | Dados de criação válidos. | `PENDING`. Cria a tarefa com `done = false`. |
| `PENDING` | `COMPLETE` | Tarefa existente e pendente. | `COMPLETED`. Define `done = true`. |
| `COMPLETED` | `REOPEN` | Tarefa existente e concluída. | `PENDING`. Define `done = false`. |
| `PENDING` | `EDIT` | Tarefa existente e dados de edição válidos. | `PENDING`. Atualiza os campos editáveis e preserva `done = false`. |
| `COMPLETED` | `EDIT` | Tarefa existente e dados de edição válidos. | `COMPLETED`. Atualiza os campos editáveis e preserva `done = true`. |
| `PENDING` | `DELETE` | Tarefa existente. | Fim do ciclo. Remove a tarefa. |
| `COMPLETED` | `DELETE` | Tarefa existente. | Fim do ciclo. Remove a tarefa. |

`EDIT` exige uma tarefa existente e preserva seu estado de conclusão. A edição abrange nome, descrição e prioridade no CP03. O CP04 acrescenta a definição, alteração e remoção do vencimento, também preservando `done`. A exclusão encerra o ciclo de vida da tarefa e remove seu registro. O início e o fim do diagrama são marcadores conceituais.

```mermaid
stateDiagram-v2
    [*] --> PENDING: CREATE
    PENDING --> COMPLETED: COMPLETE
    COMPLETED --> PENDING: REOPEN
    PENDING --> PENDING: EDIT
    COMPLETED --> COMPLETED: EDIT
    PENDING --> [*]: DELETE
    COMPLETED --> [*]: DELETE
```

### Atraso como condição derivada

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
