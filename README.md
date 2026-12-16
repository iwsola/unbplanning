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

## Banco de dados

SQLite em `dados/grade.db` (esquema em `extrator/schema.sql`):

- `unidade`, `curso`: cursos de graduação e o departamento de cada um.
- `curriculo`, `curriculo_componente`: estruturas curriculares, com disciplinas obrigatórias
  (por semestre/nível) e optativas.
- `componente`: disciplinas.
- `departamento`, `turma`: turmas ofertadas no semestre (docente, horário, vagas, local).
- `turma_horario`: o horário de cada turma "explodido" em dia/turno/aula, para checar conflitos.
  Código SIGAA: dias 2 (seg) a 7 (sáb), turno M/T/N, aulas 1 a 6. Ex.: `35T23` = ter e qui, tarde, aulas 2 e 3.

## Desenvolvimento

```
pip install -r requirements.txt
python -m pytest
```

## Status

Extração de cursos, currículos e turmas pronta; site ainda não iniciado.
