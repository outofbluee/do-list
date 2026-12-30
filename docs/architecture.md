# Arquitetura do DO List

## Arquitetura atual (AS-IS)

A aplicação local usa HTML, CSS e JavaScript sem frameworks no navegador, Nginx para servir os arquivos estáticos, uma API Spring Boot 4.0.5 em Java 21 e MySQL 8. O backend é construído com Maven e usa Spring Web MVC, Spring Data JPA e MySQL Connector/J.

```mermaid
flowchart LR
    Browser["Navegador"]
    Frontend["Nginx e arquivos estáticos"]
    Controller["Spring Boot / TodoController"]
    Service["TodoService"]
    Repository["TodoRepository / Spring Data JPA"]
    Database[("MySQL 8")]

    Browser -->|"HTTP localhost:3000"| Frontend
    Browser -->|"HTTP localhost:8090/todos"| Controller
    Controller --> Service
    Service --> Repository
    Repository -->|"JDBC mysql:3306"| Database
```

| Componente | Responsabilidade atual |
| --- | --- |
| `todolist-frontend/index.html` | Estrutura o formulário de criação, o seletor de prioridades e a lista. |
| `todolist-frontend/style.css` | Define layout, estilos, indicador de conclusão e cores de prioridade. |
| `todolist-frontend/api.js` | Usa a URL carregada por `config.js` a partir de `api-url.txt` e centraliza o `fetch`, a leitura de erros e a verificação das listas JSON. |
| `todolist-frontend/script.js` | Registra eventos, valida o formulário, controla a operação em andamento e renderiza a lista confirmada. |
| `TodolistApplication` | Inicializa a aplicação Spring Boot. |
| `TodoController` | Expõe `/todos`, valida os DTOs de entrada com Jakarta Validation, passa os campos validados ao service e converte as entidades retornadas em DTOs de resposta. A política CORS dessas rotas é definida por `TodoCorsConfiguration`. |
| `TodoService` | Controla o ciclo de vida das tarefas e delimita as transações de leitura e escrita. Lista as tarefas em ordem crescente de `done`, `priority` e `name`, nessa sequência. |
| `TodoRepository` | Estende `JpaRepository<Todo, Long>` e usa suas operações de persistência. |
| `Todo` e MySQL | A entidade JPA mapeia a tabela `todos` com `id` (`Long`, gerado por `IDENTITY`), `name` e `description` (`String`), `done` (`boolean`) e `priority` (`int`). |

O Nginx serve os arquivos estáticos ao navegador. O JavaScript chama a API diretamente, em outra origem devido à porta. O backend acessa o MySQL pela rede do Compose. A resposta da API contém a lista ordenada, que o frontend usa para renderizar novamente a interface. O arquivo `todolist-backend/index.html` fica na raiz do módulo, fora dos recursos empacotados da aplicação e do contexto de build do Nginx.

### Endpoints existentes

| Método e rota | Entrada | Comportamento atual |
| --- | --- | --- |
| `GET /todos` | Sem corpo. | Lista as tarefas ordenadas. |
| `POST /todos` | `TodoCreateRequest` com `name`, `description` opcional e `priority`. | Cria uma entidade sem ID vindo do cliente e com `done = false`. Retorna a lista ordenada. |
| `PATCH /todos/{id}` | `TodoEditRequest` com `name`, `description` opcional e `priority`. | Edita os três atributos de uma tarefa pendente ou concluída e preserva `done`. |
| `PATCH /todos/{id}/done` | `TodoDoneRequest` com `done` obrigatório. | Define explicitamente a conclusão ou a reabertura, preservando todos os outros campos. Repetir o estado atual tem sucesso sem nova escrita. |
| `DELETE /todos/{id}` | `id` no caminho. | Remove a tarefa encontrada, pendente ou concluída. Repetir a exclusão retorna HTTP 404 e mantém a tarefa ausente. |

Os cinco endpoints respondem com HTTP 200 e uma lista de `TodoResponse` no sucesso. Cada item mantém `id` e `priority` como números, `name` como texto, `description` como texto ou `null` e `done` como booleano. O mapeamento preserva descrições vazias e a ordem entregue pelo service.

Nos DTOs de entrada, o Jackson ignora campos desconhecidos, incluindo `id` e `done` no POST. Para campos conhecidos, nome e descrição usam strings JSON, prioridade usa um número JSON inteiro e `done` usa booleano JSON. Valores como `"2"`, `1.5` e `2.0` são rejeitados como prioridades. A descrição pode ser omitida ou ser `null`. A validação das [regras de entrada](requirements.md#regras-de-negócio) ocorre antes da chamada ao service.

Os dois PATCH recebem `application/json`. A edição substitui o conjunto completo de atributos editáveis. Omitir `description` ou enviar `null` limpa a descrição, enquanto `""` mantém a string vazia. A operação tem formato próprio, sem semântica de JSON Merge Patch. Os dois PATCH usam o ID do caminho e ignoram campos externos ao respectivo DTO. A mudança de estado é idempotente porque o cliente envia o valor desejado em vez de solicitar uma inversão. [RFC 5789, seção 2](https://www.rfc-editor.org/rfc/rfc5789.html#section-2) · [RFC 9110, seção 9.2.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)

PATCH e DELETE exigem um `Long` decimal positivo no caminho. O binder local de `id` rejeita espaços e notação hexadecimal. Um ID inválido resulta em HTTP 400 com `INVALID_PARAMETER`. Após a validação, o service chama `findById` e lança `TodoNotFoundException` quando a tarefa está ausente. O handler converte essa exceção em HTTP 404 com `TODO_NOT_FOUND`.

O `GlobalExceptionHandler` estende o handler padrão do Spring MVC para definir respostas `ProblemDetail` nos erros de entrada, roteamento e media type cobertos. Um advice de menor precedência registra falhas inesperadas e devolve HTTP 500 com mensagem genérica. Os códigos públicos, os cabeçalhos preservados e os limites constam no [contrato de erros da API](api-errors.md).

### Comunicação da interface

O navegador carrega módulos ES nativos. A criação envia nome, descrição e prioridade com P3 inicial. A validação conta unidades UTF-16 como `String.length()` e reproduz os espaços de `Character.isWhitespace` do Java 21. Os campos de texto de uma linha não preservam quebras de linha. O código não corta espaços nem trunca valores.

O cliente envia apenas `{"done":true}` ou `{"done":false}` no PATCH de conclusão. O PUT temporário foi removido após a verificação dessa migração. A edição visual continua prevista para o CP03.

O módulo HTTP verifica o status, o tipo de conteúdo, o array e os tipos necessários à exibição. Aceita descrição nula ou vazia e mantém a ordem recebida, sem reaplicar limites de entrada a registros antigos. A [máquina de comunicação](state-machine.md#comunicação-da-interface) mantém os dados confirmados enquanto aguarda uma resposta válida.

A interface clona um template com SVG estático e usa `textContent` para dados e mensagens. Botões nativos com foco visível e o seletor de prioridade funcionam sem depender de hover. A conclusão informa seu estado por `aria-checked`. A região de status anuncia carregamento e falhas.

### Transações do TodoService

Cada operação de escrita usa `@Transactional`. A criação constrói uma nova entidade pendente sem ID e chama `save` para persistir o novo registro. A edição e a alteração de estado modificam a entidade gerenciada obtida na transação. O Hibernate detecta as mudanças por dirty checking. A exclusão passa a entidade encontrada para `delete`.

A consulta ordenada após a mutação participa da mesma transação. O flush automático sincroniza as alterações da tabela antes da consulta. Uma falha de execução na escrita ou na consulta final provoca rollback. Quando chamada diretamente, a listagem usa `@Transactional(readOnly = true)`. [Transações no Spring Data JPA](https://docs.spring.io/spring-data/jpa/reference/jpa/transactions.html)

### Docker e configuração do banco

| Serviço | Imagem ou build | Porta no host → contêiner | Configuração |
| --- | --- | --- | --- |
| `frontend` | Dockerfile baseado em `nginx:alpine`. | `3000 → 80` | Publica os módulos e recursos selecionados e grava a URL da API em `api-url.txt` ao iniciar. Depende da inicialização do backend. |
| `backend` | Build em duas etapas com Temurin 21 JDK e JRE. | `8090 → 8080` | O Maven Wrapper empacota o JAR com `-DskipTests`. O Compose aguarda o healthcheck do MySQL. |
| `mysql` | `mysql:8`. | `3307 → 3306` | Banco padrão `todolist`, volume `mysql_data` em `/var/lib/mysql` e healthcheck com `SELECT 1` pela conta da aplicação. |

O Compose deriva a URL JDBC do banco configurado e fornece ao Spring Boot as propriedades nativas do datasource. O backend usa uma conta MySQL com permissões de leitura, escrita e atualização de esquema restritas ao seu banco. O Hibernate mantém `ddl-auto=update` até a definição da estratégia de migração no CP06. O volume nomeado preserva os dados durante a recriação dos serviços. O endereço público da API e as origens CORS são [configuráveis por ambiente](configuration.md).

### Testes existentes

Antes do CP02.1, a suíte continha apenas o teste de contexto. A configuração do H2 estava sob `src/test/java/resources`, fora do diretório padrão de recursos de teste, e a dependência do H2 estava ausente. O teste usava o datasource da aplicação e falhava ao resolver o host `mysql` fora da rede do Compose. A execução de referência do CP02.1 reproduziu a falha.

No CP02.1, o teste de contexto e os testes JPA passaram com o perfil `test` e bancos H2 em memória, sem depender de MySQL ou Docker. A suíte também cobre o `TodoService` com JUnit e Mockito, sem carregar o Spring nos testes unitários. Consulte os [testes do backend](../todolist-backend/README.md#testes-do-backend) para o comando de execução e os limites da cobertura com H2.

No CP02.2, os testes com MockMvc verificam a estrutura e a ordem das respostas de sucesso, os campos mapeados para o service, os limites de validação, os tipos JSON e a rejeição de requisições inválidas antes da chamada ao service.

No CP02.3, os testes com MockMvc também verificam os campos de `ProblemDetail`, todas as violações de campo, a preservação de cabeçalhos HTTP e a ausência de detalhes internos nas respostas padronizadas.

Os testes unitários verificam a criação no service, a busca por ID e as regras de transição. MockMvc cobre os dois PATCH, a rejeição do PUT com 405 e o cabeçalho Allow, erros e preflight CORS. Os testes de integração em H2 chamam o service gerenciado pelo Spring sem uma transação externa do teste, consultam os registros após o retorno e verificam rollback em falhas de escrita e de consulta. O perfil `test` usa um datasource H2 do código de teste para isolar a suíte e o navegador de configurações JDBC externas. Consulte também os [testes do frontend](../tests/frontend/README.md).

### Divergências, dívidas técnicas e riscos

- O CP01 confirmou `https://github.com/outofbluee/do-list.git` como URL oficial, atualizou a instrução de clonagem no README e corrigiu o endereço do remoto `origin` local.
- O contrato usa IDs numéricos `Long`. O navegador recusa a lista inteira se algum ID não for um inteiro positivo seguro (máximo de 9.007.199.254.740.991). A última lista válida permanece visível para evitar ações sobre um ID arredondado.
- Os contratos separados reduzem o reenvio de atributos. Sem controle de versão ou bloqueios explícitos, transações concorrentes ainda podem sobrescrever alterações feitas a partir de outra leitura da mesma tarefa.
- As credenciais versionadas anteriormente exigem rotação. A topologia local publica a porta do MySQL no host, e a autenticação da API segue no CP05.
- O CP02.5 corrigiu a interpretação de conteúdo externo como HTML. A revisão geral de segurança segue no CP05. Ainda falta avaliar acessibilidade com tecnologias assistivas e dispositivos físicos.
- A atualização automática do esquema e o empacotamento da imagem sem executar a suíte são pontos a endereçar antes de usar a configuração em produção.

## Arquitetura planejada (TO-BE)

O desenho mantém um frontend web, uma API e um banco relacional. A interface oferecerá edição, gerenciamento de vencimentos e indicação de atraso. A API exigirá autenticação para as operações protegidas. O banco guardará a data de vencimento opcional junto aos dados da tarefa. A regra de atraso será derivada conforme a [máquina de estados](state-machine.md).

```mermaid
flowchart LR
    Browser["Navegador"]
    Frontend["Frontend web"]
    Backend["API com autenticação e validação"]
    Database[("Banco relacional com persistência em produção")]

    Browser -->|"HTTPS"| Frontend
    Browser -->|"HTTPS / operações de tarefas"| Backend
    Backend -->|"Persistência"| Database
```

A estratégia de autenticação, o contrato das operações de vencimento, a escolha entre MySQL e PostgreSQL e a topologia de hospedagem serão definidos nos checkpoints correspondentes. A execução por Docker deve continuar disponível. O deploy deverá manter os dados novos entre reinicializações e permitir medir cold start.
