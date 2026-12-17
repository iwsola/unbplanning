"""Cria o banco SQLite e grava os dados extraídos."""
from __future__ import annotations

import pathlib
import sqlite3

from .cursos import Curso

SCHEMA = pathlib.Path(__file__).with_name("schema.sql")


def conectar(caminho: str | pathlib.Path) -> sqlite3.Connection:
    con = sqlite3.connect(caminho)
    con.execute("PRAGMA foreign_keys = ON")
    con.executescript(SCHEMA.read_text(encoding="utf-8"))
    _migrar(con)
    return con


def _migrar(con: sqlite3.Connection) -> None:
    """Acrescenta colunas novas em bancos criados por versões anteriores."""
    existentes = {r[1] for r in con.execute("PRAGMA table_info(componente)")}
    for col in ("pre_requisitos", "co_requisitos", "equivalencias", "requisitos_coletados_em"):
        if col not in existentes:
            con.execute(f"ALTER TABLE componente ADD COLUMN {col} TEXT")
    con.commit()


def gravar_cursos(con: sqlite3.Connection, cursos: list[Curso]) -> None:
    with con:
        con.executemany(
            "INSERT INTO unidade (sigla, nome) VALUES (?, ?) "
            "ON CONFLICT(sigla) DO UPDATE SET nome = excluded.nome",
            sorted({(c.unidade_sigla, c.unidade_nome) for c in cursos}),
        )
        con.executemany(
            "INSERT INTO curso (id, nome, grau, turno, sede, modalidade, coordenador, unidade_sigla) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET "
            "nome=excluded.nome, grau=excluded.grau, turno=excluded.turno, sede=excluded.sede, "
            "modalidade=excluded.modalidade, coordenador=excluded.coordenador, "
            "unidade_sigla=excluded.unidade_sigla",
            [(c.id, c.nome, c.grau, c.turno, c.sede, c.modalidade, c.coordenador, c.unidade_sigla)
             for c in cursos],
        )
