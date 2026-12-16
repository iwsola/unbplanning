"""Lê a página salva "Consulta de Cursos - GRADUAÇÃO" do SIGAA."""
from __future__ import annotations

import re
from dataclasses import dataclass

from bs4 import BeautifulSoup


@dataclass
class Curso:
    id: int
    nome: str
    grau: str
    turno: str
    sede: str
    modalidade: str
    coordenador: str
    unidade_sigla: str
    unidade_nome: str


def _txt(el) -> str:
    return " ".join(el.get_text(" ", strip=True).split())


def parse_cursos(html: str) -> list[Curso]:
    soup = BeautifulSoup(html, "html.parser")
    tabela = next(t for t in soup.find_all("table")
                  if t.caption and "Cursos" in t.caption.get_text())
    cursos: list[Curso] = []
    sigla = nome_unidade = ""
    for tr in tabela.tbody.find_all("tr"):
        sub = tr.find("td", class_="subFormulario")
        if sub:
            texto = _txt(sub)  # "CIC - DEPTO CIÊNCIAS DA COMPUTAÇÃO"
            sigla, _, nome_unidade = (p.strip() for p in texto.partition(" - "))
            continue
        tds = tr.find_all("td", recursive=False)
        link = tr.find("a", href=re.compile(r"portal\.jsf\?id=\d+"))
        if len(tds) < 7 or not link:
            continue
        cid = int(re.search(r"id=(\d+)", link["href"]).group(1))
        nome, grau, turno, sede, modalidade, _grau2, coord = (_txt(td) for td in tds[:7])
        cursos.append(Curso(cid, nome, grau, turno, sede, modalidade, coord,
                            sigla, nome_unidade))
    return cursos
