# Regressão do DO List

Execute os comandos na raiz do repositório. Para reproduzir o ambiente usado no CP02.7, use Linux, Java 21, Node.js 22.23.3 e Chrome. O Maven Wrapper e o npm podem precisar de rede no primeiro uso. Os testes locais dispensam o arquivo `.env`.

## Suítes locais

```sh
(cd todolist-backend && ./mvnw clean test)
node --test tests/frontend/api.test.mjs
TZ=Pacific/Honolulu node --test tests/frontend/api.test.mjs
TZ=Pacific/Kiritimati node --test tests/frontend/api.test.mjs
```

| Suíte | Evidência | Limite |
| --- | --- | --- |
| `TodoServiceTests` | JUnit e Mockito verificam decisões de escrita, consulta ordenada e interrupção em ID ausente. | Repositório simulado. |
| `TodolistApplicationTests` e `TodoRepositoryTests` | Contexto com propriedades JDBC conflitantes, ID gerado, leitura, ordenação e exclusão em H2. | Os testes JPA revertem a transação. |
| `TodoServiceIntegrationTests` | Service gerenciado pelo Spring, leitura após commit, idempotência e rollback por falha de escrita ou consulta final. | H2 em memória, sem transação externa do teste. |
| `TodoControllerTests`, `GlobalExceptionHandlerTests` e `TodoCors*Tests` | MockMvc verifica DTOs, IDs, os cinco endpoints, tipos JSON, cabeçalhos, origens e os oito códigos de [erro](api-errors.md). | Service simulado. O 500 é provocado de forma controlada. Filtros e infraestrutura têm tratamento próprio. |
| [Cliente JavaScript](../tests/frontend/api.test.mjs) | Configuração padrão e personalizada, URL inválida ou ausente, métodos, payloads, ordem, IDs seguros, ProblemDetail e falhas de comunicação. | Fetch simulado. |

Para repetir o teste de precedência, execute também com um destino fictício. O bean H2 do perfil `test` cria um banco novo por contexto. Ele também atende ao navegador com as dependências de teste.

```sh
(cd todolist-backend && SPRING_DATASOURCE_URL=jdbc:mysql://127.0.0.1:1/unused SPRING_DATASOURCE_DRIVER_CLASS_NAME=com.mysql.cj.jdbc.Driver ./mvnw clean test)
```

Para verificar o padrão, execute o Maven sem `TODO_TIME_ZONE` ou propriedades externas que substituam `todo.time-zone`. Os testes verificam o SQL `DATE` opcional no H2, a configuração padrão e personalizada e a falha de inicialização para fuso inválido ou vazio. Instantes fixos testam a mesma data em fusos diferentes e a mudança na virada da meia-noite. A suíte JavaScript verifica a mesma formatação civil em fusos opostos.

## Chrome e ambientes descartáveis

Instale o Playwright Core fora do projeto. Execute os comandos na mesma sessão. Ajuste `CHROME` para o executável local, se necessário.

```sh
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" --no-audit --no-fund playwright-core@1.66.1
export NODE_PATH="$tools_dir/node_modules"
export CHROME=/usr/bin/google-chrome
node tests/frontend/browser.cjs
node tests/regression/compose.cjs
```

Os dois comandos criam e excluem tarefas. Cada um determina os próprios destinos e restringe as requisições da página ao servidor estático e às rotas de tarefas da API de teste. Execute cada comando até a saída do processo. Uma falha retorna código diferente de zero.

### Navegador com H2

O [teste de navegador](../tests/frontend/browser.cjs) inicia um servidor estático em loopback e o Maven Wrapper com `spring-boot:test-run`. As portas são dinâmicas. O processo deve anunciar o perfil `test`, a URL H2 em memória e o caminho aleatório da execução. O servidor entrega a URL dessa API como texto. O teste encerra o servidor e o grupo de processos criado para o backend.

A criação, consulta, edição, mudança de estado, recarga e exclusão usam a API real. O Playwright simula a falha inicial, bloqueios de resposta, falhas HTTP e de rede e uma resposta 200 incompatível. Nos cenários de resposta perdida, ele encaminha o POST ou PATCH ao servidor e descarta a resposta. A suíte conta as escritas e confirma o resultado por GET. Na edição, também verifica rascunho preservado com a lista reconciliada, foco, cancelamento, erros por campo, 404 após exclusão real, bloqueio de solicitações simultâneas, troca com e sem escrita, recuperação após troca rejeitada e operações independentes durante a edição. Também testa a visibilidade dos botões com mouse, teclado e toque emulado, texto com marcação, lista e rascunho preservados, liberação dos controles e ausência de PUT na interface.

Os testes de vencimento usam datas claramente passadas ou futuras. Exercitam entrada incompleta no seletor nativo, erros de campo, respostas incompatíveis, troca de editor com e sem escrita, preservação durante ações independentes e reconciliação após perda de resposta. O cenário usa teclado, toque emulado e viewport de 375 px.

### Docker Compose com MySQL

O [teste integrado](../tests/regression/compose.cjs) requer um daemon Docker local acessível e Compose com suporte a `!override` e `up --wait` (versão usada na validação, 5.8.1). Reserve espaço para construir as imagens e baixar dependências. O teste usa as imagens-base do projeto e pode reutilizar o cache de build.

Em Linux, a suíte aceita Docker Engine local por `/var/run/docker.sock` ou `/run/docker.sock`. Também aceita Docker rootless em `/run/user/<UID>/docker.sock` do usuário atual, desde que o daemon publique as portas no mesmo loopback do navegador. A suíte consulta os metadados do cliente, verifica o caminho real e o tipo do socket e fixa o endpoint com `--host` em todos os comandos operacionais, inclusive na limpeza. O build usa o builder padrão do endpoint fixado. A seleção ativa do usuário é preservada. Endpoints SSH, TCP, caminhos personalizados e sockets de Docker Desktop ficam fora do suporte. Os caminhos aceitos devem pertencer ao daemon local, sem encaminhamento para outro host.

1. O script ignora o arquivo de ambiente local, gera senhas em memória e usa um projeto aleatório. O override troca os três nomes de contêineres, limita frontend e API a portas dinâmicas de loopback e remove a publicação do MySQL. O script valida o modelo efetivo, registra o inventário inicial e confere que os nomes estão livres.
2. Somente o MySQL inicia para receber o [esquema do CP03](#evolução-do-esquema-do-cp03). Ao subir os outros serviços, a suíte confere identidade dos contêineres, imagens, rede, volume, portas e concessões da conta da aplicação. Aguarda uma lista da API com prazo limitado.
3. O Chrome carrega a configuração e os módulos do Nginx. A sondagem HTTP exige `dates.js` com status 200 e tipo JavaScript. O navegador exige carregamento de `api.js`, `script.js` e `dates.js` sem erros e realiza operações pela API. Sondagens preservam a cobertura de CORS e dos caminhos privados que devolvem 404.
4. Os cenários de edição do CP03 preservam ordem, conclusão, reabertura, troca de editor, operação independente e ausência de PUT. A suíte acrescenta datas ausentes, passadas e futuras, edição nos dois estados, remoção de data, comparação com o GET, troca com e sem alterações e preservação de data confirmada enquanto existe um rascunho.
5. Os cinco endpoints verificam as respostas com `dueDate` e `overdue`. A edição percorre `null`, `1000-01-01`, `1582-10-10`, `1904-02-29` e `9999-12-31`, com nova consulta HTTP e leitura direta do valor no MySQL. Criação e edição testam tipos JSON, formato, calendário, faixa e campos protegidos. Uma consulta após cada rejeição compara todos os atributos persistidos.
6. O script recria os três contêineres e muda a porta pública da API. Confere as imagens, a identidade do volume, os IDs, os demais atributos e as datas antes de abrir e recarregar a página pelo Nginx. `overdue` é conferido a cada resposta com o dia de referência e na renderização, sem entrar na comparação de dados persistidos. A exclusão pelo Chrome encerra a fase com o banco vazio.
7. A primeira subida usa o fuso padrão `America/Maceio`. A recriação passa `Pacific/Kiritimati` apenas ao backend e confere a variável no contêiner. As sondas usam datas próximas do dia de referência. Cada requisição considera os dias amostrados antes e depois da resposta e exige coerência na lista inteira. Em horários em que os fusos têm a mesma data, os testes Java com Clock fixo distinguem seu efeito.
8. A limpeza em `finally` confere os rótulos dos recursos encontrados no projeto, remove os contêineres, a rede, o volume e as imagens locais do projeto e verifica a ausência dos nomes. O inventário anterior é comparado por identidade e estado dos contêineres, identidade de redes e imagens e nome e driver dos volumes. O resultado imprime apenas contagens. Se o processo sofrer encerramento forçado ou o daemon ficar indisponível, confira localmente o nome aleatório, os rótulos e os recursos antes de qualquer remoção manual.

### Evolução do esquema do CP03

O [DDL da fixture](../tests/regression/cp03-schema.sql) vem do commit `a125c48ecf61b36a3e4d81928de5b27f3464f98e`. O backend histórico foi extraído com `git archive` para um diretório temporário e executado em modo não web com o perfil `test`, usando H2 como datasource para exportação e `org.hibernate.dialect.MySQLDialect` para gerar o script sem aplicar DDL. A exportação coincidiu com a fixture. Para repetir a conferência, use um diretório temporário e um destino de script ainda inexistente.

```sh
legacy_dir=$(mktemp -d)
git archive a125c48ecf61b36a3e4d81928de5b27f3464f98e todolist-backend | tar -x -C "$legacy_dir"
(
  cd "$legacy_dir/todolist-backend"
  ./mvnw spring-boot:test-run -Dspring-boot.run.profiles=test \
    "-Dspring-boot.run.arguments=--spring.main.web-application-type=none --spring.jpa.database-platform=org.hibernate.dialect.MySQLDialect --spring.jpa.properties.hibernate.dialect.storage_engine=innodb --spring.jpa.properties.jakarta.persistence.schema-generation.database.action=none --spring.jpa.properties.jakarta.persistence.schema-generation.scripts.action=create --spring.jpa.properties.jakarta.persistence.schema-generation.scripts.create-target=$legacy_dir/schema.sql"
)
sed '/^--/d' tests/regression/cp03-schema.sql | diff - "$legacy_dir/schema.sql"
```

A suíte instala a fixture no MySQL descartável com a conta da aplicação. Antes de iniciar o backend, verifica metadados da tabela e lê três registros com IDs definidos, estados pendente e concluído e descrições nula, vazia e preenchida. O backend atual usa `ddl-auto=update` sobre o mesmo banco e volume. A verificação exige que a única coluna acrescentada seja `due_date`, SQL `DATE` com `NULL` permitido. Compara todos os registros por SQL e pela API, edita tarefas anteriores, gera um novo ID e confirma as datas após a recriação.

O cenário representa a tabela produzida pelo mapeamento histórico. Ele exercita uma evolução aditiva com dados sintéticos e a conta criada pelo Compose descartável. Volumes herdados com concessões diferentes, recuperação de backup e outras mudanças de esquema exigem validação própria. A estratégia formal de migração permanece no CP06.

## Resultado do CP04.3

| Validação | Resultado desta execução |
| --- | --- |
| Java padrão e com configuração JDBC conflitante | 158 passaram em cada modo. O carregamento explícito do agente Mockito no JVM de testes contornou a restrição de autoanexação do ambiente. |
| JavaScript padrão, `Pacific/Honolulu` e `Pacific/Kiritimati` | 55 passaram em cada modo com `--experimental-test-isolation=none`. O executor padrão reportou apenas o arquivo da suíte como um caso neste ambiente. |
| Chrome com H2 | Passou na retomada de 31/12/2026. |
| Chrome com MySQL e Nginx, evolução, datas SQL, recriação e limpeza | Passaram na retomada de 31/12/2026, incluindo os dois fusos e a comparação do inventário após a limpeza. |
| Origem do esquema | DDL do commit CP03 exportado e conferido byte a byte, excluído o comentário de origem da fixture. |

### Validação complementar do CP04.3

Na sessão anterior, a abertura da porta em loopback e a consulta ao Docker foram bloqueadas. Na retomada, a execução partiu da raiz do repositório, com acesso direto ao loopback e ao Docker Engine local 29.10.2 pelo socket `/run/docker.sock`. As duas regressões usaram Node.js 22.23.3, Playwright Core 1.66.1 e Chrome 159.0.8154.112. As suítes unitárias já aprovadas ficaram fora desta rodada.

O comando `node tests/frontend/browser.cjs` passou com H2 e a API de teste. Exercitou criação, edição, conclusão, reabertura, recarga, exclusão, vencimentos e recuperação após falhas, incluindo escritas efetivadas com resposta perdida.

O primeiro `node tests/regression/compose.cjs` terminou antes de provisionar recursos. A consulta `docker volume ls` rejeitou a opção `--no-trunc`. A remoção dessa opção apenas para volumes preservou a comparação por nome e driver e permitiu executar a suíte completa com Compose 5.8.1.

A nova execução confirmou `due_date` como a única coluna adicionada, SQL `DATE` opcional. Preservou os registros sintéticos com IDs 41, 73 e 105 no mesmo volume e criou o ID 106. Passaram as comparações de datas históricas e de limite por API e SQL, os fluxos de edição do CP03 e de vencimentos, as verificações de privilégios e CORS, e o carregamento de `dates.js` pelo Nginx. As sondas verificaram `America/Maceio` e `Pacific/Kiritimati` antes e depois da recriação. A API mudou de porta, os 10 registros foram preservados e as exclusões deixaram o banco de teste vazio.

A limpeza removeu os recursos do projeto descartável e conferiu o inventário anterior de 3 contêineres, 7 redes, 7 volumes e 19 entradas de imagens. As duas regressões terminaram com código zero. A validação cobre dados sintéticos e o Chrome local. Os limites do cenário de esquema e a validação futura em produção seguem registrados na matriz.

## Matriz de rastreabilidade

Os identificadores correspondem aos [requisitos](requirements.md). As evidências registram comportamentos exercitados ou inspecionados. A contagem de casos não mede percentual de cobertura.

| ID | Situação e componente | Evidência | Limite ou pendência |
| --- | --- | --- | --- |
| RF-01, RN-02 | Criação disponível no formulário e no service | Chrome com H2, JPA e MockMvc confirmam criação, ID gerado e estado pendente | Uma resposta perdida exige conferência por GET |
| RF-02 | Listagem disponível no cliente e repositório | JPA verifica a ordenação. A ordem integrada passou no Chrome com MySQL | Collation pode variar por banco |
| RF-03, RN-13 | Exclusão e exigência de tarefa existente no service | Integração transacional e testes unitários verificam ambos os estados, ausência e interrupção sem inserção | Exclusão repetida retorna 404 |
| RF-04, RF-05, RN-07 | Conclusão e reabertura pelo PATCH de estado | Chrome, Mockito e integração verificam transições, repetição e preservação dos atributos | Concorrência entre clientes em aberto |
| RF-06, RN-04 | Prioridade P1 a P3 no formulário e DTOs | MockMvc verifica faixa e tipos, Chrome verifica seleção e ordem | Validação de entrada na fronteira HTTP |
| RF-07, RN-08, RN-09 | Edição inline via PATCH | MockMvc e service passaram para o contrato de edição. As suítes no Chrome confirmaram estados, rascunho e persistência com H2 e MySQL. | Uma requisição por vez na página |
| RN-01, RN-03 | Nome e descrição validados pelos DTOs e formulário | MockMvc cobre limites, ausência, null e vazio conforme o campo. Chrome cobre validação local | Nome em campo de uma linha |
| RF-08, RN-05, RN-06 | Vencimento opcional e datas passadas no formulário e na API | Java e JavaScript passaram para intervalo, calendário, payload, datas opcionais e persistência em H2. Chrome e MySQL confirmaram formulário, datas SQL e evolução do esquema | Evolução aditiva exercitada com a fixture do CP03 |
| RF-09, RN-10, RN-11, RN-12 | Atraso derivado de data, estado e Clock | Java passou para data de hoje, tarefa pendente vencida, concluída e sem vencimento, fusos distintos e meia-noite. JavaScript passou para leitura do indicador da API. A renderização e os fusos padrão e personalizado passaram no Compose | As sondas integradas usam a data da execução |
| RF-10 | Planejado | Roadmap | CP05 |
| RNF-01, RNF-02 | Hospedagem planejada | Roadmap | CP07, custos a avaliar |
| RNF-03 | Parcial, DTOs, Compose e Nginx | MockMvc, distribuição de variáveis, privilégios e sondagens HTTP | Rotação e revisão de segurança |
| RNF-04 | Em aplicação | Inspeção da [arquitetura](architecture.md) e separação dos módulos | Avaliação qualitativa |
| RNF-05 | Em aplicação | Suítes descritas acima | Cobertura limitada aos cenários executados |
| RNF-06 | Execução local disponível | Build e recriação no Compose | Depende do daemon e imagens |
| RNF-07 | Planejado | Roadmap | CP08, medir no ambiente hospedado |
| RNF-08 | Parcial, HTML e CSS | Chrome com teclado e toque emulado em 375 px | Tecnologias assistivas e dispositivos físicos |
| RNF-09 | Planejado em produção | O CP04.3 verificou a persistência local de 10 registros e seus vencimentos após a recriação com MySQL | Validar em produção no CP06 e CP07 |
