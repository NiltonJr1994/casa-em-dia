-- Versão 0.2: quem paga a parte de quem, e o chat da casa.
-- pagador_id: quem vai pagar aquela parte. Normalmente é a própria pessoa; muda quando alguém assume.
ALTER TABLE cotas ADD COLUMN pagador_id INTEGER REFERENCES usuarios(id);
UPDATE cotas SET pagador_id = usuario_id;
CREATE INDEX i_cotas_pagador ON cotas(pagador_id, status);
-- paga_por: morador que SEMPRE paga a parte desta pessoa (ex.: uma idosa). Vazio = ela mesma paga.
ALTER TABLE usuarios ADD COLUMN paga_por INTEGER REFERENCES usuarios(id);
CREATE TABLE mensagens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  texto TEXT NOT NULL DEFAULT '',
  cita_conta_id INTEGER REFERENCES contas(id),      -- pagamento citado: conta...
  cita_pagador_id INTEGER REFERENCES usuarios(id),  -- ...e quem pagou
  automatica INTEGER NOT NULL DEFAULT 0,            -- 1 = criada sozinha ao informar um pagamento
  apagada INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX i_mensagens_casa ON mensagens(casa_id, id);
CREATE TABLE chat_lido (usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id), ultima INTEGER NOT NULL DEFAULT 0);
