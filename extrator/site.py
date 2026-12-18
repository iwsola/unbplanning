"""Exporta o banco para os arquivos JSON que o site (pasta site/) lê.

  site/dados/indice.json            cursos, currículos e semestre das turmas
  site/dados/curriculo/<id>.json    disciplinas do currículo, requisitos e turmas

O site é estático: basta servir a pasta site/ (GitHub Pages, por exemplo).
"""
from __future__ import annotations

import json
import pathlib
import re
import sqlite3

from .grafia import Grafia

_COD = re.compile(r"[A-Z]{3}\d{4}")


def _codigos(*exprs: str | None) -> set[str]:
    return {c for e in exprs if e for c in _COD.findall(e)}


def _escrever(caminho: pathlib.Path, obj) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _periodo(con: sqlite3.Connection) -> tuple[int, int] | None:
    return con.execute(
        "SELECT ano, periodo FROM turma GROUP BY ano, periodo ORDER BY ano DESC, periodo DESC LIMIT 1"
    ).fetchone()


def exportar_site(con: sqlite3.Connection, destino: str | pathlib.Path) -> dict[str, int]:
    destino = pathlib.Path(destino)
    con.row_factory = sqlite3.Row
    periodo = _periodo(con)
    ano, per = periodo if periodo else (None, None)

    cursos = []
    for c in con.execute(
        "SELECT c.* FROM curso c WHERE EXISTS (SELECT 1 FROM curriculo r WHERE r.curso_id = c.id) "
        "ORDER BY c.nome, c.turno, c.id"
    ):
        curriculos = [
            {"id": r["id"], "codigo": r["codigo"], "ativo": bool(r["ativo"]), "matriz": r["matriz"],
             "vigor": r["vigor"], "semestres": r["semestres"] or 0,
             "ch_total": r["ch_total_minima"], "ch_optativa": r["ch_optativa_minima"]}
            for r in con.execute(
                "SELECT r.*, (SELECT max(semestre) FROM curriculo_componente cc WHERE cc.curriculo_id = r.id) "
                "AS semestres FROM curriculo r WHERE r.curso_id = ? ORDER BY r.ativo DESC, r.vigor DESC",
                (c["id"],),
            )
        ]
        cursos.append({"id": c["id"], "nome": c["nome"], "grau": c["grau"], "turno": c["turno"],
                       "sede": c["sede"], "curriculos": curriculos})

    grafia = Grafia([r[0] for r in con.execute("SELECT nome FROM componente")])
    n_curr = 0
    for curso in cursos:
        for cur in curso["curriculos"]:
            _exportar_curriculo(con, destino, cur["id"], grafia)
            n_curr += 1

    # Turmas do semestre num arquivo só (carregado uma vez pelo site), em vez de
    # repetidas em cada currículo.
    codigos = [r[0] for r in con.execute("SELECT DISTINCT componente_codigo FROM curriculo_componente")]
    _escrever(destino / "turmas.json", _turmas(con, codigos, ano, per))

    _escrever(destino / "indice.json", {"ano": ano, "periodo": per, "cursos": cursos})
    return {"cursos": len(cursos), "curriculos": n_curr}


def _nome_curso(con: sqlite3.Connection, cid: int | None, bruto: str) -> str:
    """Nome curto do curso para o aviso de reserva; com turno quando há cursos de mesmo nome."""
    if cid is not None:
        row = con.execute("SELECT nome, turno, sede FROM curso WHERE id = ?", (cid,)).fetchone()
        if row:
            nome, turno, sede = row
            mesmos = con.execute("SELECT count(*) FROM curso WHERE nome = ?", (nome,)).fetchone()[0]
            extra = [x.lower() for x in (turno, sede if sede and sede != "BRASÍLIA" else None) if x and mesmos > 1]
            return f"{nome} ({', '.join(extra)})" if extra else nome
    bruto = re.sub(r"\s*\[\d+\]$", "", bruto)
    return re.sub(r"^CURSO DE\s+", "", bruto.split("/")[0]).strip(" -")


def _turmas(con: sqlite3.Connection, codigos: list[str], ano, per) -> dict[str, list[dict]]:
    if not codigos or ano is None:
        return {}
    quero = set(codigos)
    saida: dict[str, list[dict]] = {}
    for t in con.execute(
        "SELECT * FROM turma WHERE ano = ? AND periodo = ? ORDER BY componente_codigo, codigo_turma",
        (ano, per),
    ):
        if t["componente_codigo"] not in quero:
            continue
        aulas = [f"{d}{tn}{a}" for d, tn, a in con.execute(
            "SELECT dia, turno, aula FROM turma_horario WHERE turma_id = ? ORDER BY dia, turno, aula", (t["id"],))]
        item = {
            "turma": t["codigo_turma"], "docente": t["docente"], "horario": t["horario"], "aulas": aulas,
            "local": t["local"], "vagas": t["vagas_ofertadas"], "ocupadas": t["vagas_ocupadas"],
        }
        reservas = [
            {"curso": cid, "nome": _nome_curso(con, cid, nome), "vagas": vagas}
            for nome, cid, vagas in con.execute(
                "SELECT curso_nome, curso_id, vagas FROM turma_reserva WHERE turma_id = ? AND vagas > 0 "
                "ORDER BY vagas DESC, curso_nome", (t["id"],))
        ]
        if reservas:
            item["reservas"] = reservas
        saida.setdefault(t["componente_codigo"], []).append(item)
    return saida


def _exportar_curriculo(con: sqlite3.Connection, destino: pathlib.Path, cid: int, grafia: Grafia) -> None:
    linhas = con.execute(
        "SELECT cc.tipo, cc.semestre, c.* FROM curriculo_componente cc "
        "JOIN componente c ON c.codigo = cc.componente_codigo WHERE cc.curriculo_id = ? "
        "ORDER BY cc.tipo, cc.semestre, c.codigo",
        (cid,),
    ).fetchall()
    codigos = [r["codigo"] for r in linhas]
    no_curriculo = set(codigos)

    componentes = []
    citados: set[str] = set()
    for r in linhas:
        citados |= _codigos(r["pre_requisitos"], r["co_requisitos"], r["equivalencias"])
        componentes.append({
            "codigo": r["codigo"], "nome": grafia.corrigir(r["nome"]), "ch": r["carga_horaria"], "tipo": r["tipo"],
            "semestre": r["semestre"],
            "pre": r["pre_requisitos"], "co": r["co_requisitos"], "equiv": r["equivalencias"],
            "requisitos_ok": r["requisitos_coletados_em"] is not None,
        })

    # Nomes de disciplinas citadas em requisitos que não estão no currículo.
    fora = sorted(citados - no_curriculo)
    nomes = {}
    if fora:
        marc = ",".join("?" * len(fora))
        nomes = {r["codigo"]: grafia.corrigir(r["nome"]) for r in con.execute(
            f"SELECT codigo, nome FROM componente WHERE codigo IN ({marc})", fora)}
    _escrever(destino / "curriculo" / f"{cid}.json", {"id": cid, "componentes": componentes, "outros": nomes})


# Departamentos coletados primeiro (TI, engenharias e exatas, prioridade do projeto).
PRIORIDADE_DEPTOS = ("CIC", "ENE", "ENM", "ENC", "EPR", "FGA", "MAT", "EST", "FIS", "IQD", "QUI", "GEO", "ENQ", "FTD", "FAU")


def codigos_para_requisitos(con: sqlite3.Connection, todos: bool = False) -> list[str]:
    """Disciplinas cujos requisitos ainda faltam: obrigatórias e optativas com turma no semestre.

    Ordem: primeiro as que têm turma no semestre (são as que a pessoa vai escolher),
    dentro disso os departamentos de PRIORIDADE_DEPTOS, depois o resto por código.
    """
    filtro = "" if todos else "AND c.requisitos_coletados_em IS NULL"
    linhas = con.execute(
        "SELECT DISTINCT c.codigo, EXISTS (SELECT 1 FROM turma t WHERE t.componente_codigo = c.codigo) AS ofertada "
        "FROM componente c JOIN curriculo_componente cc ON cc.componente_codigo = c.codigo "
        "WHERE (cc.tipo = 'obrigatoria' OR EXISTS (SELECT 1 FROM turma t WHERE t.componente_codigo = c.codigo)) "
        f"{filtro}"
    ).fetchall()
    prio = {d: i for i, d in enumerate(PRIORIDADE_DEPTOS)}
    linhas.sort(key=lambda r: (-r[1], prio.get(r[0][:3], len(prio)), r[0]))
    return [r[0] for r in linhas]
