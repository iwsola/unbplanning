"""Uso: python -m extrator --banco dados/grade.db --cursos pagina_salva.htm"""
import argparse
import pathlib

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
    a = p.parse_args()
    pathlib.Path(a.banco).parent.mkdir(parents=True, exist_ok=True)
    con = conectar(a.banco)
    if a.cursos:
        cursos = parse_cursos(ler_html(a.cursos))
        gravar_cursos(con, cursos)
        print(f"{len(cursos)} cursos gravados em {a.banco}")


if __name__ == "__main__":
    main()
