"""Importa o JSON gerado pelo coletor do navegador (coletor/coletor.js)."""
from __future__ import annotations

import gzip
import json
import pathlib
import re
import sqlite3
import unicodedata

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
    if "reservas" in dados:
        cont["reservas"] = importar_reservas(con, dados)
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


def _norm(s: str | None) -> str:
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().upper()


def _mapa_cursos(con: sqlite3.Connection) -> tuple[dict[str, int], dict[str, set[int]]]:
    """Matriz curricular -> curso, e nome do curso -> cursos (para nomes sem matriz)."""
    por_matriz: dict[str, int] = {}
    for matriz, cid in con.execute("SELECT matriz, curso_id FROM curriculo WHERE matriz IS NOT NULL"):
        por_matriz[_norm(matriz)] = cid
    por_nome: dict[str, set[int]] = {}
    for cid, nome in con.execute("SELECT id, nome FROM curso"):
        por_nome.setdefault(_norm(nome), set()).add(cid)
    return por_matriz, por_nome


def curso_da_reserva(texto: str, por_matriz: dict[str, int], por_nome: dict[str, set[int]]) -> int | None:
    """Acha o curso de uma linha de reserva do SIGAA; None se for ambíguo."""
    t = _norm(texto)
    if t in por_matriz:
        return por_matriz[t]
    # Às vezes vem com sufixos (ex.: "- 20092") ou sem o turno no fim.
    for matriz, cid in por_matriz.items():
        if t.startswith(matriz) or (len(t) > 15 and matriz.startswith(t)):
            return cid
    nome = t.split("/")[0].strip()
    ids = por_nome.get(nome, set())
    return next(iter(ids)) if len(ids) == 1 else None


def _achar_turma(con: sqlite3.Connection, comp: str, turma: str, ano: int, per: int, horario: str | None):
    """Id da turma; se o horário informado não bate, tenta a turma do mesmo componente com esse horário."""
    row = con.execute(
        "SELECT id, horario FROM turma WHERE componente_codigo = ? AND ano = ? AND periodo = ? AND codigo_turma = ?",
        (comp, ano, per, turma),
    ).fetchone()
    h = re.sub(r"\s*\(.*?\)", "", horario or "").strip()
    if row and (not h or (row[1] or "") == h):
        return row[0]
    if h:
        mesmos = con.execute(
            "SELECT id FROM turma WHERE componente_codigo = ? AND ano = ? AND periodo = ? AND horario = ?",
            (comp, ano, per, h),
        ).fetchall()
        if len(mesmos) == 1:
            return mesmos[0][0]
        return None
    return row[0] if row else None


def _turma_da_reserva(con: sqlite3.Connection, r: dict, ano: int, per: int) -> int | None:
    """Cria a turma que só aparece na página Turmas do curso.

    A lista pública geral de turmas (turmas/listar.jsf) não mostra algumas turmas que a página
    de cada curso mostra com vagas reservadas. Sem a turma no banco, a reserva se perderia.
    Só cria quando o código da turma ainda não existe e a disciplina já é conhecida; vagas e
    local ficam vazios até uma coleta da lista geral trazer a turma."""
    comp, turma = r["componente"], str(r["turma"])
    if con.execute(
        "SELECT 1 FROM turma WHERE componente_codigo = ? AND ano = ? AND periodo = ? AND codigo_turma = ?",
        (comp, ano, per, turma),
    ).fetchone() or not con.execute("SELECT 1 FROM componente WHERE codigo = ?", (comp,)).fetchone():
        return None
    bruto = r.get("horario") or ""
    horario = re.sub(r"\s*\(.*?\)", "", bruto).strip()
    if not horario:
        return None
    datas = re.search(r"(\d{2}/\d{2}/\d{4}) - (\d{2}/\d{2}/\d{4})", bruto)
    # texto_original: "2027.1 03 NOME DO DOCENTE 15 35T45 (15/03/2027 - 16/07/2027)"
    m = re.match(r"^\d{4}\.\d\s+\S+\s+(.*?)\s+\d+\s+[2-7]+[MTN]", r.get("texto_original") or "")
    dep = con.execute(
        "SELECT departamento_id FROM turma WHERE componente_codigo = ? AND departamento_id IS NOT NULL "
        "ORDER BY ano DESC, periodo DESC LIMIT 1", (comp,),
    ).fetchone()
    cur = con.execute(
        "INSERT INTO turma (componente_codigo, departamento_id, ano, periodo, codigo_turma, docente, horario, "
        "inicio, fim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
        (comp, dep[0] if dep else None, ano, per, turma, m.group(1) if m else None, horario,
         _data(datas.group(1)) if datas else None, _data(datas.group(2)) if datas else None),
    )
    tid = cur.fetchone()[0]
    con.executemany(
        "INSERT INTO turma_horario (turma_id, dia, turno, aula) VALUES (?, ?, ?, ?)",
        [(tid, d, tn, a) for d, tn, a in expandir_horario(horario)],
    )
    return tid


def importar_reservas_por_curso(con: sqlite3.Connection, dados: dict) -> int:
    """Formato da coleta pelas páginas públicas dos cursos (Ensino > Turmas):
    {periodo: "2027.1", reservas: [{curso_codigo, curso_nome, componente, turma, horario, vagas_reservadas}]}.
    É um retrato completo do semestre: apaga as reservas antigas do período antes de gravar.
    Devolve quantas linhas foram gravadas."""
    ano, per = (int(x) for x in str(dados["periodo"]).split("."))
    cursos = {r[0] for r in con.execute("SELECT id FROM curso")}
    n = 0
    with con:
        con.execute(
            "DELETE FROM turma_reserva WHERE turma_id IN (SELECT id FROM turma WHERE ano = ? AND periodo = ?)",
            (ano, per),
        )
        for r in dados["reservas"]:
            vagas = r.get("vagas_reservadas")
            if not r.get("componente") or not r.get("turma") or not vagas:
                continue
            tid = _achar_turma(con, r["componente"], str(r["turma"]), ano, per, r.get("horario"))
            if tid is None:
                tid = _turma_da_reserva(con, r, ano, per)
                if tid is None:
                    continue
            cid = int(r["curso_codigo"]) if str(r.get("curso_codigo", "")).isdigit() else None
            # O id entra no nome para dois cursos de mesmo nome (ex.: diurno e noturno) não se misturarem.
            nome = f"{r.get('curso_nome') or '?'} [{cid}]" if cid else (r.get("curso_nome") or "?")
            con.execute(
                "INSERT INTO turma_reserva (turma_id, curso_nome, curso_id, vagas) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(turma_id, curso_nome) DO UPDATE SET vagas = excluded.vagas",
                (tid, nome, cid if cid in cursos else None, int(vagas)),
            )
            n += 1
    return n


def importar_reservas(con: sqlite3.Connection, dados: dict) -> int:
    """Grava vagas reservadas por curso (coletor: SIGAA.coletarReservas)."""
    if "periodo" in dados and any("curso_codigo" in r for r in dados.get("reservas", [])):
        return importar_reservas_por_curso(con, dados)
    por_matriz, por_nome = _mapa_cursos(con)
    n = 0
    with con:
        for t in dados.get("reservas", []):
            if not t.get("componente") or not t.get("turma") or not t.get("ano_periodo"):
                continue
            ano, per = (int(x) for x in str(t["ano_periodo"]).split("."))
            row = con.execute(
                "SELECT id FROM turma WHERE componente_codigo = ? AND ano = ? AND periodo = ? AND codigo_turma = ?",
                (t["componente"], ano, per, t["turma"]),
            ).fetchone()
            if not row:
                continue
            con.execute("DELETE FROM turma_reserva WHERE turma_id = ?", (row[0],))
            for r in t.get("reservas") or []:
                if not r.get("curso"):
                    continue
                con.execute(
                    "INSERT OR REPLACE INTO turma_reserva (turma_id, curso_nome, curso_id, vagas, ingressantes, demais) "
                    "VALUES (?, ?, ?, ?, ?, ?)",
                    (row[0], r["curso"], curso_da_reserva(r["curso"], por_matriz, por_nome),
                     r.get("vagas"), r.get("ingressantes"), r.get("demais")),
                )
            n += 1
    return n
