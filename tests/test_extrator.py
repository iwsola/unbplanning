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


def _banco_amostra(tmp_path):
    from extrator.coleta import importar_json
    con = conectar(tmp_path / "t.db")
    gravar_cursos(con, parse_cursos(ler_html(FIX / "cursos_graduacao.htm")))
    importar_json(con, FIX / "coleta_amostra.json")
    return con


def test_importar_requisitos_e_exportar_site(tmp_path):
    import json
    from extrator.coleta import importar_json
    from extrator.site import codigos_para_requisitos, exportar_site
    con = _banco_amostra(tmp_path)
    assert "CIC0002" in codigos_para_requisitos(con)
    req = {"coletado_em": "2026-12-17T00:00:00Z", "requisitos": [
        {"codigo": "CIC0002", "nome": "FUNDAMENTOS TEÓRICOS DA COMPUTAÇÃO",
         "pre_requisitos": "( ( CIC0004 E MAT0025 ) OU ( CIC0007 ) )", "co_requisitos": None,
         "equivalencias": None},
        {"codigo": "CIC0004", "nome": "ALGORITMOS", "pre_requisitos": None},
        {"codigo": "XXX0000", "nao_encontrado": True},
    ]}
    arq = tmp_path / "r.json"
    arq.write_text(json.dumps(req), encoding="utf-8")
    assert importar_json(con, arq)["requisitos"] == 2
    assert "CIC0002" not in codigos_para_requisitos(con)

    cont = exportar_site(con, tmp_path / "site")
    assert cont["curriculos"] == 1
    indice = json.loads((tmp_path / "site" / "indice.json").read_text(encoding="utf-8"))
    cur = indice["cursos"][0]["curriculos"][0]
    dados = json.loads((tmp_path / "site" / "curriculo" / f"{cur['id']}.json").read_text(encoding="utf-8"))
    comp = {c["codigo"]: c for c in dados["componentes"]}
    assert comp["CIC0002"]["pre"].startswith("( ( CIC0004") and comp["CIC0002"]["requisitos_ok"]
    assert comp["CIC0004"]["requisitos_ok"] and comp["CIC0004"]["pre"] is None
    turmas = json.loads((tmp_path / "site" / "turmas.json").read_text(encoding="utf-8"))
    assert turmas and all(t["aulas"] for lista in turmas.values() for t in lista)


def test_grafia():
    from extrator.grafia import Grafia
    g = Grafia(["ÁLGEBRA 1", "HIDRÁULICA", "FÍSICA 1"])
    assert g.corrigir("INTRODUCAO A ALGEBRA LINEAR") == "INTRODUÇÃO À ÁLGEBRA LINEAR"
    assert g.corrigir("INTRODUCAO A SISTEMAS") == "INTRODUÇÃO A SISTEMAS"
    assert g.corrigir("INSTALACOES HIDRAULICAS") == "INSTALAÇÕES HIDRÁULICAS"
    assert g.corrigir("CALCULO NUMERICO") == "CALCULO NUMÉRICO"  # CÁLCULO só vem do vocabulário
    assert g.corrigir("MECANICA DOS FLUIDOS") == "MECÂNICA DOS FLUIDOS"
    assert g.corrigir("ENGENHARIA ELETRONICA") == "ENGENHARIA ELETRÔNICA"
    assert g.corrigir("RELATORIO DE ESTAGIO") == "RELATÓRIO DE ESTAGIO"
    assert g.corrigir("FÍSICA 1") == "FÍSICA 1"


def test_formato_compacto(tmp_path):
    import gzip
    import json
    from extrator.coleta import ler_json
    d = {"nomes": {"CIC0004": ["ALGORITMOS", 90], "MAT0025": ["CALCULO 1", 90]},
         "curs": [[1, 10, 1, "1856/4", "M", "2026.2", 3200, 400, ["CIC0004o1", "MAT0025p"]]]}
    arq = tmp_path / "c.json.gz"
    arq.write_bytes(gzip.compress(json.dumps(d).encode()))
    c = ler_json(arq)["curriculos"][0]
    assert c["curriculo_id"] == 10 and c["ativo"] is True
    assert c["componentes"] == [
        {"codigo": "CIC0004", "nome": "ALGORITMOS", "ch": 90, "tipo": "obrigatoria", "nivel": 1},
        {"codigo": "MAT0025", "nome": "CALCULO 1", "ch": 90, "tipo": "optativa", "nivel": None},
    ]


def test_importar_reservas(tmp_path):
    import json
    from extrator.coleta import importar_json
    from extrator.site import exportar_site
    con = _banco_amostra(tmp_path)
    dados = {"coletado_em": "2026-12-18T00:00:00Z", "reservas": [
        {"id": 1, "componente": "CIC0002", "turma": "01", "ano_periodo": "2026.2", "reservas": [
            {"curso": "CIÊNCIA DA COMPUTAÇÃO/CIC - Bacharelado - Presencial - D", "vagas": 30, "ingressantes": 20, "demais": 10},
            {"curso": "ADMINISTRAÇÃO/ADM - Bacharelado - Presencial - D", "vagas": 0},
            {"curso": "CURSO QUE NÃO EXISTE/XYZ - Bacharelado", "vagas": 5},
        ]},
        {"id": 2, "componente": "XXX0000", "turma": "01", "ano_periodo": "2026.2", "reservas": []},
    ]}
    arq = tmp_path / "res.json"
    arq.write_text(json.dumps(dados), encoding="utf-8")
    assert importar_json(con, arq)["reservas"] == 1
    assert importar_json(con, arq)["reservas"] == 1  # idempotente
    linhas = con.execute("SELECT curso_nome, curso_id, vagas FROM turma_reserva ORDER BY curso_nome").fetchall()
    assert len(linhas) == 3
    assert ("CIÊNCIA DA COMPUTAÇÃO/CIC - Bacharelado - Presencial - D", 414599, 30) in [tuple(r) for r in linhas]
    assert [r[1] for r in linhas if r[0].startswith("CURSO QUE")] == [None]

    exportar_site(con, tmp_path / "site")
    turmas = json.loads((tmp_path / "site" / "turmas.json").read_text(encoding="utf-8"))
    t = next(t for t in turmas["CIC0002"] if t["turma"] == "01")
    assert t["reservas"] == [
        {"curso": 414599, "nome": "CIÊNCIA DA COMPUTAÇÃO", "vagas": 30},
        {"curso": None, "nome": "CURSO QUE NÃO EXISTE", "vagas": 5},
    ]
    assert all("reservas" not in x for lista in turmas.values() for x in lista if x is not t)


def test_importar_reservas_por_curso(tmp_path):
    import json
    from extrator.coleta import importar_json
    from extrator.site import exportar_site
    con = _banco_amostra(tmp_path)
    horario = con.execute(
        "SELECT horario FROM turma WHERE componente_codigo = 'CIC0002' AND codigo_turma = '01'").fetchone()[0]
    dados = {"periodo": "2026.2", "coletado_em": "2026-12-18", "erros": [], "cursos_sem_turmas": [], "reservas": [
        {"curso_codigo": "414599", "curso_nome": "CURSO DE CIÊNCIA DA COMPUTAÇÃO / CIC", "componente": "CIC0002",
         "turma": "01", "horario": f"{horario} (10/08/2026 - 14/12/2026)", "vagas_reservadas": 30, "vagas_total": None},
        {"curso_codigo": "999", "curso_nome": "CURSO DE OUTRA COISA / XYZ", "componente": "CIC0002",
         "turma": "01", "horario": horario, "vagas_reservadas": 5, "vagas_total": None},
        # horário diferente do código da turma: só entra se outra turma tiver esse horário
        {"curso_codigo": "414599", "curso_nome": "X", "componente": "CIC0004", "turma": "10",
         "horario": "7N12", "vagas_reservadas": 9, "vagas_total": None},
        # turma que só aparece na página do curso: é criada com docente e horário da reserva
        {"curso_codigo": "414599", "curso_nome": "X", "componente": "CIC0002", "turma": "77",
         "horario": "6M12 (10/08/2026 - 14/12/2026)", "vagas_reservadas": 4, "vagas_total": None,
         "texto_original": "2026.2 77 FULANA DE TAL 4 6M12 (10/08/2026 - 14/12/2026)"},
    ]}
    arq = tmp_path / "rc.json"
    arq.write_text(json.dumps(dados), encoding="utf-8")
    assert importar_json(con, arq)["reservas"] == 3
    assert importar_json(con, arq)["reservas"] == 3  # retrato do semestre: não acumula
    assert con.execute("SELECT count(*) FROM turma_reserva").fetchone()[0] == 3
    nova = con.execute("SELECT docente, horario, inicio, vagas_ofertadas FROM turma "
                       "WHERE componente_codigo = 'CIC0002' AND codigo_turma = '77'").fetchall()
    assert [tuple(x) for x in nova] == [("FULANA DE TAL", "6M12", "2026-08-10", None)]
    exportar_site(con, tmp_path / "site")
    turmas = json.loads((tmp_path / "site" / "turmas.json").read_text(encoding="utf-8"))
    t = next(t for t in turmas["CIC0002"] if t["turma"] == "01")
    assert t["reservas"] == [
        {"curso": 414599, "nome": "CIÊNCIA DA COMPUTAÇÃO", "vagas": 30},
        {"curso": None, "nome": "OUTRA COISA", "vagas": 5},
    ]
