import pathlib

from extrator.__main__ import ler_html
from extrator.cursos import parse_cursos
from extrator.db import conectar, gravar_cursos
from extrator.horario import expandir_horario

FIX = pathlib.Path(__file__).parent / "fixtures"


def test_parse_cursos():
    cursos = parse_cursos(ler_html(FIX / "cursos_graduacao.htm"))
    assert len(cursos) == 158
    cic = [c for c in cursos if c.nome == "CIÊNCIA DA COMPUTAÇÃO"]
    assert cic and cic[0].unidade_sigla == "CIC" and cic[0].turno == "DIURNO"
    assert cursos[0].id == 414099 and cursos[0].unidade_sigla == "ADM"


def test_gravar_cursos(tmp_path):
    con = conectar(tmp_path / "t.db")
    gravar_cursos(con, parse_cursos(ler_html(FIX / "cursos_graduacao.htm")))
    gravar_cursos(con, parse_cursos(ler_html(FIX / "cursos_graduacao.htm")))  # idempotente
    assert con.execute("SELECT count(*) FROM curso").fetchone()[0] == 158


def test_horario():
    assert expandir_horario("35T23") == [(3, "T", 2), (3, "T", 3), (5, "T", 2), (5, "T", 3)]
    assert expandir_horario("24M12 6N1") == [(2, "M", 1), (2, "M", 2), (4, "M", 1), (4, "M", 2), (6, "N", 1)]
