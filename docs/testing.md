# Regressão do DO List

Execute os comandos na raiz do repositório. Para reproduzir o ambiente usado no CP02.7, use Linux, Java 21, Node.js 22.23.3 e Chrome. O Maven Wrapper e o npm podem precisar de rede no primeiro uso. Os testes locais dispensam o arquivo `.env`.

## Suítes locais

```sh
(cd todolist-backend && ./mvnw clean test)
node --test tests/frontend/api.test.mjs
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

A suíte do CP04.1 verifica o vencimento opcional no SQL `DATE` do H2, o cálculo de atraso com clocks controlados e a configuração do fuso, inclusive erro de inicialização. A evolução do esquema MySQL e a regressão integrada de navegador com MySQL ficam no CP04.3.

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

1. O script ignora o arquivo de ambiente local, gera senhas em memória e usa um nome aleatório de projeto. Um override em memória troca os três nomes de contêineres, limita frontend e API ao loopback e remove a publicação do MySQL. Verifica o modelo efetivo antes de subir e confere que os nomes estão livres.
2. O Compose aguarda o healthcheck autenticado. O teste confere os rótulos, a rede, o volume montado, as portas, as concessões da conta da aplicação e a presença de sessão no banco. Aguarda uma lista da API com prazo limitado.
3. O Chrome carrega a configuração real do Nginx. Cria três tarefas, verifica os três critérios de ordenação, conclui e reabre. A edição visual altera nome, descrição e prioridade nos dois estados e verifica ordem, campos persistidos e recarga. A suíte troca de editor após uma gravação e conclui outra tarefa antes de salvar explicitamente o rascunho atual. O cliente REST também edita nos dois estados, verifica campos protegidos e provoca 400, 404 e 405. A suíte verifica CORS e consulta caminhos privados que devem devolver 404.
4. O script recria os três contêineres com outra porta pública da API. Compara as imagens, o volume e os registros completos, inclusive IDs. Uma nova página usa o novo endereço e exclui tarefas nos dois estados.
5. A limpeza em `finally` usa o projeto descartável, incluindo o volume e as imagens locais do projeto. O script verifica a ausência dos nomes após a limpeza. Se o processo sofrer encerramento forçado ou o daemon ficar indisponível, confira os recursos pelo nome aleatório impresso e pelos rótulos do Compose antes de qualquer remoção manual.

A execução local verifica recriação sobre um volume criado pela própria suíte. Volumes herdados, recuperação de backup, navegadores adicionais, dispositivos físicos e infraestrutura de produção exigem validações próprias.

## Matriz de rastreabilidade

Os identificadores correspondem aos [requisitos](requirements.md). As evidências registram comportamentos exercitados ou inspecionados. A contagem de casos não mede percentual de cobertura.

| ID | Situação e componente | Evidência | Limite ou pendência |
| --- | --- | --- | --- |
| RF-01, RN-02 | Criação disponível no formulário e no service | Chrome com H2, JPA e MockMvc confirmam criação, ID gerado e estado pendente | Uma resposta perdida exige conferência por GET |
| RF-02 | Listagem disponível no cliente e repositório | Chrome e MySQL verificam ordem por done, priority e name | Collation pode variar por banco |
| RF-03, RN-13 | Exclusão e exigência de tarefa existente no service | Integração transacional e testes unitários verificam ambos os estados, ausência e interrupção sem inserção | Exclusão repetida retorna 404 |
| RF-04, RF-05, RN-07 | Conclusão e reabertura pelo PATCH de estado | Chrome, Mockito e integração verificam transições, repetição e preservação dos atributos | Concorrência entre clientes em aberto |
| RF-06, RN-04 | Prioridade P1 a P3 no formulário e DTOs | MockMvc verifica faixa e tipos, Chrome verifica seleção e ordem | Validação de entrada na fronteira HTTP |
| RF-07, RN-08, RN-09 | Edição inline via PATCH | Chrome com H2 valida os estados e o rascunho. Chrome com MySQL verifica os atributos, `done`, ordenação e persistência após recarga e recriação. | Uma requisição por vez na página |
| RN-01, RN-03 | Nome e descrição validados pelos DTOs e formulário | MockMvc cobre limites, ausência, null e vazio conforme o campo. Chrome cobre validação local | Nome em campo de uma linha |
| RF-08, RF-09, RN-05, RN-06, RN-10 a RN-12 | Vencimento nos formulários e atraso indicado na lista | JavaScript cobre calendário, payload e respostas. Chrome com H2 cobre formulários, rascunho e persistência após recarga. MockMvc e Clock fixo cobrem o contrato e a virada de dia. | Regressão MySQL e evolução do esquema no CP04.3. |
| RF-10 | Planejado | Roadmap | CP05 |
| RNF-01, RNF-02 | Hospedagem planejada | Roadmap | CP07, custos a avaliar |
| RNF-03 | Parcial, DTOs, Compose e Nginx | MockMvc, distribuição de variáveis, privilégios e sondagens HTTP | Rotação e revisão de segurança |
| RNF-04 | Em aplicação | Inspeção da [arquitetura](architecture.md) e separação dos módulos | Avaliação qualitativa |
| RNF-05 | Em aplicação | Suítes descritas acima | Cobertura limitada aos cenários executados |
| RNF-06 | Execução local disponível | Build e recriação no Compose | Depende do daemon e imagens |
| RNF-07 | Planejado | Roadmap | CP08, medir no ambiente hospedado |
| RNF-08 | Parcial, HTML e CSS | Chrome com teclado e toque emulado em 375 px | Tecnologias assistivas e dispositivos físicos |
| RNF-09 | Planejado em produção | Persistência local verificada com MySQL | Validar no ambiente de destino no CP06 e CP07 |
