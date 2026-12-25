# ADR 0001 — Representar o estado de conclusão com boolean done

**Status** — Aceito como decisão de arquitetura. O CP00 aguarda revisão documental.

## Contexto

A entidade `Todo` e a interface já usam `done` para distinguir tarefas pendentes e concluídas. Os requisitos aprovados permitem concluir e reabrir tarefas, editar seus dados nos dois estados e acompanhar vencimentos opcionais. O atraso depende da data atual e só se aplica a tarefas pendentes com vencimento passado.

## Alternativas consideradas

| Alternativa | Avaliação |
| --- | --- |
| Manter `boolean done`. | Representa os dois estados com o campo já usado pela entidade, pela API e pela interface. As regras de transição ficam na lógica de negócio. |
| Substituir o boolean por um enum de conclusão com `PENDING` e `COMPLETED`. | Torna os nomes dos estados explícitos e facilita adicionar outros estados, ao custo de alterar os contratos atuais para representar os mesmos dois valores. |
| Persistir `OVERDUE` como terceiro estado. | Um registro pode ficar atrasado pela passagem do tempo. Persistir esse estado exigiria sincronização com o calendário e atualização após mudanças de vencimento ou conclusão. |

## Decisão e justificativa

Manter `boolean done` como representação persistida da conclusão. `false` corresponde a `PENDING` e `true` a `COMPLETED`. A criação deve começar pendente. Conclusão e reabertura alteram `done`, enquanto a edição preserva seu valor. Calcular o atraso a partir de `done`, do vencimento e da data atual.

O boolean cobre todos os estados aprovados e mantém a representação já adotada pelo projeto. A condição derivada reflete a passagem do tempo sem exigir atualizações periódicas dos registros.

## Consequências

- A representação do estado de conclusão permanece simples no código, no banco e na API.
- A exibição de atraso acompanha a data atual, inclusive após reabrir a tarefa ou alterar o vencimento.
- O boolean registra somente a situação atual. Eventuais requisitos de histórico, data de conclusão ou autoria da transição exigirão modelagem adicional.
- A camada de negócio precisa garantir as transições. O tipo do campo por si só permite qualquer um dos dois valores.
- O cálculo de atraso depende da definição de data atual, incluindo um fuso de referência.

## Condições para reconsideração

Revisitar a decisão se os requisitos passarem a exigir um terceiro estado independente de vencimento ou um fluxo de conclusão que o boolean já não consiga representar. Se surgirem requisitos de auditoria, avaliar primeiro se o histórico pode ser registrado sem mudar a representação do estado atual.

Consulte a [máquina de estados](../state-machine.md) e as [regras de negócio](../requirements.md#regras-de-negócio).
