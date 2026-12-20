<div align="center">

<img src="site/img/logo.svg" alt="UnBPlanning" height="72">

# UnBPlanning

### Grade Horária UnB

**Monte a grade do semestre na UnB sem planilha e sem choque de horário.**

Escolha o curso e o currículo, veja as obrigatórias sugeridas para o seu semestre,<br>
compare as turmas ofertadas, confira pré-requisitos e salve quantos planos quiser.<br>
Importe as matérias feitas pelo histórico do SIGAA, reserve o horário do estágio<br>
e controle as faltas do semestre. Entre com o Google ou use como convidado.

**[unbplanning.vercel.app](https://unbplanning.vercel.app)**

![HTML](https://img.shields.io/badge/HTML-puro-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS-variáveis-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-sem%20framework-F7DF1E?logo=javascript&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-banco-003B57?logo=sqlite&logoColor=white)
![Supabase](https://img.shields.io/badge/login-Supabase-3FCF8E?logo=supabase&logoColor=white)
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
- [Link de compartilhamento, login e segurança](#link-de-compartilhamento-login-e-segurança)
- [Fluxo de desenvolvimento](#fluxo-de-desenvolvimento)
- [Grade ativa e controle de faltas](#grade-ativa-e-controle-de-faltas-só-com-login)
- [Importação do histórico do SIGAA](#importação-do-histórico-do-sigaa)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Banco de dados](#banco-de-dados)
- [Status e próximos passos](#status-e-próximos-passos)

## O que o site faz

### Entrada

| | |
| --- | --- |
| **Começar e login** | A capa tem só o botão **Começar**. Na primeira vez, a tela de entrada oferece **Entrar com Google** ou **Usar como convidado**. Depois disso, o site vai direto ao painel. |
| **Painel inicial** | Atalhos para Montar grade, Ver matérias, Minhas grades e Meu perfil, mais a lista de grades salvas. Quem é novo vê "Primeira vez por aqui?" com o caminho para marcar as matérias já feitas, e calouro pode avisar que ainda não fez nenhuma. |
| **Ajuda** | Botão **Ajuda** no topo de todas as páginas (no celular, só "?"). Abre um painel com o passo a passo, um passo por vez, começando pela parte da página em que você está. Arrastando a alça para o meio da tela (ou em "Ver guia completo"), vira o guia completo com sumário. `?ajuda=1` ou `?ajuda=completo` na URL abre direto. |

### Perfil e matérias feitas

| | |
| --- | --- |
| **Matérias feitas** | Em **Meu perfil** você marca as matérias que já fez (por semestre, com atalhos) e troca de currículo. Com login, fica na conta. A grade esconde o que você já fez. |
| **Importar do histórico do SIGAA** | Envie o PDF do histórico (SIGAA, Ensino > Emitir Histórico) ou cole o texto dele. O site nunca pede a senha do SIGAA e lê o arquivo no próprio navegador. Uma revisão mostra o que entra antes de salvar. Detalhes em [Importação do histórico do SIGAA](#importação-do-histórico-do-sigaa). |
| **Alerta de risco de desligamento** | Com o histórico importado, o perfil avisa sobre as regras de desligamento da UnB: obrigatória reprovada duas ou mais vezes, a regra das 4 aprovações em dois semestres seguidos e trancamento já usado. É só um alerta, não uma decisão oficial. |
| **Optativas** | A seção "Optativas do currículo" lista todas as optativas com filtro e mostra as horas cumpridas contra o mínimo do currículo. As já feitas vão para a subseção recolhida **Optativas já feitas**. |
| **Equivalências** | Cada disciplina mostra suas equivalentes, e a cumprida por equivalência aparece marcada, inclusive as equivalências específicas do currículo que vêm no histórico (ex.: "cumprida por equivalência com IFD0179"). |
| **Monitorias e tutorias** | Ficam numa seção própria, separada de "Fora deste currículo", com a carga horária que conta nas optativas, como no SIGAA. |

### Montar a grade

| | |
| --- | --- |
| **Escolha do curso** | Busca entre os 156 cursos de graduação, com todos os currículos (ativos e antigos) e o semestre que você vai cursar. |
| **Sugestão de obrigatórias** | Mostra as obrigatórias do semestre escolhido e, se quiser, as de semestres anteriores. Dá para buscar e adicionar qualquer outra disciplina do currículo. |
| **Turmas e horários** | Cada disciplina lista as turmas da oferta, com horário, docente, local e vagas livres. Passe o mouse para ver a turma na grade antes de escolher. |
| **Pré-requisitos** | Cada disciplina diz se você já tem os pré-requisitos ou quais faltam. Os botões **Pré-requisitos (N)** e **Equivalentes (N)** abrem as listas completas. Os dados cobrem 6.258 disciplinas. |
| **Vagas reservadas** | A turma avisa quando as vagas são reservadas para o seu curso, só para outros cursos (em vermelho) ou em parte para outros cursos (em laranja). |
| **Choque de horário** | Ao escolher uma turma que choca com a grade, o site lista as matérias em choque e pergunta se quer substituir. Não dá para sobrepor duas aulas no mesmo horário. |
| **Escala de horários** | A coluna de horários mostra início e fim de cada aula (08:00–08:55, 08:55–09:50...), na grade, na grade ativa e na imagem exportada. |
| **Estágio ou trabalho** | O botão **+ Horário de estágio ou trabalho** reserva horários fixos numa mini-grade (clique ou arraste), para escala flexível, com "Preencher rápido" para vários dias de uma vez. Clicar num horário vazio da grade também oferece **Marcar como estágio**, e clicar num bloco de estágio permite desmarcar só aquela aula. Turmas que caem nesse horário ficam bloqueadas, e o Sugerir e o filtro de optativas respeitam o bloqueio. |
| **Optativas por horário** | Filtro por dia e faixa de cerca de 2 horas, ou por código de horário do SIGAA (ex.: `2M12 35T23`). Digitar um código na busca geral também lista as disciplinas com turma nesse horário. |
| **Sugerir matérias** | Na aba **Sugerir**, marque os turnos em que quer ter aula em cada dia e o site monta combinações de turmas (obrigatórias e optativas) que cabem nesses horários, sem choque e sem repetir o que você já fez. Passe o mouse para ver a prévia e adicione tudo com um clique. |

### Guardar e compartilhar

| | |
| --- | --- |
| **Grades salvas** | Salve com nome ("Plano A"), reabra, duplique para testar outra combinação, edite e exclua. |
| **Exportar PNG ou PDF** | Gera uma imagem ou PDF da grade com legenda (horário, local e docente), pronta para mandar no grupo. |
| **Copiar link** | Gera um link com a grade dentro. Quem abre vê a mesma grade e pode salvar uma cópia. |
| **Grade ativa e faltas** | Com login, marque a grade do semestre como ativa e controle as faltas de cada disciplina. Ver [Grade ativa e controle de faltas](#grade-ativa-e-controle-de-faltas-só-com-login). |
| **Login opcional** | Entre com o Google para sincronizar grades e perfil entre aparelhos, ou use como convidado (tudo fica só no navegador). |
| **Modo escuro** | Segue o sistema ou a sua escolha. |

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
| **Persistência** | `localStorage` + Supabase (Postgres) | Como convidado, as grades ficam só no navegador. Com login, grades e perfil sincronizam em tabelas protegidas por RLS. |
| **Leitura do histórico** | pdf.js servido do próprio site (`site/vendor/pdfjs`) | O PDF do histórico é lido no navegador, sem enviar nada para servidor. A biblioteca só carrega quando a pessoa envia um PDF. |
| **Analytics** | Vercel Web Analytics | Conta visitas sem cookies. |
| **Login** | Botão oficial do Google (Google Identity Services) + Supabase Auth | O Google entrega um ID token assinado (com nonce) e o Supabase cria a sessão. A janela do Google mostra o endereço do site. |
| **Coleta** | JavaScript rodando no navegador, em `coletor/coletor.js` | O firewall da UnB bloqueia acesso automatizado de servidores ao SIGAA. Por isso a coleta usa as mesmas páginas públicas que uma pessoa usaria. |
| **Extração e ETL** | Python 3.10+, BeautifulSoup e `sqlite3` | Importa o JSON coletado, normaliza os horários do SIGAA, corrige acentos e gera os JSON do site. |
| **Banco** | SQLite em `dados/grade.db` | É um arquivo só, versionado no repositório e fácil de consultar. |
| **Testes** | pytest e `node --test` | O pytest cobre a importação, a exportação, os horários e a grafia; o `node --test` cobre o gerador de sugestões. Os fluxos do site são conferidos no navegador (Playwright) antes de cada PR. |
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
    UI -.->|convidado| LS[(localStorage)]
    UI -.->|login Google| SB[(Supabase<br/>tabela grades + RLS)]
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

A tabela fica em `AULAS`, em `site/comum.js`.

## Rodando localmente

Você precisa de **Git** e **Python 3.10+**. No Windows: `winget install --id Git.Git -e` e `winget install --id Python.Python.3.12 -e`.

```bash
git clone https://github.com/iwsola/unbplanning.git
cd unbplanning
python -m http.server -d site 8000
```

Abra http://localhost:8000. O site não tem build: qualquer servidor estático serve.

Para mexer no extrator e rodar os testes:

```bash
pip install -r requirements.txt
python -m pytest
node --test tests/sugerir.test.js   # gerador de sugestões (site/sugerir.js)
```

## Atualizando os dados

Todas as coletas rodam no console do navegador, numa aba do SIGAA.

| O quê | Página do SIGAA | Comando no console |
| --- | --- | --- |
| Turmas de um semestre | `/sigaa/public/turmas/listar.jsf` | `await SIGAA.coletar({ deptos: 'graduacao', ano: 2027, periodo: 1 })` |
| Currículos de cursos | `/sigaa/public/turmas/listar.jsf` | `await SIGAA.coletar({ cursos: [414599, 414610], soAtivos: false, deptos: [] })` |
| Pré-requisitos | `/sigaa/public/componentes/busca_componentes.jsf` | `await SIGAA.coletarRequisitos([...])`, com a lista de `python -m extrator --listar-codigos` |
| Vagas reservadas por curso (logado) | Portal do Discente, numa tela com turmas (Realizar Matrícula, Matrícula Extraordinária, Plano de Matrícula) | `await SIGAA.coletarReservas(SIGAA.idsDaPagina())` |

Depois:

```bash
python -m extrator --json ~/Downloads/sigaa-2027-1.json --site site/dados
```

As reservas por curso estão na página pública de cada curso (Ensino > Turmas), que lista as turmas do semestre com as vagas reservadas para aquele curso. A coleta de 2027.1 está em `dados/reservas-2027-1.json` (formato `{periodo, reservas: [{curso_codigo, curso_nome, componente, turma, horario, vagas_reservadas}]}`) e é importada com `python -m extrator --json dados/reservas-2027-1.json --site site/dados`. Cada importação substitui as reservas do semestre. Quando o código da turma não bate com o horário, o importador usa a turma do mesmo componente com aquele horário. Algumas turmas aparecem na página Turmas do curso mas não na lista pública geral (`turmas/listar.jsf`); nesse caso o importador cria a turma com o docente e o horário da reserva, sem vagas totais nem local. Importe a coleta geral de turmas antes do arquivo de reservas. Também dá para coletar pelo painel da turma na área logada (`SIGAA.coletarReservas`).

Os ids dos cursos estão na tabela `curso`. Para incluir cursos novos, salve a lista de cursos do SIGAA e rode `python -m extrator --cursos cursos.htm`.

> **Boas práticas com o SIGAA**: não rode coletas em paralelo, mantenha a pausa entre requisições e não tente contornar o firewall. Se as páginas começarem a voltar em branco, a sessão do SIGAA travou: apague o cookie `JSESSIONID` de sigaa.unb.br e recarregue.

## Deploy

O `vercel.json` publica a pasta `site/` sem build. Os JSON de `dados/` são revalidados a cada visita (assim uma coleta nova aparece logo), e `img/` tem cache de 7 dias.

1. Em [vercel.com](https://vercel.com), entre com o GitHub e clique em **Add New → Project**.
2. Importe `unbplanning`. Deixe o *Framework Preset* em **Other** e clique em **Deploy**.
3. A partir daí, cada merge no `main` publica em produção, e cada PR ganha um link de prévia.
4. Em **Settings → Domains**, o domínio de produção é `unbplanning.vercel.app`.

> O login com o Google só funciona nos endereços cadastrados em **Origens JavaScript autorizadas** do cliente OAuth: `https://unbplanning.vercel.app` e a prévia da branch `claude/link-compartilhar`. Prévias de outras branches mostram o botão reserva (login por redirecionamento).

## Link de compartilhamento, login e segurança

**Link de compartilhamento.** "Copiar link" coloca a grade inteira no fragmento da URL (`grade.html#g=...`, JSON em base64url). O fragmento nunca chega a nenhum servidor. Quem abre vê a grade e pode salvar uma cópia; a URL é limpa logo depois de lida. Todo dado vindo de link, nuvem ou `localStorage` passa por `validarGrade()` (`site/comum.js`): tipos, formatos de código/turma e tamanhos são conferidos e o resto é descartado. Nada é inserido como HTML.

**Login (opcional).** A tela inicial oferece o botão **Fazer login com o Google** ou **Usar como convidado**. Convidado continua 100% local. Com login, as grades salvas sincronizam entre aparelhos (`site/nuvem.js`). Sem configuração (`site/config.js` vazio), o site funciona só no modo local.

O botão é o oficial do Google (Google Identity Services): o login acontece numa janela do Google que mostra `unbplanning.vercel.app`, e o site troca o ID token por uma sessão com `signInWithIdToken`. Se o script do Google não carregar (bloqueador, rede), aparece um botão reserva que usa o fluxo OAuth por redirecionamento do Supabase (PKCE).

Padrões de segurança adotados:

- **ID token com nonce**: a cada login o site gera um nonce aleatório, o Google assina o hash dele dentro do token e o Supabase confere. Um token roubado não pode ser reaproveitado.
- Reserva por redirecionamento com **PKCE** (`flowType: 'pkce'`), sem token na URL; `prompt=select_account` para computador compartilhado.
- No navegador vai só a **chave anon/publishable**. A `service_role` nunca entra no repositório nem no site.
- Tabela `public.perfis` (curso, currículo e matérias feitas, uma linha por pessoa) com as mesmas regras de RLS.
- Tabela `public.grades` com **RLS ligada e forçada**: cada usuário só lê/escreve as próprias linhas (`(select auth.uid()) = user_id`); o papel `anon` não tem acesso. Limites no banco: formato do id, tamanho do nome e do JSON, 100 grades por usuário. Ver `supabase/migrations/`.
- `apagar_minha_conta()` (security definer, `search_path` vazio, sem parâmetros) permite ao usuário apagar conta e dados (LGPD).
- Ao **sair**, as grades da conta são removidas deste navegador.
- Bibliotecas `supabase-js` 2.120.1 e pdf.js **servidas do próprio site** (`site/vendor/`, integridade conferida com o pacote do npm), sem CDN de terceiros.
- **Histórico do SIGAA**: o site nunca pede a senha do SIGAA. O PDF é lido no navegador. Só as matérias aprovadas vão para o perfil; reprovações e trancamentos (usados no alerta de desligamento) ficam só no navegador e saem ao sair da conta.
- Cabeçalhos no `vercel.json`: **CSP** estrita, com `script-src` só o próprio site e o script do Google, sem `unsafe-inline` em scripts, `frame-ancestors 'none'` e `connect-src` só para o projeto Supabase e o Google. `worker-src 'self'` só para o worker do pdf.js. Também HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` e `X-Frame-Options`. Nenhum script inline nas páginas.
- Os dois `<style>` que o script do Google injeta são liberados **por hash** (um para Chromium, outro para Firefox). Se o Google mudar o CSS dele, o botão perde o estilo e o console mostra o hash novo, que deve ser trocado no `vercel.json`.
- Páginas de [privacidade](site/privacidade.html) e [termos](site/termos.html), exigidas pelo Google e pela LGPD.

### Configurando o Supabase

1. Crie um projeto em [supabase.com](https://supabase.com).
2. No **SQL Editor**, rode `supabase/migrations/20261217000000_grades.sql` e depois `20261218000000_perfis.sql`.
3. No Google Cloud Console (Google Auth Platform):
   - **Branding**: nome do app, e-mail de suporte, links de privacidade e termos. Não envie logo (exigiria verificação).
   - **Clientes**: crie um **ID do cliente OAuth** (Aplicativo da Web). Origens JavaScript: `https://unbplanning.vercel.app` (e a prévia, se quiser testar). URI de redirecionamento: `https://<projeto>.supabase.co/auth/v1/callback`.
   - **Público**: clique em **Publicar app**.
4. Em **Authentication → Sign In / Providers**: ative o Google com o Client ID e o secret; desative e-mail/senha e os demais provedores.
5. Em **Authentication → URL Configuration**: *Site URL* = URL de produção; *Redirect URLs* = `https://unbplanning.vercel.app/**` (e `http://localhost:8000/curso.html`, `http://localhost:8000/grade.html` para testar local).
6. Copie a *Project URL*, a chave **anon/publishable** e o **ID do cliente** do Google para `site/config.js`, e coloque o endereço exato do projeto no `connect-src` do `vercel.json`.

## Fluxo de desenvolvimento

- Toda alteração vai numa **branch própria** (`claude/<assunto>` ou `<seu-nome>/<assunto>`) com um **PR** para o `main`.
- Toda feature nova atualiza este README no mesmo PR, quando muda algo que ele descreve.
- O PR descreve o que muda e como foi testado. A prévia da Vercel serve para conferir antes do merge.
- Antes do merge: `python -m pytest`, `node --test tests/` e um teste do fluxo início → curso → grade no navegador.
- Os dados (`dados/grade.db` e `site/dados/`) entram no mesmo PR da coleta que os gerou.

## Grade ativa e controle de faltas (só com login)

Na lista "Minhas grades salvas", **Tornar ativa** (com confirmação) marca a grade do semestre que você vai seguir. O botão **Grade ativa** no topo abre `ativa.html`, que mostra só essa grade, com:

- **Contador de faltas por disciplina.** Regra da UnB: presença mínima de 75% da carga horária, ou seja, dá para faltar até 25% dela (60h → 15h; 90h → 22,5h). Cada dia de aula vale as horas da turma naquele dia: 2h na maioria, 4h quando a turma tem 4 horários seguidos no dia (ex.: `6M1234`). "Faltas restantes" conta quantas das próximas aulas ainda podem ser perdidas, respeitando a ordem de dias de 2h e 4h.
- **Dashboard e alertas**: faltas registradas, presença média, disciplinas em atenção (metade do limite usada) ou no limite (mais uma falta reprova), e quem já passou do limite.
- **Calendário de aulas**: todas as datas do semestre, sem os feriados. Toque numa data para marcar ou desmarcar a falta (data futura vira falta planejada). "Aulas de hoje" tem o botão **Faltei**.
- **Encerrar aulas**: se a disciplina acabar antes, escolha a última aula e as datas seguintes deixam de contar.
- **Minhas grades**: painel na própria grade ativa com todas as grades salvas, para tornar outra ativa, editar turmas, renomear, duplicar (a cópia nasce sem faltas) ou excluir (pede confirmação; na grade ativa avisa que as faltas vão junto).

As datas vêm de `site/dados/calendario.json` (início e fim das aulas, feriados e marcos de cada período). Para um semestre novo, copie um bloco e ajuste pelo calendário da SAA. `?hoje=2027-04-20` no endereço simula outra data. As faltas ficam no campo `frequencia` da própria grade salva (`{faltas: {codigo: [datas]}, encerradas: {codigo: data}}`) e sincronizam com a conta como o resto da grade, sem tabela nova no Supabase.

## Importação do histórico do SIGAA

Em **Meu perfil**, o quadro "Tem o histórico do SIGAA?" tem o botão **Importar do histórico** (`perfil.html?historico=1` abre direto). O leitor fica em `site/historico.js`.

- **Sem senha e sem servidor.** A pessoa envia o PDF do histórico ou cola o texto. O pdf.js extrai o texto no navegador.
- **Revisão antes de salvar.** Aprovadas ou aproveitadas (APR, CUMP, DISP) vêm marcadas; cursando (MATR) vêm desmarcadas; reprovações, trancamentos, cancelamentos e matérias já marcadas ficam em listas recolhidas e não entram.
- **Equivalências do currículo.** As linhas da seção "Equivalências" do histórico ("Cumpriu ENE0177 através de IFD0179") marcam a disciplina cumprida, que não aparece na tabela de componentes. A revisão avisa quais entraram assim.
- **Monitorias e tutorias.** Aparecem como atividades, não disciplinas, com as horas que contam nas optativas.
- **Carga horária como no SIGAA.** O leitor usa a CH e a marca de cada linha (`*` optativa, `#` eletiva, `&` e `§` contam como optativa, `e` e `@` como obrigatória). O perfil mostra o quadro de carga horária integralizada do último histórico.
- **Troca de currículo.** Se o histórico for de outro currículo do mesmo curso, a revisão oferece trocar (vem marcado); se for de outro curso, oferece desmarcado.
- **Alerta de desligamento.** Usa as regras do Manual do Calouro da UnB: obrigatória com 2 reprovações sem aprovação ou 3 ou mais, a regra das 4 aprovações em dois semestres regulares seguidos (ignorando 2022.1 e 2022.2, por resolução do CEPE) e trancamento parcial já usado. Lista recolhida com todas as regras.
- **Privacidade.** Reprovações, trancamentos e os detalhes do histórico ficam só no navegador (`grade-unb-historico` e `grade-unb-historico-info`), nunca na conta. Há opção para não guardar, botão "Apagar daqui", e tudo sai ao sair da conta.

## Estrutura do repositório

```
unbplanning/
├── site/                  # o site publicado (estático)
│   ├── index.html         # capa com o botão Começar
│   ├── entrar.html/.js    # login com Google ou convidado
│   ├── painel.html/.js    # painel inicial com atalhos e grades salvas
│   ├── perfil.html/.js    # matérias feitas, optativas, equivalências e alertas
│   ├── historico.js       # leitor do histórico do SIGAA (PDF ou texto)
│   ├── ajuda.js           # botão Ajuda: passo a passo e guia completo
│   ├── curso.html/.js     # curso, currículo e semestre
│   ├── grade.html, app.js # disciplinas, turmas, choques, estágio, salvar, PNG e PDF
│   ├── sugerir.js         # aba Sugerir: matérias para os turnos escolhidos
│   ├── ativa.html/.js     # grade ativa e controle de faltas (só com login)
│   ├── comum.js           # utilitários, tema, grades salvas, link de compartilhamento
│   ├── nuvem.js           # login com Google e sincronização (Supabase)
│   ├── config.js          # URL e chaves públicas do Supabase e do Google
│   ├── tema.js            # aplica o tema antes de desenhar (sem script inline)
│   ├── inicio.js          # slideshow e números da capa
│   ├── privacidade.html, termos.html
│   ├── vendor/            # supabase-js e pdf.js servidos do próprio site
│   ├── estilo.css         # temas claro e escuro
│   ├── img/               # logo do UnBPlanning, ícones de situação e fotos do campus (CC BY 2.0)
│   └── dados/             # JSON gerados pelo extrator
├── coletor/coletor.js     # coleta no navegador (SIGAA)
├── extrator/              # ETL em Python
│   ├── coleta.py          # importa os JSON do coletor
│   ├── site.py            # exporta os JSON do site
│   ├── grafia.py          # devolve os acentos aos nomes
│   ├── horario.py         # converte os códigos de horário do SIGAA
│   ├── cursos.py, db.py   # lista de cursos e conexão/migração
│   └── schema.sql
├── supabase/migrations/   # tabelas grades e perfis, RLS e apagar_minha_conta()
├── dados/grade.db         # banco SQLite
├── tests/                 # pytest e node --test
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
| `turma_reserva` | Vagas reservadas por curso em cada turma |
| `turma_horario` | Horário de cada turma "explodido" em dia, turno e aula, para checar choques |

## Status e próximos passos

- [x] Cursos, currículos (617, ativos e antigos) e turmas de 2027.1
- [x] Sugestão de obrigatórias, turmas, choques de horário
- [x] Grades salvas, exportação em PNG e modo escuro
- [x] Deploy estático na Vercel (unbplanning.vercel.app)
- [x] Link de compartilhamento
- [x] Login com Google e sincronização entre aparelhos (opcional)
- [x] Pré-requisitos, co-requisitos e equivalências (6.258 disciplinas)
- [x] Perfil com as disciplinas já cursadas e conferência de pré-requisitos
- [x] Aba Sugerir e filtro de optativas por horário
- [x] Vagas reservadas por curso
- [x] Grade ativa e controle de faltas
- [x] Confirmação de choque de horário e horário fixo de estágio ou trabalho
- [x] Botão de ajuda com passo a passo e guia completo
- [x] Importação do histórico do SIGAA e alerta de desligamento
- [ ] Conferir a tabela de horários com o calendário oficial

---

<sub>Projeto independente, sem vínculo oficial com a UnB. Os dados vêm das páginas públicas do SIGAA: confira sempre no SIGAA antes de se matricular. Fotos do campus: Universidade de Brasília, via Wikimedia Commons (CC BY 2.0).</sub>
