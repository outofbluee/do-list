# Requisitos do DO List

O DO List é uma aplicação de gerenciamento de tarefas para uso pessoal e portfólio profissional. O escopo aprovado inclui o ciclo de vida das tarefas, a edição de seus dados, o acompanhamento de vencimentos e a publicação com acesso autenticado.

O CP00 documenta o estado do projeto e o planejamento. Consulte a [arquitetura](architecture.md) para o comportamento observado e o [roadmap](roadmap.md) para a sequência de implementação.

## Requisitos funcionais

| ID | Requisito | Situação no código atual |
| --- | --- | --- |
| RF-01 | Criar tarefas. | O formulário preserva os valores até o sucesso da criação. O backend valida os dados de entrada e sempre cria uma tarefa pendente com ID gerado na persistência. |
| RF-02 | Listar tarefas. | A interface mantém a última lista confirmada, bloqueia operações simultâneas e permite recarregar após falhas. |
| RF-03 | Excluir tarefas. | Disponível para tarefas pendentes e concluídas. A API retorna HTTP 404 para uma tarefa já ausente. |
| RF-04 | Concluir tarefas. | A interface envia `done = true` no PATCH de conclusão. |
| RF-05 | Reabrir tarefas. | A interface envia `done = false` no mesmo PATCH. |
| RF-06 | Definir prioridades. | Disponível na criação e na edição, com opções P1 a P3. O backend exige um inteiro nessa faixa na criação e na edição. |
| RF-07 | Editar nome, descrição e prioridade. | Disponível na própria lista para tarefas pendentes e concluídas, por `PATCH /todos/{id}`. A interface preserva o rascunho após falhas e permite cancelar. |
| RF-08 | Definir, alterar e remover a data de vencimento. | Disponível na criação e na edição em ambos os estados. A API aceita uma data civil de `1000-01-01` a `9999-12-31` ou `null`. |
| RF-09 | Identificar tarefas atrasadas. | A lista indica Overdue conforme o valor calculado pela API a cada resposta, no fuso de referência do backend. |
| RF-10 | Proteger o acesso ao sistema por autenticação. | Planejado. |

A [matriz de rastreabilidade](testing.md#matriz-de-rastreabilidade) registra as verificações de RF-08, RF-09 e das regras de vencimento.

## Requisitos não funcionais

| ID | Requisito | Situação no código atual |
| --- | --- | --- |
| RNF-01 | Disponibilizar a aplicação pela internet. | Planejado. A configuração versionada é voltada para execução local. |
| RNF-02 | Buscar uma solução de hospedagem gratuita. | Avaliação pendente. |
| RNF-03 | Proteger credenciais e validar entradas. | Em aplicação. A API valida os corpos de criação e atualização e usa [respostas padronizadas de erro](api-errors.md) para as falhas cobertas. A configuração atual usa credenciais externas e uma conta dedicada do MySQL. A rotação das credenciais presentes no histórico segue pendente. |
| RNF-04 | Manter uma arquitetura simples e organizada. | Em aplicação. O backend já possui controller, service e repository. |
| RNF-05 | Adicionar testes automatizados relevantes. | Em aplicação. A suíte cobre o contexto, o service, a persistência JPA e o contrato HTTP com MockMvc. Há [testes do cliente HTTP e do navegador](../tests/frontend/README.md). |
| RNF-06 | Preservar a execução utilizando Docker. | Há Dockerfiles e [configuração local por ambiente](configuration.md) com Docker Compose. |
| RNF-07 | Avaliar e minimizar problemas de cold start. | Planejado. Depende de medições no ambiente hospedado. |
| RNF-08 | Manter a interface responsiva e intuitiva. | O CSS permite quebra de linha no formulário. A experiência em telas pequenas e com diferentes formas de interação ainda precisa ser avaliada. |
| RNF-09 | Preservar os novos dados entre reinicializações do ambiente de produção. | Planejado. O ambiente local usa um volume nomeado para o MySQL. |

## Regras de negócio

| ID | Regra aprovada |
| --- | --- |
| RN-01 | O nome é obrigatório, tem até 255 caracteres e deve conter pelo menos um caractere que não seja espaço em branco. |
| RN-02 | Uma tarefa recém-criada começa pendente. |
| RN-03 | A descrição é opcional e aceita `null` ou texto vazio. Quando for texto, tem até 255 caracteres. |
| RN-04 | A prioridade é obrigatória e deve ser um inteiro entre 1 e 3, inclusive. |
| RN-05 | A data de vencimento é opcional. |
| RN-06 | Datas de vencimento passadas são permitidas. |
| RN-07 | Tarefas concluídas podem ser reabertas. Repetir uma conclusão ou reabertura já efetivada mantém o estado e retorna sucesso. |
| RN-08 | Tarefas pendentes e concluídas podem ser editadas. |
| RN-09 | Editar uma tarefa preserva seu estado de conclusão. |
| RN-10 | Uma tarefa pendente com vencimento anterior à data atual é considerada atrasada. |
| RN-11 | Uma tarefa concluída não é considerada atrasada. |
| RN-12 | Uma tarefa sem vencimento não é considerada atrasada. |
| RN-13 | A edição, a mudança de conclusão e a exclusão exigem uma tarefa existente. |

## Decisões aprovadas

- Manter dois estados de conclusão e representá-los com `boolean done`. Calcular o atraso a partir dos dados da tarefa e da data atual. Consulte a [máquina de estados](state-machine.md) e o [ADR 0001](adr/0001-task-state-model.md).
- Dispensar a migração dos dados antigos do ambiente local. Preservar os novos dados em produção.
- Exigir autenticação no sistema publicado.
- Realizar o redesign visual posteriormente, com outra IA.

- Representar o vencimento por `LocalDate`, com `America/Maceio` como fuso de referência padrão. [ADR 0002](adr/0002-due-date-and-reference-time-zone.md)

## Decisões pendentes

- Definir a estratégia de autenticação.
- Comparar MySQL e PostgreSQL. A troca é permitida quando houver vantagens justificadas.
- Avaliar hospedagem conjunta e separada, levando em conta custo, persistência e cold start.
