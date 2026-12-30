# DO List — Backend

O módulo backend expõe a API de tarefas em `/todos`, coordena as operações de criação, listagem, atualização e exclusão e persiste os dados no MySQL.

Consulte o [README principal](../README.md) para executar o projeto e a [documentação de arquitetura](../docs/architecture.md) para conhecer os endpoints e a infraestrutura.

## Configuração do backend

Para execução direta com Java 21, exporte `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` e `SPRING_DATASOURCE_PASSWORD` com a conta da aplicação e execute `./mvnw spring-boot:run`. O Compose fornece esses valores aos contêineres. Consulte as [variáveis e instruções para execução direta](../docs/configuration.md#backend-fora-do-compose).

## Testes do backend

Com Java 21, execute a suíte a partir da raiz do repositório.

```bash
cd todolist-backend
./mvnw clean test
```

O Maven Wrapper pode baixar o Maven e dependências na primeira execução. Os testes unitários do `TodoService` usam JUnit e Mockito. O teste de contexto e os testes de persistência ativam explicitamente o perfil `test` e usam o datasource H2 em memória de `H2TestDataSourceConfiguration`. Cada contexto recebe um banco próprio. O perfil usa uma configuração exclusiva do código de teste que ignora as propriedades externas de datasource. O Hibernate cria e remove o esquema com `create-drop`, e os testes JPA revertem a transação ao fim de cada cenário.

A suíte roda sem Docker ou MySQL. O H2 verifica o mapeamento JPA e as operações cobertas, mas diferenças de dialeto SQL, tipos, collation e configuração do servidor exigem validação específica no MySQL quando relevantes.
