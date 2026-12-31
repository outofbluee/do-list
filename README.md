# DO List

Aplicação de gerenciamento de tarefas para uso pessoal e portfólio profissional. A interface permite criar, listar, editar, concluir, reabrir e excluir tarefas. O vencimento é opcional na criação. Para alterar nome, descrição, prioridade ou vencimento, use o lápis e escolha Save ou Cancel. A lista mostra as datas cadastradas e indica tarefas atrasadas com Overdue.

## Motivação

Com o objetivo de adquirir experiência prática e aplicar meus conhecimentos em programação, surgiu a ideia de desenvolver minhas próprias ferramentas para auxiliar nas atividades do dia a dia.

O DO List nasceu dessa iniciativa. Como já utilizava outras aplicações para organizar minhas tarefas, decidi desenvolver minha própria lista de tarefas, construindo uma ferramenta que atendesse às minhas necessidades e que eu pudesse utilizar diariamente.

Além de ser uma ferramenta de uso pessoal, o projeto funciona como um ambiente de aprendizado contínuo, no qual posso explorar tecnologias, aplicar boas práticas de engenharia de software e evoluir minhas habilidades como desenvolvedor.

## Stack

* Spring Boot
* MySQL
* HTML/CSS/JavaScript
* Docker
* Docker Compose

## Pré-requisitos

Antes de começar, certifique-se de ter instalado:

* Docker
* Docker Compose

Verifique a instalação:

```bash
docker --version
docker compose version
```

## Clonando o projeto

```bash
git clone https://github.com/outofbluee/do-list.git
cd do-list
```

## Executando a aplicação

Para atualizar um ambiente existente após a aprovação do CP04, siga o [procedimento de atualização com preservação do volume](docs/configuration.md#atualização-do-ambiente-pessoal-após-aprovação-do-cp04).

Para um ambiente novo, copie `.env.example` para `.env` e preencha as duas senhas obrigatórias. Se já houver um volume MySQL, siga primeiro as instruções para [volumes existentes](docs/configuration.md#mysql-e-volumes).

Na raiz do projeto, valide e inicie os serviços.

```bash
docker compose config --quiet
docker compose up --build
```

O Docker irá criar automaticamente:

* Banco de dados MySQL
* Backend Spring Boot
* Frontend

## Acessando a aplicação

Esta versão funciona sem autenticação e foi configurada para uso local. A lista atualiza o indicador Overdue quando recebe uma nova resposta da API.

| Serviço | Endereço no host | Porta interna do contêiner |
| --- | --- | --- |
| Frontend | `http://localhost:3000` | `80` |
| API do backend | `http://localhost:8090/todos` | `8080` |

## Parando a aplicação

```bash
docker compose down
```

O volume do MySQL permanece após esse comando. Consulte a [configuração de volumes](docs/configuration.md#mysql-e-volumes) para uma reinicialização deliberada.

## Estrutura do projeto

```text
.
├── docker-compose.yml
├── docs/
├── todolist-backend/
├── todolist-frontend/
└── README.md
```

## Documentação técnica

- [Requisitos](docs/requirements.md)
- [Arquitetura](docs/architecture.md)
- [Configuração de ambiente](docs/configuration.md)
- [Erros da API](docs/api-errors.md)
- [Estratégia de testes e regressão integrada](docs/testing.md)
- [Testes do frontend](tests/frontend/README.md)
- [Máquinas de estados](docs/state-machine.md)
- [Roadmap](docs/roadmap.md)
- [Processo de desenvolvimento](docs/development-workflow.md)
- [ADR 0001 — Modelo de conclusão de tarefas](docs/adr/0001-task-state-model.md)
- [ADR 0002 — Vencimento como data civil](docs/adr/0002-due-date-and-reference-time-zone.md)
