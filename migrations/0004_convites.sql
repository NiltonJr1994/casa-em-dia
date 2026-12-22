-- Versão 0.4: link de convite criado pelo administrador. Vale uma vez; quem se cadastra por ele entra sem aprovação.
CREATE TABLE convites (
  token TEXT PRIMARY KEY,                  -- guardado embaralhado, como as sessões
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  criado_por INTEGER NOT NULL REFERENCES usuarios(id),
  expira INTEGER NOT NULL,
  usado_em TEXT,
  usado_por INTEGER REFERENCES usuarios(id)
);
CREATE INDEX i_convites_casa ON convites(casa_id, usado_em);
