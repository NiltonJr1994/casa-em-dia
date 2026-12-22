-- Valores em dinheiro são sempre CENTAVOS (número inteiro). Datas são texto AAAA-MM-DD.
-- Toda tabela tem casa_id: é isso que permite, no futuro, várias casas (clientes) no mesmo sistema.
CREATE TABLE casas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  sabado_util INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  nome TEXT NOT NULL,
  email TEXT UNIQUE,
  telefone TEXT UNIQUE,
  senha TEXT,
  papel TEXT NOT NULL DEFAULT 'morador' CHECK (papel IN ('admin','morador')),
  autonomo INTEGER NOT NULL DEFAULT 0,
  recebe_tipo TEXT NOT NULL DEFAULT 'util' CHECK (recebe_tipo IN ('util','fixo')),
  recebe_dia INTEGER NOT NULL DEFAULT 5,
  ativo INTEGER NOT NULL DEFAULT 1,
  tentativas INTEGER NOT NULL DEFAULT 0,
  bloqueado_ate INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX i_usuarios_casa ON usuarios(casa_id);
CREATE TABLE sessoes (
  token TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  expira INTEGER NOT NULL
);
CREATE INDEX i_sessoes_usuario ON sessoes(usuario_id);
CREATE TABLE links_senha (
  token TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  expira INTEGER NOT NULL
);
CREATE TABLE chaves_pix (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  apelido TEXT NOT NULL,
  tipo TEXT NOT NULL,
  chave TEXT NOT NULL,
  titular TEXT NOT NULL,
  cidade TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE anexos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  da_casa INTEGER NOT NULL DEFAULT 0,       -- 1 = todos os moradores podem abrir
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL,
  dados TEXT NOT NULL,                      -- arquivo em base64
  criado_em TEXT NOT NULL
);
-- Conta que se repete todo mês (luz, água, internet...). valor vazio = muda todo mês.
CREATE TABLE contas_fixas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  valor INTEGER,
  dia INTEGER NOT NULL,
  pix_id INTEGER REFERENCES chaves_pix(id),
  pessoas TEXT NOT NULL DEFAULT 'todos',    -- 'todos' ou lista de ids em JSON
  ativo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE contas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  fixa_id INTEGER REFERENCES contas_fixas(id),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  valor INTEGER,                            -- vazio = aguardando o administrador informar
  vencimento TEXT NOT NULL,
  mes TEXT NOT NULL,                        -- AAAA-MM
  pix_id INTEGER REFERENCES chaves_pix(id),
  pessoas TEXT NOT NULL DEFAULT 'todos',
  observacao TEXT NOT NULL DEFAULT '',
  anexo_id INTEGER REFERENCES anexos(id),
  quitada_em TEXT,                          -- dia em que a conta foi paga à empresa (Enel, Prolagos...)
  quitada_anexo_id INTEGER REFERENCES anexos(id),
  excluida INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL,
  UNIQUE (fixa_id, mes)
);
CREATE INDEX i_contas_casa_mes ON contas(casa_id, mes);
CREATE TABLE cotas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conta_id INTEGER NOT NULL REFERENCES contas(id),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  valor INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','informado','pago')),
  pago_em TEXT,
  anexo_id INTEGER REFERENCES anexos(id),
  recusa TEXT,
  confirmado_por INTEGER REFERENCES usuarios(id),
  UNIQUE (conta_id, usuario_id)
);
CREATE INDEX i_cotas_usuario ON cotas(usuario_id, status);
CREATE TABLE gastos_fixos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  ambito TEXT NOT NULL CHECK (ambito IN ('pessoal','empresa')),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  valor INTEGER NOT NULL,
  dia INTEGER NOT NULL,
  ir INTEGER NOT NULL DEFAULT 0,
  ativo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE gastos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  fixo_id INTEGER REFERENCES gastos_fixos(id),
  ambito TEXT NOT NULL CHECK (ambito IN ('pessoal','empresa')),
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  valor INTEGER NOT NULL,
  data TEXT NOT NULL,
  mes TEXT NOT NULL,
  pago INTEGER NOT NULL DEFAULT 1,
  ir INTEGER NOT NULL DEFAULT 0,            -- separar para o imposto de renda
  anexo_id INTEGER REFERENCES anexos(id),
  excluido INTEGER NOT NULL DEFAULT 0,
  UNIQUE (fixo_id, mes)
);
CREATE INDEX i_gastos_usuario_mes ON gastos(usuario_id, mes);
CREATE TABLE avisos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  chave TEXT UNIQUE,                        -- impede o mesmo aviso de sair duas vezes
  alarme INTEGER NOT NULL DEFAULT 0,        -- 1 = toca o som alto
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT 'inicio',
  lido INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX i_avisos_usuario ON avisos(usuario_id, id);
CREATE TABLE aparelhos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  endereco TEXT NOT NULL UNIQUE
);
CREATE TABLE historico (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  casa_id INTEGER NOT NULL REFERENCES casas(id),
  usuario_id INTEGER REFERENCES usuarios(id),
  texto TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE TABLE config (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
