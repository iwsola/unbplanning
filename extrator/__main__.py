"""Importa dados do SIGAA para o banco SQLite.

Uso:
  python -m extrator --cursos pagina_de_cursos_salva.htm   # lista de cursos
  python -m extrator --json sigaa-2026-2.json              # currículos e turmas (coletor do navegador)
"""
import argparse
import pathlib

from .coleta import importar_json
from .cursos import parse_cursos
from .db import conectar, gravar_cursos


def ler_html(caminho: str) -> str:
    dados = pathlib.Path(caminho).read_bytes()
    try:
        return dados.decode("utf-8")
    except UnicodeDecodeError:
        return dados.decode("latin-1")  # o SIGAA salva em ISO-8859-1


def main() -> None:
    p = argparse.ArgumentParser(description="Importa páginas salvas do SIGAA para o SQLite")
    p.add_argument("--banco", default="dados/grade.db")
    p.add_argument("--cursos", help="página salva da lista de cursos de graduação")
    p.add_argument("--json", action="append", default=[],
                   help="JSON gerado por coletor/coletor.js (pode repetir)")
    a = p.parse_args()
    pathlib.Path(a.banco).parent.mkdir(parents=True, exist_ok=True)
    con = conectar(a.banco)
    if a.cursos:
        cursos = parse_cursos(ler_html(a.cursos))
        gravar_cursos(con, cursos)
        print(f"{len(cursos)} cursos gravados em {a.banco}")
    for arq in a.json:
        cont = importar_json(con, arq)
        print(f"{arq}: " + ", ".join(f"{v} {k}" for k, v in cont.items()))


if __name__ == "__main__":
    main()
