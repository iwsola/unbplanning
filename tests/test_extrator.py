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


def test_importar_json(tmp_path):
    from extrator.coleta import importar_json
    con = conectar(tmp_path / "t.db")
    gravar_cursos(con, parse_cursos(ler_html(FIX / "cursos_graduacao.htm")))
    cont = importar_json(con, FIX / "coleta_amostra.json")
    importar_json(con, FIX / "coleta_amostra.json")  # idempotente
    assert cont == {"curriculos": 1, "componentes_curriculo": 3, "turmas": 2}
    assert con.execute("SELECT count(*) FROM turma").fetchone()[0] == 2
    # 2M5 7M1234 2T1 -> 6 aulas
    assert con.execute(
        "SELECT count(*) FROM turma_horario h JOIN turma t ON t.id = h.turma_id WHERE t.codigo_turma = '10'"
    ).fetchone()[0] == 6
    obrig = con.execute(
        "SELECT componente_codigo FROM curriculo_componente WHERE tipo = 'obrigatoria' ORDER BY semestre"
    ).fetchall()
    assert [r[0] for r in obrig] == ["CIC0004", "CIC0002"]


def test_json_embrulhado_e_script(tmp_path):
    import json
    from extrator.coleta import importar_json
    dados = json.loads((FIX / "coleta_amostra.json").read_text(encoding="utf-8"))
    dados["departamentos"][0]["turmas"][0]["componente"] = "function jsfcljs(f) {f.submit();}; CIC0002"
    dados["curriculos"] = json.dumps(dados["curriculos"])
    dados["departamentos"] = json.dumps(dados["departamentos"])
    arq = tmp_path / "e.json"
    arq.write_text(json.dumps(dados), encoding="utf-8")
    con = conectar(tmp_path / "t.db")
    gravar_cursos(con, parse_cursos(ler_html(FIX / "cursos_graduacao.htm")))
    assert importar_json(con, arq)["turmas"] == 2
    assert con.execute("SELECT count(*) FROM turma WHERE componente_codigo = 'CIC0002'").fetchone()[0] == 1
