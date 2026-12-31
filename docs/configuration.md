# Configuração do DO List

## Variáveis

| Variável | Consumidor | Padrão ou requisito |
| --- | --- | --- |
| `MYSQL_DATABASE` | Compose e MySQL | `todolist`. O Compose inclui o nome na URL JDBC. |
| `MYSQL_USER` | Compose e MySQL | `todolist_app`. Use uma conta exclusiva da aplicação. O Compose passa o mesmo nome ao backend. |
| `MYSQL_PASSWORD` | Compose e MySQL | Obrigatória e não vazia. O Compose repassa a senha da aplicação ao backend. |
| `MYSQL_ROOT_PASSWORD` | Compose e MySQL | Obrigatória e não vazia. A senha administrativa fica no serviço MySQL. |
| `MYSQL_PORT` | Compose | `3307` no host. Os contêineres se comunicam pela porta interna `3306`. |
| `BACKEND_PORT` | Compose | `8090` no host e `8080` no contêiner. |
| `FRONTEND_PORT` | Compose | `3000` no host e `80` no contêiner. |
| `SPRING_DATASOURCE_URL` | Spring Boot | No Compose, `jdbc:mysql://mysql:3306/<MYSQL_DATABASE>`. Na execução direta, forneça a URL JDBC. |
| `SPRING_DATASOURCE_USERNAME` | Spring Boot | Derivada de `MYSQL_USER` no Compose. Na execução direta, forneça o usuário da aplicação. |
| `SPRING_DATASOURCE_PASSWORD` | Spring Boot | Derivada de `MYSQL_PASSWORD` no Compose. Na execução direta, forneça a senha da aplicação. |
| `PUBLIC_API_URL` | Compose e Nginx | `http://localhost:<BACKEND_PORT>` no Compose. O arquivo estático inicial usa `http://localhost:8090`. |
| `TODO_CORS_ALLOWED_ORIGINS` | Spring Boot | Se ausente, `http://localhost:3000`, `http://127.0.0.1:3000` e `http://127.0.0.1:5500`. |
| `TODO_TIME_ZONE` | Spring Boot | Fuso de referência do vencimento, com padrão `America/Maceio`. O Compose repassa o valor quando definido. |
| `SERVER_PORT` | Spring Boot direto | Opcional. A porta padrão do Spring fora do Compose é `8080`. |

## Execução local com Docker Compose

Para um ambiente novo, copie `.env.example` para `.env` caso ainda não exista. Defina duas senhas fortes e distintas. Prefira senhas aleatórias longas com letras, números, hífen e sublinhado para compatibilidade com o arquivo do Compose e a inicialização da imagem MySQL. Mantenha o arquivo privado. O shell tem precedência sobre o arquivo para interpolação. Use `--env-file` para indicar um arquivo alternativo. A validação em modo silencioso evita exibir os valores interpolados. [Interpolação no Docker Compose](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)

```sh
docker compose config --quiet
docker compose up --build
```

Abra `http://localhost:3000`. Se mudar a porta do frontend ou acessar por outro hostname, inclua a origem desejada em `TODO_CORS_ALLOWED_ORIGINS`. A URL pública deve ser alcançável pelo navegador. O hostname `mysql` do datasource pertence à rede interna do Compose.

O Compose entrega apenas as variáveis usadas em cada serviço. O healthcheck executa `SELECT 1` com o usuário da aplicação no banco configurado via TCP e habilita a inicialização do backend após o sucesso. `$$` preserva as referências para expansão pelo shell do contêiner.

## MySQL e volumes

- **Volume novo.** Na primeira inicialização com diretório de dados vazio, a imagem oficial cria o banco e a conta indicados por `MYSQL_DATABASE`, `MYSQL_USER` e `MYSQL_PASSWORD`, além da conta administrativa configurada separadamente. O Compose configura acesso administrativo local ao contêiner para novos volumes. O script de inicialização reduz a concessão padrão da conta da aplicação a `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `ALTER` e `INDEX` no banco do DO List, incluindo as operações usadas por `ddl-auto=update`. [Imagem oficial do MySQL](https://hub.docker.com/_/mysql/)
- **Volume existente.** Confirme o nome do banco persistido e faça um backup antes de alterar contas. A inicialização da imagem e o script de privilégios só são executados em um volume vazio. O proprietário deve verificar se a conta da aplicação já existe ou provisioná-la via sessão administrativa, com os mesmos privilégios acima, limitados ao banco do DO List. Configure o Compose com a conta e a senha efetivas. A rotação da conta administrativa e a revisão de concessões antigas, inclusive eventual acesso remoto, também exigem ação administrativa. O volume `mysql_data` permanece disponível entre recriações.
- **Reinicialização deliberada.** Somente com autorização do proprietário, confirme o projeto e o volume de destino e faça backup do que deve ser preservado. `docker compose down -v` apaga os dados do volume associado ao projeto. Na próxima subida, a imagem inicializará o banco a partir da configuração atual.

## Atualização do ambiente pessoal após aprovação do CP04

1. Abra a raiz usada para iniciar o ambiente pessoal. Confirme o contexto com `docker context show` e identifique o projeto com `docker compose ls`. Use a mesma seleção de arquivos, projeto e arquivo de ambiente da execução original.
2. Valide a configuração com `docker compose -p <projeto> config --quiet` e confira os serviços com `docker compose -p <projeto> ps -a`. Identifique o contêiner MySQL com `docker compose -p <projeto> ps -a -q mysql`. Confira em `docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/mysql"}}{{.Name}}{{end}}{{end}}' <contêiner>` o volume associado ao diretório de dados.
3. Antes da mudança de esquema, recomenda-se gerar um backup consistente do banco, guardar a cópia em local protegido e verificar a restauração em um ambiente separado. Use a conta e o procedimento de backup já adotados pelo proprietário.
4. Com o projeto e o volume confirmados, execute `docker compose -p <projeto> up -d --build backend frontend` para aplicar o backend e os arquivos estáticos atualizados. Preserve o volume identificado durante toda a operação. O backend usa os privilégios da conta da aplicação para adicionar a coluna `due_date`.
5. Confira `docker compose -p <projeto> ps`, revise localmente os logs de inicialização com `docker compose -p <projeto> logs --tail=100 backend frontend` e verifique o mesmo volume montado no MySQL. Abra o frontend e confira a lista anterior, uma tarefa com vencimento e a resposta da API após recarregar.

A [regressão de esquema](testing.md#evolução-do-esquema-do-cp03) usa uma tabela e dados descartáveis para verificar a alteração aditiva. Histórico de mudanças, mudanças destrutivas e restauração do banco pessoal exigem procedimento próprio.

## Backend fora do Compose

Com Java 21, forneça ao processo Spring as três variáveis `SPRING_DATASOURCE_*` da tabela, usando as credenciais da aplicação. Com o MySQL local publicado na porta padrão do Compose, a URL é `jdbc:mysql://127.0.0.1:3307/todolist`. Configure `SERVER_PORT=8090` se quiser usar o endereço público padrão do frontend.

```sh
cd todolist-backend
SERVER_PORT=8090 ./mvnw spring-boot:run
```

O Spring Boot lê as variáveis do ambiente do processo. O arquivo `.env` do Compose precisa ser carregado à parte caso seja usado como origem para essa execução. O tipo de driver é inferido da URL JDBC e a configuração normal usa `spring.jpa.hibernate.ddl-auto=update`. A estratégia de migração de esquema será definida no CP06. [Configuração externa do Spring Boot](https://docs.spring.io/spring-boot/reference/features/external-config.html)

## URL pública do frontend

Defina `PUBLIC_API_URL` com a base HTTP ou HTTPS da API, sem o sufixo `/todos`. Pode incluir uma porta e um prefixo de caminho. Use uma URL sem credenciais, query ou fragmento. O módulo de configuração valida a URL e remove as barras finais antes de anexar `/todos`.

No contêiner, o entrypoint oficial do Nginx executa um script que grava somente essa variável em `api-url.txt`, como texto. Após editar o ambiente, execute `docker compose up -d --force-recreate --no-deps frontend` e recarregue a página. A configuração é buscada sem cache e permanece em memória após a primeira leitura bem-sucedida da página. Uma configuração vazia, inválida ou indisponível impede chamadas da API e gera uma mensagem na interface. Para servir os arquivos por outro servidor HTTP, edite o arquivo público `api-url.txt` servido por ele. [Imagem oficial do Nginx](https://hub.docker.com/_/nginx/)

## CORS

Para autorizar outras origens, forneça a lista completa separada por vírgulas. A origem consiste em esquema HTTP ou HTTPS, host e porta opcional, sem caminho ou barra final. Uma configuração explicitamente vazia desativa o acesso entre origens. Uma lista inválida impede a inicialização. A configuração se aplica a `/todos` e suas subrotas, com GET, HEAD, POST, PATCH e DELETE, sem origens wildcard nem cabeçalho de autorização de credenciais CORS.

## Fuso de referência

Configure `todo.time-zone` no Spring Boot ou `TODO_TIME_ZONE` no ambiente. O valor é interpretado por `ZoneId`. Um valor inválido ou explicitamente vazio impede a inicialização. O padrão `America/Maceio` vale quando a configuração está ausente, independentemente do fuso da JVM ou do sistema operacional. O `Clock` do Spring usa esse fuso para determinar o dia de referência dos vencimentos.

## Testes e limites

- Execute `./mvnw clean test` em `todolist-backend/` e `node --test tests/frontend/api.test.mjs` na raiz. Consulte também o [procedimento de navegador](../tests/frontend/README.md).
- O perfil `test` usa um datasource H2 exclusivo de cada contexto, definido no código de teste e indisponível no JAR de produção. As propriedades externas `SPRING_DATASOURCE_*` não configuram esse datasource, inclusive na execução de navegador com `spring-boot:test-run`.
- Use a [regressão integrada](testing.md#docker-compose-com-mysql) para validar os três serviços com configuração, nomes, portas e volume exclusivos de teste.
- Credenciais presentes em commits anteriores devem ser consideradas expostas. Substitua-as nas contas que ainda as utilizam e evite reutilizá-las. Arquivos `.env` e variáveis de ambiente atendem à execução local. A gestão de segredos e o acesso autenticado em produção seguem nos checkpoints correspondentes.
