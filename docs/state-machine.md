# Máquinas de estados do DO List

Uma máquina de estados descreve como eventos mudam o estado de um objeto. Uma transição pode ter uma condição, como exigir que a tarefa exista. Uma autotransição executa uma ação e preserva o estado de origem.

## Comportamento atual

A entidade `Todo` persiste o campo `boolean done`. A API cria toda tarefa com `done = false`. A interface usa `PATCH /todos/{id}/done` para solicitar o estado desejado e `DELETE /todos/{id}` para excluir. A edição inline usa `PATCH /todos/{id}`.

## Comunicação da interface

| Estado ou evento | Comportamento |
| --- | --- |
| Carregamento inicial | A lista ainda não foi confirmada. A interface indica carregamento e bloqueia os controles. |
| Sucesso | Uma lista válida substitui a anterior na ordem recebida. Uma lista vazia confirmada exibe “No tasks yet.” |
| Escrita em andamento | A interface mantém a lista e bloqueia novas operações na página. Só o sucesso da criação limpa o formulário e restaura P3. |
| Falha | A interface mantém os campos e a lista anterior, se houver, e libera os controles. A falha inicial não indica lista vazia. |
| Atualização manual | “Refresh list” executa um GET após falhas, sem repetir a escrita. |

O bloqueio vale para uma página. Outras abas e clientes podem alterar os dados. Uma única requisição pode estar em andamento por página. A sessão de edição segue a máquina de estados abaixo.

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

`EDIT` exige uma tarefa existente e preserva seu estado de conclusão. A edição no formulário visual e na API abrange nome, descrição, prioridade e vencimento.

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

## Atraso como condição derivada na API

A tarefa está atrasada quando `done` é `false`, há vencimento e a data de vencimento é estritamente anterior à data atual. Uma tarefa com vencimento hoje ainda está no prazo. Uma tarefa concluída ou sem vencimento fica fora da condição de atraso. Reabrir uma tarefa com vencimento passado volta a sujeitá-la à regra. A condição pode mudar com a passagem do tempo mesmo sem alteração no registro.

O backend armazena o vencimento como `LocalDate` e deriva o indicador a cada resposta. Todas as tarefas da mesma lista usam a mesma data de referência, lida do `Clock` configurado. O padrão é `America/Maceio`. O navegador mostra a data e usa o indicador da resposta mais recente, atualizado na próxima consulta ou operação. [ADR 0002](adr/0002-due-date-and-reference-time-zone.md)

A [regressão temporal](testing.md#suítes-locais) fixa o Clock para testar a mesma data em fusos diferentes e a passagem de um segundo pela meia-noite. A regressão integrada confere a coerência do atraso com a data de referência em cada resposta.

## Máquina da interface de edição

O lápis abre um formulário dentro do item e foca o nome. Uma única sessão associa o ID da tarefa aos campos do formulário, que guardam o rascunho separado da lista confirmada. O rascunho pertence à página e é descartado quando ela é recarregada. Outras abas ou clientes podem confirmar alterações durante a edição. A descrição `null` aparece vazia e continua `null` enquanto o campo estiver vazio. Apagar uma descrição preenchida envia `""`. Os campos seguem a mesma validação da criação. O vencimento usa a string ISO de data civil ou `null` quando o usuário deixa o campo vazio ou limpa o valor. Uma entrada incompleta no seletor exige correção ou limpeza explícita.

Save valida e envia o rascunho. Cancel e Escape encerram a edição e descartam o rascunho. Clicar fora do editor ou no lápis da tarefa atual deixa a sessão como está.

Ao selecionar outra tarefa, o navegador compara nome, descrição, prioridade e vencimento do rascunho com os valores na abertura e com os dados confirmados mais recentes. Se o rascunho corresponde a qualquer um deles, a troca dispensa PATCH. Caso contrário, a troca usa a mesma validação e salvamento de Save. Só o sucesso abre o editor de destino, usando os dados confirmados pelo servidor. Uma falha descarta o pedido de troca e mantém a sessão. Se o destino sumiu após o sucesso, a interface informa a ausência e mantém a gravação confirmada.

Criar, concluir, reabrir, excluir outra tarefa e atualizar a lista são operações independentes. A própria tarefa em edição pode mudar de estado de conclusão. Sua exclusão fica indisponível. As operações independentes preservam os campos, inclusive o rascunho de vencimento, e os erros do editor e não mudam seu estado para `SAVING`. Enquanto qualquer requisição está em andamento, a página desabilita os controles pertinentes, inclusive campos, Save e Cancel. Após salvar ou cancelar, o foco volta ao lápis da tarefa pelo ID ou ao nome de criação se a tarefa tiver desaparecido. Numa troca bem-sucedida, o foco vai para o nome da tarefa de destino.

A interface só aceita uma resposta de edição que contenha uma lista válida com a tarefa editada. Falhas mantêm a lista confirmada, o rascunho e o editor aberto. Refresh list faz um GET sem repetir o PATCH. A lista recebida pode confirmar uma escrita cuja resposta se perdeu. O formulário permanece com os dados digitados. Quando a tarefa já não existe, o editor continua visível para que o usuário possa copiar ou cancelar o rascunho. Save e troca ficam indisponíveis até resolver essa sessão. As ações independentes continuam disponíveis.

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
| `EDITING` | Cancelar ou trocar sem escrita. | `IDLE`. Encerra a sessão atual. |
| `SAVING` | Receber confirmação da API. | `IDLE`. Atualiza a lista com os dados confirmados. |
| `SAVING` | Receber erro da API ou falha de comunicação. | `ERROR`. Exibe a falha e mantém o rascunho. |
| `ERROR` | Retomar a edição. | `EDITING`. Permite corrigir o rascunho ou reenviá-lo após uma falha transitória. |
| `ERROR` | Cancelar ou trocar sem escrita. | `IDLE`. Encerra a sessão atual. |

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> EDITING: Abrir edição
    EDITING --> SAVING: Salvar com dados válidos
    EDITING --> ERROR: Dados inválidos
    EDITING --> IDLE: Cancelar ou trocar sem escrita
    SAVING --> IDLE: Confirmação da API
    SAVING --> ERROR: Falha no salvamento
    ERROR --> EDITING: Retomar edição
    ERROR --> IDLE: Cancelar ou trocar sem escrita
```
