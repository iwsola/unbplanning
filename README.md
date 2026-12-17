<div align="center">

<img src="site/img/unb.png" alt="UnB" height="72">

# Grade Horária UnB

**Monte a grade do semestre na UnB sem planilha e sem choque de horário.**

Escolha o curso e o currículo, veja as obrigatórias sugeridas para o seu semestre,<br>
compare as turmas ofertadas e salve quantos planos quiser.

![HTML](https://img.shields.io/badge/HTML-puro-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS-variáveis-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-sem%20framework-F7DF1E?logo=javascript&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-banco-003B57?logo=sqlite&logoColor=white)
![Vercel](https://img.shields.io/badge/deploy-Vercel-000000?logo=vercel&logoColor=white)

</div>

![Página inicial](docs/img/inicio.jpg)

## Sumário

- [O que o site faz](#o-que-o-site-faz)
- [Tech stack](#tech-stack)
- [Arquitetura](#arquitetura)
- [Como os dados chegam ao site](#como-os-dados-chegam-ao-site)
- [Rodando localmente](#rodando-localmente)
- [Atualizando os dados](#atualizando-os-dados)
- [Deploy](#deploy)
- [Fluxo de desenvolvimento](#fluxo-de-desenvolvimento)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Banco de dados](#banco-de-dados)
- [Status e próximos passos](#status-e-próximos-passos)

## O que o site faz

| | |
| --- | --- |
| **1. Escolha do curso** | Busca entre os 156 cursos de graduação, com todos os currículos (ativos e antigos) e o semestre que você vai cursar. |
| **2. Sugestão de obrigatórias** | Mostra as obrigatórias do semestre escolhido. Opcionalmente, também as de semestres anteriores. Dá para buscar e adicionar qualquer outra disciplina do currículo. |
| **3. Turmas e horários** | Cada disciplina lista as turmas da oferta, com horário, docente, local e vagas livres. Passe o mouse para ver a turma na grade antes de escolher. |
| **4. Choques de horário** | A grade semanal é montada ao lado, e os conflitos aparecem em vermelho tanto na grade quanto na turma. |
| **5. Grades salvas** | Salve com nome ("Plano A"), reabra, duplique para testar outra combinação, edite e exclua. |
| **6. Exportar PNG** | Gera uma imagem da grade com legenda (horário, local e docente), pronta para mandar no grupo. |
| **7. Modo escuro** | Segue o sistema ou a sua escolha. |

<table>
  <tr>
    <td><img src="docs/img/curso.png" alt="Escolha do curso"></td>
    <td><img src="docs/img/grade.png" alt="Montagem da grade"></td>
  </tr>
  <tr>
    <td><img src="docs/img/grade-escuro.png" alt="Modo escuro"></td>
    <td><img src="docs/img/exportado.png" alt="Grade exportada em PNG"></td>
  </tr>
</table>

## Tech stack

| Camada | Tecnologia | Por quê |
| --- | --- | --- |
| **Front-end** | HTML, CSS e JavaScript puros, sem framework e sem build | O site é só leitura de JSON e manipulação de DOM. Sem dependências, ele carrega rápido e roda em qualquer hospedagem estática. |
| **Estilo** | CSS com variáveis (`:root` e `[data-tema="escuro"]`) | Um único arquivo para os temas claro e escuro. |
| **Exportar PNG** | Canvas 2D nativo | Desenha a grade direto no canvas, sem `html2canvas` nem outra biblioteca. |
| **Persistência** | `localStorage` | As grades ficam no navegador do estudante: não precisa de conta nem de servidor. |
| **Coleta** | JavaScript rodando no navegador, em `coletor/coletor.js` | O firewall da UnB bloqueia acesso automatizado de servidores ao SIGAA. Por isso a coleta usa as mesmas páginas públicas que uma pessoa usaria. |
| **Extração e ETL** | Python 3.10+, BeautifulSoup e `sqlite3` | Importa o JSON coletado, normaliza os horários do SIGAA, corrige acentos e gera os JSON do site. |
| **Banco** | SQLite em `dados/grade.db` | É um arquivo só, versionado no repositório e fácil de consultar. |
| **Testes** | pytest | Cobre a importação, a exportação, os horários e a grafia. Os fluxos do site são conferidos no navegador antes de cada PR. |
| **Hospedagem** | Vercel, como site estático | Cada push no `main` publica, e cada PR ganha uma prévia. |

## Arquitetura

```mermaid
flowchart LR
    subgraph SIGAA["SIGAA (páginas públicas)"]
        A1[Cursos e currículos]
        A2[Turmas por departamento]
        A3[Detalhes do componente<br/>pré-requisitos]
    end

    subgraph Navegador["Navegador do mantenedor"]
        C[coletor/coletor.js]
    end

    subgraph Python["extrator/ (Python)"]
        I[Importador<br/>--json]
        DB[(dados/grade.db<br/>SQLite)]
        E[Exportador<br/>--site]
    end

    subgraph Site["site/ (estático, Vercel)"]
        J1[dados/indice.json]
        J2[dados/curriculo/&lt;id&gt;.json]
        J3[dados/turmas.json]
        UI[index → curso → grade]
    end

    A1 & A2 & A3 --> C -->|JSON| I --> DB --> E --> J1 & J2 & J3 --> UI
    UI -.->|grades salvas| LS[(localStorage)]
```

O site carrega `indice.json` (cursos e currículos), depois só o JSON do currículo escolhido, mais `turmas.json` uma única vez. Assim, mesmo com 617 currículos, cada visita baixa pouca coisa.

## Como os dados chegam ao site

1. **Coleta (navegador)**: o mantenedor abre a página pública do SIGAA, cola o `coletor/coletor.js` no console e roda a coleta. Ela faz uma requisição por vez, com 2,5 s de pausa, e no fim baixa um JSON.
2. **Importação (Python)**: `python -m extrator --json arquivo.json` grava no SQLite e atualiza sem duplicar. Também aceita o formato compacto `.json.gz`.
3. **Exportação (Python)**: `python -m extrator --site site/dados` gera os JSON do site. Nessa etapa:
   - os horários do SIGAA (ex.: `35T23`) viram aulas individuais (`3T2`, `3T3`, `5T2`, `5T3`), para checar choques;
   - os nomes das disciplinas ganham os acentos que o SIGAA tira (ex.: "ALGEBRA LINEAR" vira "Álgebra Linear"), em `extrator/grafia.py`;
   - o semestre de turmas mais recente do banco vira a oferta do site.
4. **Publicação**: commit de `site/dados` num PR. O merge no `main` publica na Vercel.

### Horários da UnB

Código SIGAA: dia (2 = seg … 7 = sáb) + turno (M/T/N) + aulas. Ex.: `24M12` = seg e qua, 08:00–09:50.

| M1 | M2 | M3 | M4 | M5 | T1 | T2 | T3 | T4 | T5 | T6 | N1 | N2 | N3 | N4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 08:00 | 08:55 | 10:00 | 10:55 | 12:00 | 12:55 | 14:00 | 14:55 | 16:00 | 16:55 | 18:00 | 19:00 | 19:50 | 20:50 | 21:40 |

A tabela fica em `AULAS`, em `site/app.js`.

## Rodando localmente

Você precisa de **Git** e **Python 3.10+**. No Windows: `winget install --id Git.Git -e` e `winget install --id Python.Python.3.12 -e`.

```bash
git clone https://github.com/iwsola/grade-horaria-unb.git
cd grade-horaria-unb
python -m http.server -d site 8000
```

Abra http://localhost:8000. O site não tem build: qualquer servidor estático serve.

Para mexer no extrator e rodar os testes:

```bash
pip install -r requirements.txt
python -m pytest
```

## Atualizando os dados

Todas as coletas rodam no console do navegador, numa aba do SIGAA.

| O quê | Página do SIGAA | Comando no console |
| --- | --- | --- |
| Turmas de um semestre | `/sigaa/public/turmas/listar.jsf` | `await SIGAA.coletar({ deptos: 'graduacao', ano: 2027, periodo: 1 })` |
| Currículos de cursos | `/sigaa/public/turmas/listar.jsf` | `await SIGAA.coletar({ cursos: [414599, 414610], soAtivos: false, deptos: [] })` |
| Pré-requisitos | `/sigaa/public/componentes/busca_componentes.jsf` | `await SIGAA.coletarRequisitos([...])`, com a lista de `python -m extrator --listar-codigos` |

Depois:

```bash
python -m extrator --json ~/Downloads/sigaa-2027-1.json --site site/dados
```

Os ids dos cursos estão na tabela `curso`. Para incluir cursos novos, salve a lista de cursos do SIGAA e rode `python -m extrator --cursos cursos.htm`.

> **Boas práticas com o SIGAA**: não rode coletas em paralelo, mantenha a pausa entre requisições e não tente contornar o firewall. Se as páginas começarem a voltar em branco, a sessão do SIGAA travou: apague o cookie `JSESSIONID` de sigaa.unb.br e recarregue.

## Deploy

O `vercel.json` publica a pasta `site/` sem build, com cache para `dados/` (1 hora) e `img/` (7 dias).

1. Em [vercel.com](https://vercel.com), entre com o GitHub e clique em **Add New → Project**.
2. Importe `grade-horaria-unb`. Deixe o *Framework Preset* em **Other** e clique em **Deploy**.
3. A partir daí, cada merge no `main` publica em produção, e cada PR ganha um link de prévia.

## Fluxo de desenvolvimento

- Toda alteração vai numa **branch própria** (`claude/<assunto>` ou `<seu-nome>/<assunto>`) com um **PR** para o `main`.
- O PR descreve o que muda e como foi testado. A prévia da Vercel serve para conferir antes do merge.
- Antes do merge: `python -m pytest` e um teste do fluxo início → curso → grade no navegador.
- Os dados (`dados/grade.db` e `site/dados/`) entram no mesmo PR da coleta que os gerou.

## Estrutura do repositório

```
grade-horaria-unb/
├── site/                  # o site publicado (estático)
│   ├── index.html         # página inicial
│   ├── curso.html/.js     # passo 1: curso, currículo e semestre
│   ├── grade.html, app.js # passo 2: disciplinas, turmas, grade, salvar e PNG
│   ├── comum.js           # utilitários, tema, grades salvas
│   ├── inicio.js          # slideshow e números da página inicial
│   ├── estilo.css         # temas claro e escuro
│   ├── img/               # logo e fotos do campus (CC BY 2.0)
│   └── dados/             # JSON gerados pelo extrator
├── coletor/coletor.js     # coleta no navegador (SIGAA)
├── extrator/              # ETL em Python
│   ├── coleta.py          # importa os JSON do coletor
│   ├── site.py            # exporta os JSON do site
│   ├── grafia.py          # devolve os acentos aos nomes
│   ├── horario.py         # converte os códigos de horário do SIGAA
│   ├── cursos.py, db.py   # lista de cursos e conexão/migração
│   └── schema.sql
├── dados/grade.db         # banco SQLite
├── tests/                 # pytest
├── docs/img/              # imagens deste README
└── vercel.json
```

## Banco de dados

SQLite, com o esquema em `extrator/schema.sql`:

| Tabela | Conteúdo |
| --- | --- |
| `unidade`, `curso` | Cursos de graduação e unidade responsável |
| `curriculo` | Estruturas curriculares (código, vigência, ativa ou não, carga horária) |
| `curriculo_componente` | Disciplinas de cada currículo: obrigatória (com semestre), optativa ou complementar |
| `componente` | Disciplinas, com expressões de pré-requisito, co-requisito e equivalência |
| `departamento`, `turma` | Turmas ofertadas por semestre: docente, horário, local e vagas |
| `turma_horario` | Horário de cada turma "explodido" em dia, turno e aula, para checar choques |

## Status e próximos passos

- [x] Cursos, currículos (617, ativos e antigos) e turmas de 2027.1
- [x] Sugestão de obrigatórias, turmas, choques de horário
- [x] Grades salvas, exportação em PNG e modo escuro
- [x] Deploy estático na Vercel
- [ ] Coletar os pré-requisitos (o coletor já está pronto)
- [ ] Marcar as disciplinas já cursadas e sugerir com base nos pré-requisitos
- [ ] Conferir a tabela de horários com o calendário oficial

---

<sub>Projeto independente, sem vínculo oficial com a UnB. Os dados vêm das páginas públicas do SIGAA: confira sempre no SIGAA antes de se matricular. Fotos do campus: Universidade de Brasília, via Wikimedia Commons (CC BY 2.0).</sub>
