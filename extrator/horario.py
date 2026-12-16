"""Interpreta o código de horário do SIGAA (ex.: "35T23 6M12")."""
from __future__ import annotations

import re

_BLOCO = re.compile(r"([2-7]+)([MTN])([1-7]+)")


def expandir_horario(codigo: str) -> list[tuple[int, str, int]]:
    """Retorna (dia, turno, aula) para cada aula. 2=segunda ... 7=sábado.

    >>> expandir_horario("35T23")
    [(3, 'T', 2), (3, 'T', 3), (5, 'T', 2), (5, 'T', 3)]
    """
    aulas = []
    for dias, turno, slots in _BLOCO.findall(codigo or ""):
        for d in dias:
            for s in slots:
                aulas.append((int(d), turno, int(s)))
    return sorted(set(aulas))
