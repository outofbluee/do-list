# Instruções para agentes do DO List

## Antes de implementar

- Leia os [requisitos](docs/requirements.md), a [arquitetura](docs/architecture.md), o [roadmap](docs/roadmap.md) e o [processo de desenvolvimento](docs/development-workflow.md). Consulte a [máquina de estados](docs/state-machine.md) e o [ADR sobre conclusão de tarefas](docs/adr/0001-task-state-model.md) ao trabalhar com o ciclo de vida das tarefas.
- Confira o estado do Git e leia o código relevante para distinguir o comportamento atual do planejamento.
- Consulte a [política de seleção de modelo e esforço](docs/development-workflow.md#seleção-de-modelo-e-esforço) ao preparar uma tarefa para o Codex.
- Respeite o escopo aprovado para a tarefa e limite as alterações aos arquivos relacionados a ele.

## Durante a implementação

- Mantenha a arquitetura simples. Evite abstrações, camadas e configurações sem necessidade demonstrada.
- Justifique qualquer dependência nova.
- Preserve funcionalidades existentes e alterações em andamento do proprietário.
- Mantenha novas credenciais fora do código-fonte e dos arquivos versionados.
- Crie ou atualize testes nas tarefas que alterarem comportamento e execute as verificações pertinentes.

## Entrega para revisão

- Revise o `git diff` e o conteúdo de arquivos novos antes de solicitar aprovação.
- Entregue um relatório para revisão humana com os arquivos alterados, as validações, as decisões tomadas, as divergências, os riscos e as limitações.
- Mantenha as alterações disponíveis para auditoria. Obtenha aprovação explícita do proprietário antes de realizar um commit ou push.
