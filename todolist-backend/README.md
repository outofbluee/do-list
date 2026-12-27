# DO List — Backend

O módulo backend expõe a API de tarefas em `/todos`, coordena as operações de criação, listagem, atualização e exclusão e persiste os dados no MySQL.

Consulte o [README principal](../README.md) para executar o projeto e a [documentação de arquitetura](../docs/architecture.md) para conhecer os endpoints e a infraestrutura.

## Testes do backend

Com Java 21, execute a suíte a partir da raiz do repositório.

```bash
cd todolist-backend
./mvnw clean test
```

O Maven Wrapper pode baixar o Maven e dependências na primeira execução. Os testes unitários do `TodoService` usam JUnit e Mockito. O teste de contexto e os testes de persistência ativam explicitamente o perfil `test` e usam o H2 em memória configurado em `src/test/resources/application-test.properties`. Cada contexto recebe um banco próprio. O Hibernate cria e remove o esquema com `create-drop`, e os testes de persistência revertem a transação ao fim de cada cenário.

A suíte roda sem Docker ou MySQL. O H2 verifica o mapeamento JPA e as operações cobertas, mas diferenças de dialeto SQL, tipos, collation e configuração do servidor exigem validação específica no MySQL quando relevantes.
