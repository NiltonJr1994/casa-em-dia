-- Versão 0.3: quem pede acesso pelo app fica "pendente" até um administrador aprovar.
ALTER TABLE usuarios ADD COLUMN pendente INTEGER NOT NULL DEFAULT 0;
-- Código da casa: quem pede acesso precisa informar. Evita pedidos de desconhecidos.
ALTER TABLE casas ADD COLUMN codigo TEXT;
CREATE INDEX i_usuarios_pendente ON usuarios(casa_id, pendente);
