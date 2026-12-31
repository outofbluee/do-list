# Testes do frontend

Execute a partir da raiz do repositório. Os arquivos de teste ficam fora da pasta publicada pelo Nginx.

## Cliente HTTP

Com Node.js 22.23.3, a detecção de módulos ES permite importar `api.js` diretamente. A suíte usa `node:test`, `node:assert` e um `fetch` simulado. Dispensa servidor e pacotes adicionais. A suíte lê o arquivo público padrão e simula respostas de configuração para os endereços personalizados e inválidos.

```sh
node --test tests/frontend/api.test.mjs
```

## Navegador

Prepare o Chrome e o Playwright Core conforme o [guia de regressão](../../docs/testing.md#chrome-e-ambientes-descartáveis). Com as variáveis indicadas no guia, execute na raiz do projeto.

```sh
node tests/frontend/browser.cjs
```

O teste inicia e encerra o próprio servidor estático e a API em H2. A integração de vencimento cobre datas opcionais, indicação de atraso conforme a API e preservação do rascunho de data durante falhas e ações independentes. Os cenários de edição incluem teclado e toque emulado, cancelamento, validação, rascunho preservado, resposta perdida após gravação e tarefa removida durante a sessão. A [regressão com MySQL](../../docs/testing.md#docker-compose-com-mysql) exercita também o arquivo público servido pelo Nginx após recriação dos contêineres.
