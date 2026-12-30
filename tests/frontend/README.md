# Testes do frontend

Execute a partir da raiz do repositório. Os arquivos de teste ficam fora da pasta publicada pelo Nginx.

## Cliente HTTP

Com Node.js 22.23.3, a detecção de módulos ES permite importar `api.js` diretamente. A suíte usa `node:test`, `node:assert` e um `fetch` simulado. Dispensa servidor e pacotes adicionais. A suíte lê o arquivo público padrão e simula respostas de configuração para os endereços personalizados e inválidos.

```sh
node --test tests/frontend/api.test.mjs
```

## Chrome com API real e H2

Use três terminais e portas livres. O teste cria e exclui tarefas. Use exclusivamente uma instância de teste vazia. No primeiro terminal, com Java 21, inicie a API com as dependências de teste.

```sh
cd todolist-backend
./mvnw spring-boot:test-run -Dspring-boot.run.profiles=test -Dspring-boot.run.arguments="--server.port=18090 --server.address=127.0.0.1"
```

Confira o perfil `test` e a URL iniciada por `jdbc:h2:mem:` no log antes de prosseguir. No segundo terminal, sirva os arquivos na origem já permitida pelo CORS.

```sh
python3 -m http.server 5500 --bind 127.0.0.1 --directory todolist-frontend
```

No terceiro terminal, use o Chrome instalado e o Playwright Core em uma pasta temporária. Ajuste `CHROME` se o executável estiver em outro caminho.

```sh
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" --no-audit --no-fund playwright-core@1.66.1
CHROME=/usr/bin/google-chrome NODE_PATH="$tools_dir/node_modules" node tests/frontend/browser.cjs
```

O teste serve uma configuração pública exclusiva para a página automatizada, apontando para `http://127.0.0.1:18090`. O navegador carrega essa configuração e chama a API diretamente. Verifica a lista vazia, criação, teclado, ordenação, PATCH nos dois sentidos, exclusão e recarga. Intercepta requisições específicas para verificar bloqueio, falhas de rede, erros HTTP e respostas incompatíveis. Simula a perda da resposta após uma gravação real e confirma por GET que houve uma única criação. Exercita toque em uma janela de 375 pixels de largura. Confere que marcação em nome e descrição aparece como texto. Os erros de recurso da API provocados pelos testes são esperados.

Encerre os servidores com Ctrl+C. Se o teste for interrompido, reinicie a API para obter um H2 vazio. A execução cobre o Chrome em modo headless com servidor estático local. Docker, Nginx, MySQL e dispositivos físicos ficam fora desse teste.
