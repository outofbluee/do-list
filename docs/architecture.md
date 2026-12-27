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
| `todolist-frontend/script.js` | Mantém a lista em memória, renderiza os itens e usa `fetch` para criar, listar, alternar a conclusão e excluir. A criação envia nome, descrição e prioridade, com P3 como opção inicial. |
| `TodolistApplication` | Inicializa a aplicação Spring Boot. |
| `TodoController` | Expõe `/todos`, desserializa o corpo das mutações diretamente em `Todo` e delega ao service. Permite CORS para `http://localhost:3000`, `http://127.0.0.1:3000` e `http://127.0.0.1:5500`. |
| `TodoService` | Persiste e remove tarefas via repository. Lista as tarefas em ordem crescente de `done`, `priority` e `name`, nessa sequência. |
| `TodoRepository` | Estende `JpaRepository<Todo, Long>` e usa suas operações de persistência. |
| `Todo` e MySQL | A entidade JPA mapeia a tabela `todos` com `id` (`Long`, gerado por `IDENTITY`), `name` e `description` (`String`), `done` (`boolean`) e `priority` (`int`). |

O Nginx serve os arquivos estáticos ao navegador. O JavaScript chama a API diretamente, em outra origem devido à porta. O backend acessa o MySQL pela rede do Compose. A resposta da API contém a lista ordenada, que o frontend usa para renderizar novamente a interface. O arquivo `todolist-backend/index.html` fica na raiz do módulo, fora dos recursos empacotados da aplicação e do contexto de build do Nginx.

### Endpoints existentes

| Método e rota | Entrada | Comportamento atual |
| --- | --- | --- |
| `GET /todos` | Sem corpo. | Lista as tarefas ordenadas. |
| `POST /todos` | JSON desserializado em `Todo`. | Executa `save(todo)` e retorna a lista ordenada. |
| `PUT /todos` | JSON desserializado em `Todo`, com `id` no corpo no fluxo da interface. | Executa `save(todo)` e retorna a lista ordenada. A interface usa esse endpoint para alternar `done`, enviando o objeto inteiro. |
| `DELETE /todos/{id}` | `id` no caminho. | Executa `deleteById(id)` e retorna a lista ordenada. |

### Docker e configuração do banco

| Serviço | Imagem ou build | Porta no host → contêiner | Configuração |
| --- | --- | --- | --- |
| `frontend` | Dockerfile baseado em `nginx:alpine`. | `3000 → 80` | Copia o frontend para `/usr/share/nginx/html`. Depende da inicialização do backend no Compose. |
| `backend` | Build em duas etapas com Temurin 21 JDK e JRE. | `8090 → 8080` | O Maven Wrapper empacota o JAR com `-DskipTests`. O Compose aguarda o healthcheck do MySQL. |
| `mysql` | `mysql:8`. | `3307 → 3306` | Banco `todolist`, volume `mysql_data` em `/var/lib/mysql` e healthcheck via `mysqladmin ping`. |

O datasource configurado aponta para `jdbc:mysql://mysql:3306/todolist` e usa a conta administrativa do MySQL. O Hibernate aplica alterações de esquema na inicialização com `ddl-auto=update`. O volume nomeado preserva os dados locais enquanto for mantido.

### Testes existentes

Antes do CP02.1, a suíte continha apenas o teste de contexto. A configuração do H2 estava sob `src/test/java/resources`, fora do diretório padrão de recursos de teste, e a dependência do H2 estava ausente. O teste usava o datasource da aplicação e falhava ao resolver o host `mysql` fora da rede do Compose. A execução de referência do CP02.1 reproduziu a falha.

No CP02.1, o teste de contexto e os testes JPA passaram com o perfil `test` e bancos H2 em memória, sem depender de MySQL ou Docker. A suíte também cobre o `TodoService` com JUnit e Mockito, sem carregar o Spring nos testes unitários. Consulte os [testes do backend](../todolist-backend/README.md#testes-do-backend) para o comando de execução e os limites da cobertura com H2.

### Divergências, dívidas técnicas e riscos

- O CP01 confirmou `https://github.com/outofbluee/do-list.git` como URL oficial, atualizou a instrução de clonagem no README e corrigiu o endereço do remoto `origin` local.
- O endereço da API fixado em `localhost:8090` no JavaScript e a lista de origens locais do CORS precisam ser revistos para a publicação. O README e o Compose usam a porta `8090` para acesso no host.
- O formulário rejeita somente nome vazio e oferece prioridades de 1 a 3. O backend aceita `Todo` diretamente, sem validação explícita de nome ou prioridade. No `POST`, o fluxo padrão começa com `done = false`, mas a API aceita um valor de `done` enviado pelo cliente.
- O `PUT` usa `save` sem verificar a existência da tarefa ou preservar explicitamente `done`, e o frontend envia uma cópia completa do objeto. Faltam as garantias de edição de RF-07, inclusive proteção contra sobrescrita de campos por uma edição concorrente. A interface também altera `done` em memória antes da resposta e os fluxos de mutação carecem de tratamento consistente de falhas.
- Existem credenciais no Compose e nas propriedades do datasource, inclusive na configuração do healthcheck. O backend usa uma conta administrativa e o Compose publica a porta do banco no host. A API ainda não exige autenticação.
- O frontend insere nome e descrição em `innerHTML`, o que permite que conteúdo de tarefa seja interpretado como HTML. O controle de conclusão é focalizável e tem ação por clique, mas carece de tratamento de teclado. O botão de exclusão depende de `hover` para ficar visível.
- A atualização automática do esquema e o empacotamento da imagem sem executar a suíte são pontos a endereçar antes de usar a configuração em produção.

## Arquitetura planejada (TO-BE)

O desenho mantém um frontend web, uma API e um banco relacional. A interface oferecerá edição, gerenciamento de vencimentos e indicação de atraso. A API validará entradas, verificará a existência de tarefas nas edições, preservará o estado de conclusão e exigirá autenticação para as operações protegidas. O banco guardará a data de vencimento opcional junto aos dados da tarefa. A regra de atraso será derivada conforme a [máquina de estados](state-machine.md).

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

A estratégia de autenticação, o contrato das operações de edição e vencimento, a escolha entre MySQL e PostgreSQL e a topologia de hospedagem serão definidos nos checkpoints correspondentes. A execução por Docker deve continuar disponível. O deploy deverá manter os dados novos entre reinicializações e permitir medir cold start.
