-- YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-sql
-- Avaliações de clientes da Zelo (banco D1 "zelo-avaliacoes", vínculo DB no Pages).
-- Fluxo: link único /avaliar -> login Google -> 'pendente' -> o dono decide em /admin/avaliacoes.
-- Datas em milissegundos desde 1970 (UTC).
CREATE TABLE IF NOT EXISTS avaliacoes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  conta_hash  TEXT    NOT NULL UNIQUE,      -- SHA-256 do identificador Google: uma avaliação por conta
  email       TEXT    NOT NULL,             -- só o painel vê; nunca sai na API pública
  nome        TEXT    NOT NULL,
  veiculo     TEXT    NOT NULL DEFAULT '',
  servicos    TEXT    NOT NULL,             -- códigos separados por vírgula (src/features/avaliacoes/servicos.ts)
  nota        INTEGER NOT NULL CHECK (nota BETWEEN 1 AND 5),
  texto       TEXT    NOT NULL,
  foto        BLOB,                         -- foto do Google, só com autorização (até 200 KB)
  foto_tipo   TEXT,
  status      TEXT    NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'recusada')),
  criado_em   INTEGER NOT NULL,
  decidido_em INTEGER
);
CREATE INDEX IF NOT EXISTS avaliacoes_status ON avaliacoes (status, criado_em);
