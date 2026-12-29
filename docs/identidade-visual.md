# Identidade visual do UnBPlanning

O visual junta duas referências:

- **Do Google:** a letra (Google Sans), o azul, os tons claros nos botões e os blocos da grade com fundo suave.
- **Do Microsoft Fluent:** cantos discretos, abas sublinhadas, campos com a linha de baixo marcada, listas separadas por fios e a grade semanal parecida com a do Outlook.

Tudo é definido por variáveis no começo de `site/estilo.css`. Use as variáveis, nunca a cor direto na regra: é isso que faz o modo escuro funcionar.

## Letra

Google Sans, em `site/fontes/google-sans.woff2` (licença OFL no mesmo diretório).

| Uso | Tamanho | Peso |
| --- | --- | --- |
| Título da capa | 2,1 a 3,3 rem | 500 |
| Título de página | 1,75 rem | 600 |
| Título de cartão ou seção | 1,05 a 1,15 rem | 600 |
| Texto | 0,9 a 1 rem | 400 |
| Apoio (docente, local, dicas) | 0,8 a 0,85 rem | 400 |

Sem texto em maiúsculas para dar destaque: o tamanho e o peso já fazem isso.

## Cores

| Variável | Claro | Escuro | Uso |
| --- | --- | --- | --- |
| `--primaria` | `#0b57d0` | `#a8c7fa` | Ação principal, link, seleção |
| `--tonal` / `--sobre-tonal` | `#dfe9fd` / `#0842a0` | `#253a5e` / `#d3e3fd` | Ação importante que se repete, como "Escolher" |
| `--neutro` | `#edf0f5` | `#2a2d32` | Botão secundário |
| `--fundo` / `--cartao` | `#f7f9fc` / `#ffffff` | `#131416` / `#1c1e21` | Página e cartões |
| `--texto` / `--suave` | `#1f1f1f` / `#5b626d` | `#e4e5e7` / `#a7adb7` | Texto e apoio |
| `--ok`, `--alerta`, `--erro` | | | Só para situação, nunca para enfeite |

As cores das matérias ficam em `CORES`, em `site/comum.js`. Texto precisa de contraste mínimo de 4,5:1 nos dois temas.

## Botões

| Tipo | Classe | Quando usar |
| --- | --- | --- |
| Principal | `botao-principal` | Uma ação por área: Começar, Salvar, Montar minha grade |
| Tonal | `escolher` | A ação que se repete numa lista |
| Secundário | `botao-secundario` | Cancelar, Editar, Trocar curso |
| Texto | `botao-link`, ou os botões de `acoes-grade` | Ações de apoio, como Copiar link |

- Altura de 36 px (32 px em listas, 40 px no principal, 48 px na capa).
- Cantos de 6 px, sem contorno, sem sombra e sem movimento ao passar o mouse: só o fundo muda.
- O rótulo diz o que acontece, sem seta e sem emoji.

## Retângulos

- Cartão: cantos de 8 px (`--raio`), fio de 1 px e nenhuma sombra. Janelas usam 12 px (`--raio-g`).
- Sombra só no que flutua: menus, janelas, a barra fixa de baixo.
- Um cartão não leva outro cartão dentro. Itens de lista são separados por um fio.
- A cor da matéria aparece num ponto ao lado do código. O filete lateral é só dos blocos da grade.
- Aulas seguidas da mesma matéria formam um bloco único na grade.

## Capa e login

Texto em fundo claro de um lado e a foto do campus do outro, sem filtro escuro por cima. No celular a foto vai para cima, o conteúdo fica centralizado e o crédito vira legenda da foto.
