-- Banco de dados da grade horária (SQLite)

CREATE TABLE IF NOT EXISTS unidade (
    sigla TEXT PRIMARY KEY,          -- ex.: CIC
    nome  TEXT NOT NULL              -- ex.: DEPTO CIÊNCIAS DA COMPUTAÇÃO
);

CREATE TABLE IF NOT EXISTS curso (
    id           INTEGER PRIMARY KEY, -- id do curso no SIGAA (portal.jsf?id=...)
    nome         TEXT NOT NULL,
    grau         TEXT,                -- Bacharelado, Licenciatura...
    turno        TEXT,                -- DIURNO, NOTURNO...
    sede         TEXT,                -- BRASÍLIA, GAMA, CEILÂNDIA, PLANALTINA
    modalidade   TEXT,                -- Presencial, A Distância
    coordenador  TEXT,
    unidade_sigla TEXT REFERENCES unidade(sigla)
);

CREATE TABLE IF NOT EXISTS curriculo (
    id        INTEGER PRIMARY KEY,    -- id da estrutura curricular no SIGAA
    curso_id  INTEGER NOT NULL REFERENCES curso(id),
    codigo    TEXT NOT NULL,          -- ex.: 1856/4
    ativo     INTEGER NOT NULL DEFAULT 1,
    matriz    TEXT,                   -- ex.: CIÊNCIA DA COMPUTAÇÃO/CIC - Bacharelado - Presencial - D
    vigor     TEXT,                   -- período de entrada em vigor, ex.: 2026.2
    ch_total_minima    INTEGER,
    ch_optativa_minima INTEGER
);

CREATE TABLE IF NOT EXISTS componente (
    codigo         TEXT PRIMARY KEY,  -- ex.: CIC0004
    nome           TEXT NOT NULL,
    carga_horaria  INTEGER,
    unidade_sigla  TEXT REFERENCES unidade(sigla),
    -- Expressões do SIGAA, ex.: "( CIC0004 E MAT0025 ) OU ( CIC0007 )". NULL = não coletado.
    pre_requisitos TEXT,
    co_requisitos  TEXT,
    equivalencias  TEXT,
    requisitos_coletados_em TEXT      -- preenchido quando os requisitos foram coletados (mesmo sem nenhum)
);

CREATE TABLE IF NOT EXISTS curriculo_componente (
    curriculo_id      INTEGER NOT NULL REFERENCES curriculo(id),
    componente_codigo TEXT NOT NULL REFERENCES componente(codigo),
    tipo              TEXT NOT NULL CHECK (tipo IN ('obrigatoria', 'optativa', 'complementar')),
    semestre          INTEGER,        -- nível/semestre sugerido (obrigatórias)
    PRIMARY KEY (curriculo_id, componente_codigo)
);

CREATE TABLE IF NOT EXISTS departamento (
    id   INTEGER PRIMARY KEY,         -- id do dropdown de turmas no SIGAA
    nome TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS turma (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    componente_codigo TEXT NOT NULL REFERENCES componente(codigo),
    departamento_id   INTEGER REFERENCES departamento(id),
    ano               INTEGER NOT NULL,
    periodo           INTEGER NOT NULL,
    codigo_turma      TEXT NOT NULL,  -- ex.: 01, A
    docente           TEXT,
    horario           TEXT,           -- código SIGAA, ex.: 35T23
    inicio            TEXT,           -- início das aulas (AAAA-MM-DD)
    fim               TEXT,
    local             TEXT,
    vagas_ofertadas   INTEGER,
    vagas_ocupadas    INTEGER,
    UNIQUE (componente_codigo, ano, periodo, codigo_turma)
);

-- Horário "explodido": uma linha por dia/turno/aula, para checar conflitos.
CREATE TABLE IF NOT EXISTS turma_horario (
    turma_id INTEGER NOT NULL REFERENCES turma(id) ON DELETE CASCADE,
    dia      INTEGER NOT NULL,        -- 2=segunda ... 7=sábado
    turno    TEXT NOT NULL CHECK (turno IN ('M', 'T', 'N')),
    aula     INTEGER NOT NULL,        -- posição da aula no turno (1..6)
    PRIMARY KEY (turma_id, dia, turno, aula)
);

-- Vagas reservadas por curso (painel da turma na área logada do SIGAA).
CREATE TABLE IF NOT EXISTS turma_reserva (
    turma_id     INTEGER NOT NULL REFERENCES turma(id) ON DELETE CASCADE,
    curso_nome   TEXT NOT NULL,        -- como o SIGAA escreve, ex.: ENGENHARIA DE COMPUTAÇÃO/CIC - Bacharelado - Presencial - D
    curso_id     INTEGER REFERENCES curso(id),  -- NULL quando não deu para identificar o curso
    vagas        INTEGER,
    ingressantes INTEGER,
    demais       INTEGER,
    PRIMARY KEY (turma_id, curso_nome)
);
