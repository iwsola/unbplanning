"""Importa o JSON gerado pelo coletor do navegador (coletor/coletor.js)."""
from __future__ import annotations

import gzip
import json
import pathlib
import re
import sqlite3

from .horario import expandir_horario


def _data(br: str | None) -> str | None:
    if not br:
        return None
    d, m, a = br.split("/")
    return f"{a}-{m}-{d}"


def _componente(con: sqlite3.Connection, codigo: str, nome: str, ch: int | None) -> None:
    con.execute(
        "INSERT INTO componente (codigo, nome, carga_horaria, unidade_sigla) VALUES (?, ?, ?, NULL) "
        "ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome, "
        "carga_horaria = COALESCE(excluded.carga_horaria, componente.carga_horaria)",
        (codigo, nome, ch),
    )


_CODIGO = re.compile(r"([A-Z]{3}\d{4})\s*$")


def _desembrulhar(v):
    """Listas que vieram como texto JSON (o Prototype.js do SIGAA altera o JSON.stringify)."""
    if isinstance(v, str) and v[:1] in "[{":
        try:
            v = json.loads(v)
        except json.JSONDecodeError:
            return v
    if isinstance(v, list):
        return [_desembrulhar(x) for x in v]
    if isinstance(v, dict):
        return {k: _desembrulhar(x) for k, x in v.items()}
    return v


def _codigo_componente(bruto: str) -> str | None:
    """O primeiro agrupador da tabela pode vir com texto de script antes do código."""
    m = _CODIGO.search(bruto or "")
    return m.group(1) if m else None


_TIPOS = {"o": "obrigatoria", "p": "optativa", "c": "complementar"}


def _expandir_compacto(d: dict) -> dict:
    """Formato compacto do coletor: {nomes: {codigo: [nome, ch]}, curs: [[curso, id, ativo, codigo,
    matriz, vigor, ch_total, ch_opt, ["CIC0004o1", "MAT0025p", ...]], ...]}."""
    curriculos = []
    for curso, cid, ativo, codigo, matriz, vigor, ch_tot, ch_opt, comps in d["curs"]:
        lista = []
        for item in comps:
            cod, tipo, nivel = item[:7], item[7], item[8:]
            nome, ch = d["nomes"][cod]
            lista.append({"codigo": cod, "nome": nome, "ch": ch, "tipo": _TIPOS.get(tipo, tipo),
                          "nivel": int(nivel) if nivel else None})
        curriculos.append({"curso_id": curso, "curriculo_id": cid, "ativo": bool(ativo), "codigo": codigo,
                           "matriz": matriz, "vigor": vigor, "ch_total_minima": ch_tot,
                           "ch_optativa_minima": ch_opt, "componentes": lista})
    return {"curriculos": curriculos, "departamentos": []}


def ler_json(caminho: str | pathlib.Path) -> dict:
    bruto = pathlib.Path(caminho).read_bytes()
    if bruto[:2] == b"\x1f\x8b":  # .json.gz
        bruto = gzip.decompress(bruto)
    dados = _desembrulhar(json.loads(bruto.decode("utf-8")))
    return _expandir_compacto(dados) if "curs" in dados else dados


def importar_json(con: sqlite3.Connection, caminho: str | pathlib.Path) -> dict[str, int]:
    dados = ler_json(caminho)
    cont = {"curriculos": 0, "componentes_curriculo": 0, "turmas": 0}
    if "requisitos" in dados:
        cont["requisitos"] = importar_requisitos(con, dados)
    with con:
        for c in dados.get("curriculos", []):
            if not c.get("curriculo_id"):
                continue
            con.execute(
                "INSERT INTO curriculo (id, curso_id, codigo, ativo, matriz, vigor, ch_total_minima, ch_optativa_minima) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET curso_id=excluded.curso_id, "
                "codigo=excluded.codigo, ativo=excluded.ativo, matriz=excluded.matriz, vigor=excluded.vigor, "
                "ch_total_minima=excluded.ch_total_minima, ch_optativa_minima=excluded.ch_optativa_minima",
                (c["curriculo_id"], c["curso_id"], c["codigo"], int(c["ativo"]), c.get("matriz"),
                 c.get("vigor"), c.get("ch_total_minima"), c.get("ch_optativa_minima")),
            )
            con.execute("DELETE FROM curriculo_componente WHERE curriculo_id = ?", (c["curriculo_id"],))
            for comp in c["componentes"]:
                _componente(con, comp["codigo"], comp["nome"], comp.get("ch"))
                con.execute(
                    "INSERT OR REPLACE INTO curriculo_componente (curriculo_id, componente_codigo, tipo, semestre) "
                    "VALUES (?, ?, ?, ?)",
                    (c["curriculo_id"], comp["codigo"], comp["tipo"], comp.get("nivel")),
                )
                cont["componentes_curriculo"] += 1
            cont["curriculos"] += 1

        for dep in dados.get("departamentos", []):
            con.execute(
                "INSERT INTO departamento (id, nome) VALUES (?, ?) "
                "ON CONFLICT(id) DO UPDATE SET nome = excluded.nome",
                (dep["depto_id"], dep.get("depto") or str(dep["depto_id"])),
            )
            for t in dep["turmas"]:
                codigo = _codigo_componente(t["componente"])
                if not codigo:
                    continue
                t["componente"] = codigo
                ano, per = (int(x) for x in t["ano_periodo"].split("."))
                _componente(con, codigo, t["nome"], None)
                cur = con.execute(
                    "INSERT INTO turma (componente_codigo, departamento_id, ano, periodo, codigo_turma, docente, "
                    "horario, inicio, fim, local, vagas_ofertadas, vagas_ocupadas) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                    "ON CONFLICT(componente_codigo, ano, periodo, codigo_turma) DO UPDATE SET "
                    "departamento_id=excluded.departamento_id, docente=excluded.docente, horario=excluded.horario, "
                    "inicio=excluded.inicio, fim=excluded.fim, local=excluded.local, "
                    "vagas_ofertadas=excluded.vagas_ofertadas, vagas_ocupadas=excluded.vagas_ocupadas "
                    "RETURNING id",
                    (t["componente"], dep["depto_id"], ano, per, t["turma"], t.get("docente"), t.get("horario"),
                     _data(t.get("inicio")), _data(t.get("fim")), t.get("local"),
                     t.get("vagas_ofertadas"), t.get("vagas_ocupadas")),
                )
                turma_id = cur.fetchone()[0]
                con.execute("DELETE FROM turma_horario WHERE turma_id = ?", (turma_id,))
                con.executemany(
                    "INSERT INTO turma_horario (turma_id, dia, turno, aula) VALUES (?, ?, ?, ?)",
                    [(turma_id, d, tn, a) for d, tn, a in expandir_horario(t.get("horario") or "")],
                )
                cont["turmas"] += 1
    return cont


def importar_requisitos(con: sqlite3.Connection, dados: dict, coletado_em: str | None = None) -> int:
    """Grava pré-requisitos, co-requisitos e equivalências (coletor: SIGAA.coletarRequisitos)."""
    quando = coletado_em or dados.get("coletado_em") or ""
    n = 0
    with con:
        for r in dados.get("requisitos", []):
            if not r.get("codigo") or r.get("nao_encontrado"):
                continue
            _componente(con, r["codigo"], r.get("nome") or r["codigo"], None)
            con.execute(
                "UPDATE componente SET pre_requisitos = ?, co_requisitos = ?, equivalencias = ?, "
                "requisitos_coletados_em = ? WHERE codigo = ?",
                (r.get("pre_requisitos"), r.get("co_requisitos"), r.get("equivalencias"), quando, r["codigo"]),
            )
            n += 1
    return n
