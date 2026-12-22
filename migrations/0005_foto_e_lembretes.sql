-- Versão 0.5: foto de perfil e regras de lembrete definidas pelo administrador.

-- A foto fica numa tabela própria para não pesar nas outras consultas. "v" muda a cada troca de foto.
CREATE TABLE fotos (
  usuario_id INTEGER PRIMARY KEY,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  dados TEXT NOT NULL,                       -- JPEG pequeno (192 x 192) em base64
  v INTEGER NOT NULL DEFAULT 1
);

-- Quando e com que frequência os moradores são lembrados de pagar.
ALTER TABLE casas ADD COLUMN lembra_salario INTEGER NOT NULL DEFAULT 1;   -- no dia em que o salário cai
ALTER TABLE casas ADD COLUMN lembra_antes TEXT NOT NULL DEFAULT '3,1';    -- dias antes do vencimento
ALTER TABLE casas ADD COLUMN lembra_dia INTEGER NOT NULL DEFAULT 1;       -- no dia do vencimento
ALTER TABLE casas ADD COLUMN lembra_atraso INTEGER NOT NULL DEFAULT 1;    -- atrasada: a cada quantos dias (0 = não lembra)
ALTER TABLE casas ADD COLUMN lembra_vezes INTEGER NOT NULL DEFAULT 2;     -- 1 = só às 8h; 2 = às 8h e às 18h
