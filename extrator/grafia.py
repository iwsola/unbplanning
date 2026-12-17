"""Corrige a acentuação dos nomes de disciplinas vindos do SIGAA.

Disciplinas antigas foram cadastradas sem acento ("INTRODUCAO A ALGEBRA LINEAR").
A correção é só para exibição: o banco guarda o nome como veio do SIGAA.

1. Vocabulário: se a mesma palavra aparece acentuada em outros nomes do banco
   ("ÁLGEBRA" em outra disciplina), usa essa forma.
2. Regras de terminação para palavras que nunca aparecem acentuadas:
   -CAO -> -ÇÃO, -ENCIA -> -ÊNCIA, -AVEL -> -ÁVEL, proparoxítonas em -ICA/-ICO...
3. Exceções conhecidas (palavras certas sem acento) e "INTRODUÇÃO A" -> "INTRODUÇÃO À".
"""
from __future__ import annotations

import collections
import re
import unicodedata

_PALAVRA = re.compile(r"[A-ZÀ-Ý]+")
_VOGAIS = "AEIOU"

# Palavras que estão certas sem acento (o vocabulário ou as regras errariam).
SEM_ACENTO = {
    "ENERGIA", "FLUIDOS", "FLUIDO", "LINEARES", "LINEAR", "VOO", "A", "E", "O", "AO", "AOS", "DA", "DE", "DO",
    "AS", "OS", "EM", "NA", "NO", "UM", "UMA", "COMO", "PARA", "POR", "SEM", "SOB",
}
# Correções manuais que as regras não cobrem.
MANUAL = {
    "ORGAO": "ÓRGÃO", "ORGAOS": "ÓRGÃOS", "ATE": "ATÉ", "MAE": "MÃE", "PAIS": "PAÍS", "SAUDE": "SAÚDE",
    "GENERO": "GÊNERO", "GENEROS": "GÊNEROS", "INDIGENA": "INDÍGENA", "INDIGENAS": "INDÍGENAS",
    "CODIGO": "CÓDIGO", "CODIGOS": "CÓDIGOS", "PERIODO": "PERÍODO", "MODULO": "MÓDULO", "MODULOS": "MÓDULOS",
    "TOPICO": "TÓPICO", "TOPICOS": "TÓPICOS", "ESPECIFICO": "ESPECÍFICO",
    "ESPECIFICOS": "ESPECÍFICOS", "ESPECIFICA": "ESPECÍFICA", "ESPECIFICAS": "ESPECÍFICAS", "UNICO": "ÚNICO",
    "MAXIMO": "MÁXIMO", "MINIMO": "MÍNIMO", "OTIMO": "ÓTIMO", "OTIMA": "ÓTIMA", "LIQUIDO": "LÍQUIDO",
    "LIQUIDOS": "LÍQUIDOS", "SOLIDA": "SÓLIDA", "SOLIDAS": "SÓLIDAS", "ARVORE": "ÁRVORE", "ARVORES": "ÁRVORES",
    "ULTIMO": "ÚLTIMO", "PROPRIO": "PRÓPRIO", "OLEO": "ÓLEO", "OLEOS": "ÓLEOS", "AGUA": "ÁGUA",
    "OTICA": "ÓTICA", "OTICAS": "ÓTICAS", "AGRARIA": "AGRÁRIA", "AGRARIAS": "AGRÁRIAS", "VIARIA": "VIÁRIA",
    "COMUNITARIA": "COMUNITÁRIA", "COMUNITARIAS": "COMUNITÁRIAS", "DOCUMENTARIA": "DOCUMENTÁRIA",
    "AREA": "ÁREA", "AREAS": "ÁREAS", "IMOVEIS": "IMÓVEIS", "MOVEIS": "MÓVEIS", "PORTATEIS": "PORTÁTEIS",
}


def sem_acento(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def _acentuar_vogal(v: str, seguinte: str) -> str:
    """Acento agudo, ou circunflexo para A/E/O antes de M/N (DINÂMICA, ELETRÔNICA, ACADÊMICA)."""
    if seguinte in "MN" and v in "AEO":
        return {"A": "Â", "E": "Ê", "O": "Ô"}[v]
    return {"A": "Á", "E": "É", "I": "Í", "O": "Ó", "U": "Ú"}[v]


def _proparoxitona(p: str) -> str | None:
    """-ICA/-ICO(S): acento na vogal antes da consoante que precede o I (MECÂNICA, PLÁSTICO)."""
    m = re.match(r"^(.*?)([AEIOU])([^AEIOU]+)(IC[AO]S?)$", p)
    if not m or len(p) < 6:
        return None
    ini, v, cons, fim = m.groups()
    if ini and ini[-1] in _VOGAIS and v in "IU":  # ditongo (ex.: "AUTICA") — não arriscar
        return None
    return ini + _acentuar_vogal(v, cons[0]) + cons + fim


def _por_regra(p: str) -> str | None:
    if p in MANUAL:
        return MANUAL[p]
    if p in SEM_ACENTO or len(p) < 4:
        return None
    if p.endswith(("CAO", "COES")):
        return re.sub(r"C(AO|OES)$", lambda m: "ÇÃO" if m.group(1) == "AO" else "ÇÕES", p)
    if p.endswith("SAO"):
        return p[:-2] + "ÃO"  # EXPRESSÃO, DIMENSÃO, FUSÃO
    if p.endswith("SOES"):
        return p[:-3] + "ÕES"
    m = re.search(r"(EN|AN)(CIAS?)$", p)
    if m:
        return p[: m.start()] + ("ÊN" if m.group(1) == "EN" else "ÂN") + m.group(2)
    m = re.search(r"([AO])(RIOS?)$", p)  # só masculino: -ARIA pode ser ENGENHARIA
    if m and len(p) > 6:
        return p[: m.start()] + ("Á" if m.group(1) == "A" else "Ó") + m.group(2)
    m = re.search(r"([AIO])(VEL|VEIS)$", p)
    if m:
        return p[: m.start()] + {"A": "Á", "I": "Í", "O": "Ó"}[m.group(1)] + m.group(2)
    if re.search(r"IC[AO]S?$", p):
        return _proparoxitona(p)
    return None


class Grafia:
    def __init__(self, nomes: list[str]):
        cont = collections.Counter(w for n in nomes for w in _PALAVRA.findall((n or "").upper()))
        formas: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
        for w, k in cont.items():
            if w != sem_acento(w):
                formas[sem_acento(w)][w] += k
        self.vocab = {base: c.most_common(1)[0][0] for base, c in formas.items()}

    def palavra(self, p: str) -> str:
        if p != sem_acento(p):
            return p  # já tem acento
        if p in SEM_ACENTO and p not in MANUAL:
            return p
        if p in MANUAL:
            return MANUAL[p]
        if p in self.vocab and len(p) > 2:
            return self.vocab[p]
        if p.endswith("S") and p[:-1] in self.vocab and len(p) > 3:
            return self.vocab[p[:-1]] + "S"  # HIDRAULICAS -> HIDRÁULICAS
        return _por_regra(p) or p

    def corrigir(self, nome: str | None) -> str | None:
        if not nome:
            return nome
        s = _PALAVRA.sub(lambda m: self.palavra(m.group(0)), nome.upper())
        # "INTRODUÇÃO A ÁLGEBRA" -> "INTRODUÇÃO À ÁLGEBRA" (crase antes de substantivo feminino)
        s = re.sub(r"\b(INTRODUÇÃO|APLICADAS?|APLICADOS?|APLICAÇÕES) A (?=[A-ZÀ-Ý]+[^S\W](\s|$))", r"\1 À ", s)
        return s
