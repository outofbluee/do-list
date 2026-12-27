# Erros HTTP da API DO List

As falhas cobertas pelo tratamento MVC usam `ProblemDetail` com `Content-Type: application/problem+json`. O contrato fornece um código estável para os clientes e mensagens em inglês para leitura humana. [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html) · [Suporte a Problem Details no Spring MVC](https://docs.spring.io/spring-framework/reference/7.0/web/webmvc/mvc-ann-rest-exceptions.html)

| Campo | Significado |
| --- | --- |
| `type` | URI do tipo de problema. Nos erros deste contrato, o valor é `about:blank`. |
| `title` | Frase em inglês correspondente ao status HTTP. |
| `status` | Código numérico, igual ao status da resposta HTTP. |
| `detail` | Mensagem pública e legível sobre a falha. |
| `instance` | Caminho da requisição sem query string ou parâmetros de caminho separados por ponto e vírgula. |
| `code` | Identificador estável do erro na aplicação. |
| `errors` | Lista de objetos com `field` e `message`, presente nas falhas de validação de DTO. Um campo pode aparecer mais de uma vez, e a ordem das violações é indefinida. |

## Códigos implementados

| Status HTTP | Código | Quando ocorre |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | O corpo foi lido, mas viola restrições do DTO. |
| 400 | `INVALID_REQUEST_BODY` | Corpo ausente, JSON malformado ou tipos JSON incompatíveis. Uma prioridade fracionária pertence a esta categoria. |
| 400 | `INVALID_PARAMETER` | A conversão de um parâmetro da requisição falhou, como em `DELETE /todos/abc`. |
| 404 | `RESOURCE_NOT_FOUND` | O MVC não encontrou a rota ou o recurso HTTP. |
| 405 | `METHOD_NOT_ALLOWED` | A rota não aceita o método informado. O cabeçalho `Allow` informa os métodos permitidos. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | O formato do corpo não é aceito. Os cabeçalhos pertinentes do Spring, como `Accept`, são preservados. |
| 500 | `INTERNAL_ERROR` | Uma exceção inesperada chegou ao tratamento residual do MVC. A resposta é genérica e o servidor registra a exceção em nível ERROR com stack trace. |

## Exemplos

Um `POST /todos` com o corpo `{"priority":2}` recebe HTTP 400.

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "One or more fields are invalid.",
  "instance": "/todos",
  "code": "VALIDATION_ERROR",
  "errors": [
    {"field": "name", "message": "Name must not be blank."}
  ]
}
```

Um `POST /todos` com prioridade `1.5` recebe HTTP 400.

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "The request body is missing or invalid.",
  "instance": "/todos",
  "code": "INVALID_REQUEST_BODY"
}
```

## Integração e limites

- Verifique primeiro o status HTTP e o `Content-Type`. As respostas HTTP 200 de tarefas continuam sendo listas JSON.
- Use `code` nas decisões do cliente. Exiba `detail` ou `errors[].message` como texto e associe as violações a seus campos por `errors[].field`.
- Preveja uma mensagem genérica no cliente quando o servidor ou um intermediário devolver um erro fora deste contrato.
- O tratamento se aplica aos erros especificados da camada MVC. Outros erros MVC, como HTTP 406, seguem o tratamento do Spring. Falhas de inicialização, de filtros e de respostas já enviadas ficam fora da garantia do contrato.
- `RESOURCE_NOT_FOUND` diz respeito ao roteamento HTTP. A verificação de existência de tarefas e o código de negócio `TODO_NOT_FOUND` estão previstos para o CP02.4.
