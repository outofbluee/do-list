# Processo de desenvolvimento do DO List

| Participante | Responsabilidade |
| --- | --- |
| Proprietário do projeto | Define prioridades, participa do planejamento e da revisão, aprova as entregas e autoriza explicitamente commits e pushes. |
| ChatGPT | Apoia o planejamento, revisa as alterações e participa da aprovação de cada checkpoint. |
| Codex | Analisa o repositório, implementa o escopo aprovado, audita o diff, executa as validações e entrega um relatório para revisão. |

## Fluxo por checkpoint

1. **Análise.** Ler a documentação e o código relevante. Identificar o comportamento vigente, as dependências e eventuais divergências com o planejamento.
2. **Planejamento.** Registrar escopo, critérios de aceitação, riscos e validações previstas. Selecionar a configuração recomendada para a tarefa do Codex. Submeter mudanças de escopo ao proprietário e ao ChatGPT.
3. **Implementação.** Aplicar as mudanças aprovadas e preservar os fluxos existentes fora do escopo. Criar ou atualizar testes quando a tarefa alterar comportamento.
4. **Auditoria.** Examinar `git status --short` e `git diff` antes de solicitar aprovação. Se houver mudanças no index, conferir também `git diff --cached`. Revisar arquivos novos ainda não rastreados pelo conteúdo integral ou com `git diff --no-index /dev/null <arquivo>`. Conferir requisitos, efeitos colaterais, segurança das configurações e pertinência de cada arquivo ao escopo.
5. **Testes.** Executar as verificações relevantes ao checkpoint e registrar resultados, falhas e limitações. Em alterações documentais, verificar também links, referências técnicas, exemplos e diagramas.
6. **Aprovação.** Entregar o relatório e disponibilizar todas as alterações para revisão. O proprietário e o ChatGPT avaliam o diff, os testes e os critérios de aceitação. Se a revisão pedir correções, atualizar a entrega e repetir as validações afetadas antes de obter aprovação.
7. **Commit.** Após a aprovação da entrega e a autorização explícita do proprietário para o commit, incluir apenas os arquivos revisados e usar Conventional Commits. O push exige autorização explícita do proprietário para essa operação.

## Seleção de modelo e esforço

Toda tarefa enviada ao Codex deve informar o modelo recomendado, o esforço de raciocínio recomendado, a complexidade estimada e a justificativa da configuração.

| Esforço | Quando usar |
| --- | --- |
| Low | Alterações textuais, renomeações não disruptivas e ajustes simples. |
| Medium | Funcionalidades convencionais, CRUD, testes e documentação técnica. |
| High | Autenticação, segurança, refatorações e infraestrutura complexa. |
| Ultra ou equivalente | Problemas de elevada complexidade técnica. |

Escolha a configuração mais econômica capaz de atender aos critérios de qualidade. Aumente o esforço quando a complexidade técnica justificar, por exemplo, pelo risco de regressão ou pela dificuldade de verificar o resultado. A quantidade de arquivos, por si só, é insuficiente para elevar o esforço.

## Conventional Commits

Usar o formato `tipo(escopo): descrição curta`. O escopo é opcional. Tipos comuns incluem `feat`, `fix`, `docs`, `test` e `refactor`. A descrição deve resumir a mudança, por exemplo `docs(cp00): documentar requisitos e arquitetura inicial`.

## Definition of Done

- Os critérios de aceitação estão atendidos e os arquivos alterados pertencem ao escopo aprovado.
- O comportamento existente foi preservado fora das mudanças aprovadas.
- Os testes e as verificações aplicáveis foram executados. Limitações e falhas foram registradas e consideradas na aprovação.
- A documentação afetada corresponde ao comportamento entregue e registra decisões pendentes.
- O diff completo, incluindo arquivos novos, foi auditado e disponibilizado com o relatório para revisão humana.
- O proprietário e o ChatGPT aprovaram a entrega. A autorização para commit e push segue as regras do fluxo.
