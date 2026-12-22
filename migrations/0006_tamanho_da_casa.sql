-- Versão 0.6: quantas pessoas dividem as contas da casa, mesmo que nem todas tenham cadastro ainda.
-- 0 = dividir só entre quem já está cadastrado.
ALTER TABLE casas ADD COLUMN moradores INTEGER NOT NULL DEFAULT 0;
