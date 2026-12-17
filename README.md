# Grade Horária UnB

Site para ajudar estudantes de graduação da Universidade de Brasília (UnB) a montar a grade horária do semestre.

## Objetivo

- O estudante escolhe o seu curso e a estrutura curricular (currículo).
- O site mostra as disciplinas obrigatórias e optativas desse currículo.
- O estudante monta a grade a partir das turmas ofertadas no semestre, vendo horários e conflitos.

O escopo inicial é só a **graduação**. A pós-graduação ficará para um projeto separado.

## Fontes de dados (públicas, SIGAA)

| Dado | Página |
| --- | --- |
| Cursos e estruturas curriculares (ativas e inativas) | https://sigaa.unb.br/sigaa/public/curso/lista.jsf?nivel=G&aba=p-graduacao |
| Turmas ofertadas no semestre (consulta por departamento) | https://sigaa.unb.br/sigaa/public/turmas/listar.jsf |

## Extração de dados

O firewall (WAF) da UnB bloqueia acesso automatizado de servidores ao SIGAA, então a coleta
roda **no navegador**, nas mesmas páginas públicas que uma pessoa usaria, com uma requisição
por vez e pausa entre elas.

1. **Cursos**: salve a página de cursos de graduação (Ctrl+S) e importe:
   `python -m extrator --cursos cursos.htm`
2. **Currículos e turmas**: abra https://sigaa.unb.br/sigaa/public/turmas/listar.jsf, cole
   `coletor/coletor.js` no console e rode, por exemplo:
   ```js
   await SIGAA.coletar({ cursos: [414599, 414610], deptos: 'graduacao', ano: 2026, periodo: 2 });
   ```
   O navegador baixa `sigaa-2026-2.json`. Importe com:
   `python -m extrator --json sigaa-2026-2.json`

Para **acrescentar cursos** depois, rode `SIGAA.coletar({ cursos: [ids novos], deptos: [] , ano, periodo })`
e importe o JSON: o importador atualiza sem duplicar. Os ids dos cursos estão na tabela `curso`.

3. **Pré-requisitos**: abra https://sigaa.unb.br/sigaa/public/componentes/busca_componentes.jsf,
   cole `coletor/coletor.js` no console e rode com a lista de `python -m extrator --listar-codigos`:
   ```js
   await SIGAA.coletarRequisitos(['CIC0004', 'MAT0025' /* ... */]);   // baixa sigaa-requisitos.json
   ```
   Importe com `python -m extrator --json sigaa-requisitos.json`.

## Site

Site estático em `site/` (HTML, CSS e JavaScript puros, sem build), em três telas:
`index.html` (página inicial), `curso.html` (escolha de curso, currículo e semestre) e
`grade.html` (montagem da grade). As fotos do campus da página inicial (em `site/img/campus/`) vêm do Wikimedia Commons
(CC BY 2.0, crédito na própria página); a lista fica em `site/img/campus/fotos.json`. O estudante escolhe curso,
currículo e o semestre que vai cursar; o site sugere as obrigatórias daquele semestre, mostra os
pré-requisitos de cada uma e as turmas com horário, docente, local e vagas. Ao escolher turmas, a
grade semanal é montada ao lado e os choques de horário aparecem em vermelho. A escolha fica salva
no navegador (localStorage).

Depois de importar dados novos, gere os JSON do site e sirva a pasta:

```
python -m extrator --site site/dados
python -m http.server -d site 8000     # http://localhost:8000
```

Horários usados para os códigos SIGAA (UnB): M1 08:00, M2 08:55, M3 10:00, M4 10:55, M5 12:00,
T1 12:55, T2 14:00, T3 14:55, T4 16:00, T5 16:55, T6 18:00, N1 19:00, N2 19:50, N3 20:50, N4 21:40
(tabela `AULAS` em `site/app.js`).

## Banco de dados

SQLite em `dados/grade.db` (esquema em `extrator/schema.sql`):

- `unidade`, `curso`: cursos de graduação e o departamento de cada um.
- `curriculo`, `curriculo_componente`: estruturas curriculares, com disciplinas obrigatórias
  (por semestre/nível) e optativas.
- `componente`: disciplinas, com as expressões de pré-requisito, co-requisito e equivalência.
- `departamento`, `turma`: turmas ofertadas no semestre (docente, horário, vagas, local).
- `turma_horario`: o horário de cada turma "explodido" em dia/turno/aula, para checar conflitos.
  Código SIGAA: dias 2 (seg) a 7 (sáb), turno M/T/N, aulas 1 a 6. Ex.: `35T23` = ter e qui, tarde, aulas 2 e 3.

## Desenvolvimento

```
pip install -r requirements.txt
python -m pytest
```

## Status

Extração de cursos, currículos e turmas pronta. Site com sugestão de obrigatórias por semestre,
pré-requisitos e montagem da grade. Falta coletar os pré-requisitos (coletor pronto).

## Deploy (Vercel)

O site é estático e não tem build. O `vercel.json` na raiz manda a Vercel publicar a pasta `site/` sem rodar comandos.

1. Em vercel.com, clique em **Add New → Project** e importe o repositório `grade-horaria-unb` do GitHub.
2. Deixe **Framework Preset** em *Other* e não mude nada mais: o `vercel.json` já define a pasta de saída.
3. Cada push no `main` publica em produção, e cada PR ganha um link de prévia.

Para atualizar os dados, rode o coletor e o importador e faça commit de `site/dados`.
