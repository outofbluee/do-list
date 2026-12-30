# Roadmap do DO List

Cada checkpoint segue o [processo de desenvolvimento](development-workflow.md). A situação abaixo registra o trabalho previsto e a etapa atual. A conclusão depende da aprovação do proprietário e do ChatGPT como revisores.

| Checkpoint | Situação | Escopo e resultado esperado |
| --- | --- | --- |
| CP00 — Discovery & Planning | Concluído | Documentar requisitos, arquitetura existente e conceitual, máquinas de estados e processo de desenvolvimento. Registrar a decisão de manter `done`. |
| CP01 — Rebranding | Concluído | Alinhar o nome DO List nas referências do projeto, confirmar a URL oficial e documentar a seleção de modelo e esforço para tarefas do Codex. |
| CP02 — Technical Foundation | Em andamento | Estabelecer a base para evolução da API, com validação de entradas, configuração de ambiente, tratamento de erros e testes relevantes. Preservar os fluxos existentes. |
| CP03 — Task Editing | Planejado | Integrar a interface de edição ao PATCH de nome, descrição e prioridade para tarefas pendentes e concluídas. Preservar `done` e tratar falhas na interface. |
| CP04 — Due Dates | Planejado | Definir a representação e o fuso de referência do vencimento. Permitir definir, alterar e remover a data, aceitar datas passadas e identificar atraso pela regra derivada. |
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
| CP02.6 — Environment Configuration | Aguardando revisão |
| CP02.7 — Regression & Documentation | Planejado |

O CP02.5 migrou a conclusão para `PATCH /todos/{id}/done`, removeu o PUT legado e adicionou [testes do frontend](../tests/frontend/README.md). O CP02.6 externalizou datasource, credenciais, URL pública da API e CORS. A configuração e os procedimentos para volumes existentes estão na [referência de ambiente](configuration.md). A regressão integrada mais abrangente segue no CP02.7.

Consulte os [requisitos](requirements.md) para os critérios funcionais e não funcionais e a [arquitetura](architecture.md) para os riscos e as divergências da configuração atual.
