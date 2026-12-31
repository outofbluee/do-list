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
| `todolist-frontend/index.html` | Estrutura a lista e os formulários de criação e edição inline. |
| `todolist-frontend/style.css` | Define layout, estilos, indicador de conclusão e cores de prioridade. |
| `todolist-frontend/api.js` | Usa a URL carregada por `config.js` a partir de `api-url.txt` e centraliza o `fetch`, a leitura de erros e a verificação das listas JSON. |
| `todolist-frontend/dates.js` | Compartilha validação e formatação de datas civis com os módulos publicados no Nginx. |
| `todolist-frontend/script.js` | Registra eventos, compartilha a validação dos formulários, controla operações e edições e renderiza a lista confirmada. |
| `TodolistApplication` | Inicializa a aplicação Spring Boot. |
| `TodoController` | Expõe `/todos`, valida os DTOs de entrada com Jakarta Validation, passa os campos validados ao service e converte as entidades retornadas em DTOs de resposta. A política CORS dessas rotas é definida por `TodoCorsConfiguration`. |
| `TodoService` | Controla o ciclo de vida das tarefas e delimita as transações de leitura e escrita. Lista as tarefas em ordem crescente de `done`, `priority` e `name`, nessa sequência. |
| `TodoRepository` | Estende `JpaRepository<Todo, Long>` e usa suas operações de persistência. |
| `Todo` e MySQL | A entidade JPA mapeia a tabela `todos` com `id` (`Long`, gerado por `IDENTITY`), `name` e `description` (`String`), `done` (`boolean`), `priority` (`int`) e `due_date` (SQL `DATE` opcional, mapeado como `LocalDate`). |

O Nginx serve os arquivos estáticos ao navegador. O JavaScript chama a API diretamente, em outra origem devido à porta. O backend acessa o MySQL pela rede do Compose. A resposta da API contém a lista ordenada, que o frontend usa para renderizar novamente a interface. O arquivo `todolist-backend/index.html` fica na raiz do módulo, fora dos recursos empacotados da aplicação e do contexto de build do Nginx.

### Endpoints existentes

| Método e rota | Entrada | Comportamento atual |
| --- | --- | --- |
| `GET /todos` | Sem corpo. | Lista as tarefas ordenadas. |
| `POST /todos` | `TodoCreateRequest` com `name`, `priority` e os campos opcionais `description` e `dueDate`. | Cria uma entidade sem ID vindo do cliente e com `done = false`. Retorna a lista ordenada. |
| `PATCH /todos/{id}` | `TodoEditRequest` com `name`, `priority` e os campos opcionais `description` e `dueDate`. | Substitui os quatro atributos editáveis de qualquer tarefa existente e preserva `id` e `done`. |
| `PATCH /todos/{id}/done` | `TodoDoneRequest` com `done` obrigatório. | Define explicitamente a conclusão ou a reabertura, preservando todos os outros campos. Repetir o estado atual tem sucesso sem nova escrita. |
| `DELETE /todos/{id}` | `id` no caminho. | Remove a tarefa encontrada, pendente ou concluída. Repetir a exclusão retorna HTTP 404 e mantém a tarefa ausente. |

Os cinco endpoints respondem com HTTP 200 e uma lista de `TodoResponse` no sucesso. Cada item mantém `id` e `priority` como números, `name` como texto, `description` como texto ou `null` e `done` como booleano. A resposta também inclui `dueDate`, como data ISO ou `null`, e `overdue`, sempre booleano. O mapeamento preserva descrições vazias e a ordem por `done`, `priority` e `name`.

Nos DTOs de entrada, o Jackson ignora campos desconhecidos, incluindo `id`, `done` e `overdue` no POST e no PATCH de edição. Para campos conhecidos, nome e descrição usam strings JSON, prioridade usa um número JSON inteiro e `done` usa booleano JSON. Valores como `"2"`, `1.5` e `2.0` são rejeitados como prioridades. A descrição pode ser omitida ou ser `null`. A validação das [regras de entrada](requirements.md#regras-de-negócio) ocorre antes da chamada ao service.

Os dois PATCH recebem `application/json`. A edição substitui o conjunto completo de atributos editáveis. Omitir `description` ou enviar `null` limpa a descrição, enquanto `""` mantém a string vazia. A operação tem formato próprio, sem semântica de JSON Merge Patch. Os dois PATCH usam o ID do caminho e ignoram campos externos ao respectivo DTO. A mudança de estado é idempotente porque o cliente envia o valor desejado em vez de solicitar uma inversão. [RFC 5789, seção 2](https://www.rfc-editor.org/rfc/rfc5789.html#section-2) · [RFC 9110, seção 9.2.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)

No POST, `dueDate` ausente ou nulo cria uma tarefa sem vencimento. No PATCH de edição, ambos removem o vencimento anterior. Uma data deve ser uma string ISO com quatro dígitos no ano, como `"2027-01-15"`, no intervalo inclusivo de `1000-01-01` a `9999-12-31`. A data pode ser passada. O PATCH de conclusão ignora campos externos, incluindo `dueDate` e `overdue`, e preserva o vencimento.

O controller usa `LocalDate.now(clock)` uma vez por lista. Cada tarefa calcula `overdue` a partir dessa referência, de `done` e de `dueDate`. O cálculo acompanha a passagem do tempo sem escrita no banco. [ADR 0002](adr/0002-due-date-and-reference-time-zone.md)

PATCH e DELETE exigem um `Long` decimal positivo no caminho. O binder local de `id` rejeita espaços e notação hexadecimal. Um ID inválido resulta em HTTP 400 com `INVALID_PARAMETER`. Após a validação, o service chama `findById` e lança `TodoNotFoundException` quando a tarefa está ausente. O handler converte essa exceção em HTTP 404 com `TODO_NOT_FOUND`.

O `GlobalExceptionHandler` estende o handler padrão do Spring MVC para definir respostas `ProblemDetail` nos erros de entrada, roteamento e media type cobertos. Um advice de menor precedência registra falhas inesperadas e devolve HTTP 500 com mensagem genérica. Os códigos públicos, os cabeçalhos preservados e os limites constam no [contrato de erros da API](api-errors.md).

### Comunicação da interface

O navegador carrega módulos ES nativos. A criação envia nome, descrição, prioridade com P3 inicial e vencimento opcional. A validação conta unidades UTF-16 como `String.length()` e reproduz os espaços de `Character.isWhitespace` do Java 21. O nome e a descrição de criação usam campos de uma linha. Na edição, a descrição usa uma área de texto que aceita quebras de linha. O código não corta espaços nem trunca valores.

O cliente envia apenas `{"done":true}` ou `{"done":false}` no PATCH de conclusão. O PUT temporário foi removido após a verificação dessa migração. Na edição inline, o cliente envia nome, descrição, prioridade e vencimento por `PATCH /todos/{id}`. Save e a troca com alterações usam o mesmo salvamento. As operações independentes atualizam a lista na ordem recebida e reposicionam o editor pelo ID, preservando seu rascunho. A [máquina de edição](state-machine.md#máquina-da-interface-de-edição) descreve a detecção de alterações, o bloqueio durante requisições e a recuperação após erro.

O cliente atualizado sempre inclui `dueDate` na criação e na edição, como data ISO ou `null`. Isso resolve a incompatibilidade transitória do CP04.1. Clientes anteriores ainda podem limpar o vencimento ao omitir o campo no PATCH.

Os formulários usam um seletor de data nativo e um controle para limpar o vencimento. O módulo `dates.js` compartilha a validação de calendário e faixa entre os formulários e a leitura da lista. A lista formata a data civil como `14 Jan 2027`, usando seus componentes textuais, e indica Overdue conforme `overdue` recebido. O indicador passa a refletir a virada do dia quando a página recebe uma nova resposta da API, por exemplo ao recarregar ou executar uma operação.

O módulo HTTP verifica o status, o tipo de conteúdo, o array e os tipos necessários à exibição. Exige vencimento válido ou nulo e indicador de atraso booleano. Aceita descrição nula ou vazia e mantém a ordem recebida, sem reaplicar os limites de nome, descrição e prioridade a registros antigos. A [máquina de comunicação](state-machine.md#comunicação-da-interface) mantém os dados confirmados enquanto aguarda uma resposta válida.

A interface clona um template com SVG estático e usa `textContent` para dados e mensagens. Em dispositivos com mouse e hover, lápis e lixeira aparecem com o ponteiro ou com foco dentro da tarefa, mantendo seu espaço no layout. Em toque ou sem hover, ficam visíveis. Save e Cancel permanecem visíveis no editor. Os botões nativos têm foco visível. A conclusão informa seu estado por `aria-checked`. A região de status anuncia carregamento e falhas.

### Transações do TodoService

Cada operação de escrita usa `@Transactional`. A criação constrói uma nova entidade pendente sem ID e chama `save` para persistir o novo registro. A edição e a alteração de estado modificam a entidade gerenciada obtida na transação. O Hibernate detecta as mudanças por dirty checking. A exclusão passa a entidade encontrada para `delete`.

A consulta ordenada após a mutação participa da mesma transação. O flush automático sincroniza as alterações da tabela antes da consulta. Uma falha de execução na escrita ou na consulta final provoca rollback. Quando chamada diretamente, a listagem usa `@Transactional(readOnly = true)`. [Transações no Spring Data JPA](https://docs.spring.io/spring-data/jpa/reference/jpa/transactions.html)

### Docker e configuração do banco

| Serviço | Imagem ou build | Porta no host → contêiner | Configuração |
| --- | --- | --- | --- |
| `frontend` | Dockerfile baseado em `nginx:alpine`. | `3000 → 80` | Publica os módulos e recursos selecionados e grava a URL da API em `api-url.txt` ao iniciar. Depende da inicialização do backend. |
| `backend` | Build em duas etapas com Temurin 21 JDK e JRE. | `8090 → 8080` | O Maven Wrapper empacota o JAR com `-DskipTests`. O Compose aguarda o healthcheck do MySQL. |
| `mysql` | `mysql:8`. | `3307 → 3306` | Banco padrão `todolist`, volume `mysql_data` em `/var/lib/mysql` e healthcheck com `SELECT 1` pela conta da aplicação. |

O Compose deriva a URL JDBC do banco configurado e fornece ao Spring Boot as propriedades nativas do datasource. O backend usa uma conta MySQL com permissões de leitura, escrita e atualização de esquema restritas ao seu banco. O Hibernate mantém `ddl-auto=update` até a definição da estratégia de migração no CP06. A coluna `due_date` admite `NULL`, para que registros antigos permaneçam sem vencimento. O [cenário de evolução](testing.md#evolução-do-esquema-do-cp03) aplica ao MySQL descartável o DDL exportado do CP03 e inicia o backend atualizado sobre o mesmo volume. A comparação cobre uma alteração aditiva com registros sintéticos. A estratégia formal para mudanças de esquema e recuperação fica no CP06. O volume nomeado preserva os dados durante a recriação dos serviços. O endereço público da API e as origens CORS são [configuráveis por ambiente](configuration.md).

### Testes existentes

A [estratégia de testes](testing.md) relaciona as suítes Java e JavaScript, a execução com Chrome e os testes do Compose aos requisitos do projeto.

### Dívidas técnicas e riscos

| ID | Pendência e impacto | Motivo e condição de revisão |
| --- | --- | --- |
| DT-01 | A API aberta permite leitura e escrita por quem a alcança. O Compose publica portas no host, inclusive MySQL. | Topologia local preservada. Rever autenticação, autorização e exposição no CP05 antes da publicação. |
| DT-02 | Credenciais do histórico são consideradas expostas. Volumes antigos podem manter contas e concessões anteriores. | A rotação exige ação administrativa do proprietário antes de reutilizar o ambiente. Rever identificadores, escape e privilégios MySQL no CP05. |
| DT-03 | Variáveis de ambiente e arquivos locais podem ser lidos por operadores do ambiente. Exceções inesperadas geram stack traces nos logs. | Rever acesso, retenção e dados sensíveis no CP05 e definir gestão de segredos no CP06. |
| DT-04 | A atualização automática de esquema dificulta reproduzir mudanças. A imagem empacota o JAR com testes pulados. | Preservar o fluxo local. Definir migrações e critérios de validação de build no CP06. |
| DT-05 | Uma requisição sem resposta pode manter controles bloqueados. Uma escrita pode ter sido efetivada apesar da falha de rede. | Revisar o timeout HTTP no CP08 com medições de latência. Preservar a conferência por GET e evitar repetição automática. |
| DT-06 | Abas e clientes concorrentes podem sobrescrever alterações. | O bloqueio de requisições simultâneas vale por página. Rever conflitos se o uso simultâneo passar a exigir detecção de sobrescritas. |
| DT-07 | IDs Long acima de 9.007.199.254.740.991 impedem o cliente de aceitar a lista. | O cliente rejeita arredondamentos. Rever a representação antes de exigir IDs maiores. |
| DT-08 | Chamadas internas ao service podem contornar restrições dos DTOs. | A API é o consumidor atual. Rever validação ao incluir outros consumidores. |
| DT-09 | Teclado e toque emulado cobrem apenas parte da experiência de uso. | Validar tecnologias assistivas e dispositivos físicos na revisão de interface do CP09. |

## Arquitetura planejada (TO-BE)

O desenho mantém um frontend web, uma API e um banco relacional. A interface usa o vencimento armazenado e o indicador derivado pela API, conforme a [máquina de estados](state-machine.md). A API exigirá autenticação para as operações protegidas.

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

A estratégia de autenticação, a escolha entre MySQL e PostgreSQL e a topologia de hospedagem serão definidos nos checkpoints correspondentes. A execução por Docker deve continuar disponível. O deploy deverá manter os dados novos entre reinicializações e permitir medir cold start.
