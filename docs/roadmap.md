# Roadmap do DO List

Cada checkpoint segue o [processo de desenvolvimento](development-workflow.md). A situação abaixo registra o trabalho previsto e a etapa atual. A conclusão depende da aprovação do proprietário e do ChatGPT como revisores.

| Checkpoint | Situação | Escopo e resultado esperado |
| --- | --- | --- |
| CP00 — Discovery & Planning | Concluído | Documentar requisitos, arquitetura existente e conceitual, máquinas de estados e processo de desenvolvimento. Registrar a decisão de manter `done`. |
| CP01 — Rebranding | Concluído | Alinhar o nome DO List nas referências do projeto, confirmar a URL oficial e documentar a seleção de modelo e esforço para tarefas do Codex. |
| CP02 — Technical Foundation | Concluído | Estabelecer a base para evolução da API, com validação de entradas, configuração de ambiente, tratamento de erros e testes relevantes. Preservar os fluxos existentes. |
| CP03 — Task Editing | Concluído | Integrar a interface de edição ao PATCH de nome, descrição e prioridade para tarefas pendentes e concluídas. Preservar `done` e tratar falhas na interface. |
| CP04 — Due Dates | Em andamento, aguardando aprovação final | Definir a representação e o fuso de referência do vencimento. Permitir definir, alterar e remover a data, aceitar datas passadas e identificar atraso pela regra derivada. |
| CP05 — Authentication & Security | Planejado | Definir e implementar a estratégia de autenticação. Proteger credenciais e revisar controles de acesso, CORS e renderização de conteúdo fornecido pelo usuário. |
| CP06 — Production Readiness | Planejado | Preparar configuração de produção, confirmar a escolha do banco, preservar a execução por Docker, definir a estratégia de migração de esquema e verificar a persistência dos dados após reinicializações. |
| CP07 — Cloud Deployment | Planejado | Comparar hospedagem conjunta e separada, priorizar opções gratuitas e publicar a aplicação com autenticação e persistência verificadas. |
| CP08 — Cold Start Optimization | Planejado | Medir o tempo de resposta após inatividade no ambiente publicado, avaliar alternativas e aplicar melhorias verificadas por medição. |
| CP09 — Visual Redesign | Planejado | Realizar o redesign com outra IA e validar os fluxos existentes, a responsividade e a interação por teclado e toque. |

## Subetapas do CP02

| Subetapa | Situação |
| --- | --- |
| CP02.1 — Testing Foundation | Concluído |
| CP02.2 — DTOs & Validation | Concluído |
| CP02.3 — Exception Handling | Concluído |
| CP02.4 — REST API & Business Rules | Concluído |
| CP02.5 — Frontend Integration | Concluído |
| CP02.6 — Environment Configuration | Concluído |
| CP02.7 — Regression & Documentation | Concluído |

O CP02.5 migrou a conclusão para `PATCH /todos/{id}/done`, removeu o PUT legado e adicionou [testes do frontend](../tests/frontend/README.md). O CP02.6 externalizou datasource, credenciais, URL pública da API e CORS. A configuração e os procedimentos para volumes existentes estão na [referência de ambiente](configuration.md). O CP02.7 reúne a [regressão e a matriz de rastreabilidade](testing.md) e registra as [pendências técnicas](architecture.md#dívidas-técnicas-e-riscos).

## Subetapas do CP04

| Subetapa | Situação |
| --- | --- |
| CP04.1 — Domain Model & REST API | Concluído |
| CP04.2 — Frontend Integration | Concluído |
| CP04.3 — Regression & Documentation | Aguardando revisão |

## Encerramento proposto do CP04

RF-08 e RF-09 cobrem vencimento opcional, data civil e atraso derivado. A revisão reúne a evolução aditiva do esquema, os contratos de data e os fluxos de edição herdados do CP03. As suítes Java e JavaScript passaram na validação inicial. A retomada confirmou as regressões no Chrome com H2 e no Compose com MySQL e Nginx, incluindo a recriação e a limpeza do projeto descartável. Os resultados e os limites constam na [regressão](testing.md#resultado-do-cp043).

## Encerramento proposto do CP02

A base técnica cobre os cinco endpoints, DTOs e erros MVC, transações, o ciclo de conclusão, o cliente HTTP e a configuração por ambiente. A referência para revisão reúne 119 testes Java, 37 testes JavaScript, Chrome com H2 e Chrome com MySQL no Compose descartável. A publicação, autenticação e persistência em produção seguem planejadas.

Com o CP02 aprovado, o CP03 integrou a edição inline ao PATCH nos dois estados. A [regressão](testing.md) cobre os fluxos de edição, recuperação e persistência.

Consulte os [requisitos](requirements.md) para os critérios funcionais e não funcionais e a [arquitetura](architecture.md) para os riscos e as divergências da configuração atual.
